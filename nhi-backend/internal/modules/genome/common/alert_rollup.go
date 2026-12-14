package common

import (
	"context"
	"database/sql"
	"log/slog"
	"strings"
	"time"

	"github.com/lib/pq"

	chclient "nhi-backend-api/internal/platform/clickhouse"
	"nhi-backend-api/internal/platform/database"
	"nhi-backend-api/internal/platform/scope"
)

// Alert rollups (migrations/tenant/020_alert_rollups.sql): alert_hourly_groups
// holds every anomaly group per UTC hour, so a window reads its full hours
// there and only its partial first and last hour from alerts.

// AlertGroupHashSQL is alert_group_hash(a.dimension, a.observed_value) of the
// migration, inline so raw readers group the same way without it.
// Frequency alerts carry a running count, so they are one group per identity.
const AlertGroupHashSQL = `CASE WHEN a.dimension = 'frequency' THEN '00000000-0000-0000-0000-000000000000'::uuid ELSE md5(COALESCE(a.observed_value::jsonb, 'null'::jsonb)::text)::uuid END`

// FrequencyDimension is the dimension whose observed value is a running count.
const FrequencyDimension = "frequency"

// RollupReady reports whether sc's tenant has a complete, clean rollup. Any
// error (no migration, no table) means no: the reader uses raw alerts.
func RollupReady(ctx context.Context, sc *scope.DataScope) bool {
	if sc == nil || sc.DB == nil {
		return false
	}
	var ok bool
	err := sc.DB.QueryRowContext(ctx, `SELECT ready AND NOT dirty FROM `+sc.Table("alert_hourly_state")).Scan(&ok)
	return err == nil && ok
}

// HashGrouped runs fn in a read-only transaction with enable_sort off, for
// the statements that group a whole window's anomaly groups (1.9M groups
// from 5M hourly rows on a 30-day worst case). The planner estimates ~6x
// fewer groups and sorts with an external merge (12-19s); the hash
// aggregate it then rejects takes 6s. Sorts with no alternative (ORDER BY,
// window functions) still run. jit is off with it: the disabled sort's
// cost (1e10) puts every such plan past jit_above_cost, and compiling it
// took 0.5-1s per statement, more than a 24-hour page takes to run.
// ponytail: planner override, drop it if a daily rollup tier replaces the hourly scan.
func HashGrouped(ctx context.Context, db *sql.DB, fn func(*sql.Tx) error) error {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "SET LOCAL enable_sort = off"); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "SET LOCAL jit = off"); err != nil {
		return err
	}
	return fn(tx)
}

// HourEdges splits [from, to) into the full UTC hours [h1, h2) the rollup
// answers and the partial hours [from, h1) and [h2, to) read from alerts.
// A window inside one hour has no full hour: h1 = h2 = to.
func HourEdges(from, to time.Time) (h1, h2 time.Time) {
	from, to = from.UTC(), to.UTC()
	h1 = from.Truncate(time.Hour)
	if h1.Before(from) {
		h1 = h1.Add(time.Hour)
	}
	h2 = to.Truncate(time.Hour)
	if !h1.Before(h2) {
		return to, to
	}
	return h1, h2
}

// Severity ranks as alert_hourly_severity stores them; 0 is "event not found".
var severityNames = []string{"", "Unknown", "Pending", "Low", "Medium", "High", "Critical"}

// SeverityOfRank is the display severity of a rank (nil for 0).
func SeverityOfRank(rank int) *string {
	if rank <= 0 || rank >= len(severityNames) {
		return nil
	}
	s := severityNames[rank]
	return &s
}

// RankOfEvent ranks a ClickHouse event_risk_severity (0 when not found or
// not one of the known values).
func RankOfEvent(ev AlertRiskEvent, ok bool) int16 {
	if !ok {
		return 0
	}
	v := strings.TrimSpace(ev.EventRiskSeverity)
	for i := 1; i < len(severityNames); i++ {
		if strings.EqualFold(v, severityNames[i]) {
			return int16(i)
		}
	}
	return 0
}

// AlertRollupWorker builds each tenant's rollup when it is missing or dirty
// and copies every alert's event severity from ClickHouse into alert_hourly_severity
// (and the rollup's max_rank). One backend instance works on a tenant at a
// time (advisory lock), so it is safe to run on every instance.
type AlertRollupWorker struct {
	DB      *sql.DB
	Tenants func(ctx context.Context) ([]string, error)
	Events  *MonitoringEvents
	Every   time.Duration
}

const (
	severityBatch = 2500 // one ClickHouse lookup (see AlertRiskEvents)
	// ponytail: an alert's event may reach ClickHouse, or get its risk
	// severity, minutes after the alert: not found / unknown / pending are
	// asked again every 10 minutes for 24 hours.
	severityRecheckEvery = 10 * time.Minute
	severityRecheckFor   = 24 * time.Hour
	// Alerts younger than this are not passed by the id watermark: an id
	// handed out just before a larger committed one may not be visible yet.
	severitySettle = 10 * time.Minute
	tenantBudget   = 25 * time.Second // per tick, so one big backfill does not starve the others
)

func (w *AlertRollupWorker) Run(ctx context.Context) {
	every := w.Every
	if every <= 0 {
		every = 30 * time.Second
	}
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		tenants, err := w.Tenants(ctx)
		if err != nil {
			slog.WarnContext(ctx, "alert rollup: list tenants", "err", err)
		}
		for _, schema := range tenants {
			if ctx.Err() != nil {
				return
			}
			w.tenant(ctx, schema)
		}
		// ponytail: a backfill waits between rounds too (each round is up to
		// tenantBudget per tenant), so its ClickHouse lookups take at most about
		// half of a small server; a big backfill just takes longer.
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// tenant reports whether severities are left for another round.
func (w *AlertRollupWorker) tenant(ctx context.Context, schema string) bool {
	conn, err := w.DB.Conn(ctx)
	if err != nil {
		return false
	}
	defer conn.Close()
	var ready, dirty, locked bool
	// No state table: the tenant has no 020 migration (or no alerts) yet.
	if conn.QueryRowContext(ctx, `SELECT ready, dirty FROM `+database.Table(schema, "alert_hourly_state")).Scan(&ready, &dirty) != nil {
		return false
	}
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock(hashtext('alert_rollup'), hashtext($1))`, schema).Scan(&locked); err != nil || !locked {
		return false
	}
	defer conn.ExecContext(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock_all()`)
	if !ready || dirty {
		started := time.Now()
		slog.InfoContext(ctx, "alert rollup: building", "schema", schema, "resume", !ready && !dirty)
		// The rebuild commits chunk by chunk for minutes: lift the pool's
		// 25 s statement_timeout on this connection only.
		_, err := conn.ExecContext(ctx, `SET statement_timeout = 0`)
		if err == nil {
			_, err = conn.ExecContext(ctx, `CALL `+database.Table(schema, "alert_rollup_rebuild")+`($1)`, schema)
		}
		conn.ExecContext(context.WithoutCancel(ctx), `RESET statement_timeout`)
		if err != nil {
			slog.WarnContext(ctx, "alert rollup: build failed, pages read raw alerts", "schema", schema, "err", err)
			return false
		}
		slog.InfoContext(ctx, "alert rollup: built", "schema", schema, "took", time.Since(started).String())
	}
	if w.Events == nil || !w.Events.Enabled() {
		return false
	}
	deadline := time.Now().Add(tenantBudget)
	cctx := chclient.WithTenant(ctx, schema)
	behind := false
	for time.Now().Before(deadline) {
		more, err := w.newSeverities(cctx, conn, schema)
		if err != nil {
			slog.WarnContext(ctx, "alert rollup: severity sync", "schema", schema, "err", err)
			return false
		}
		if behind = more; !more {
			break
		}
	}
	if behind {
		return true
	}
	for time.Now().Before(deadline) {
		more, err := w.recheckSeverities(cctx, conn, schema)
		if err != nil {
			slog.WarnContext(ctx, "alert rollup: severity recheck", "schema", schema, "err", err)
			return false
		}
		if !more {
			return false
		}
	}
	return true
}

type severityRow struct {
	id      int64
	account string
	alert   AlertRow
	settled bool
}

func scanSeverityRows(rows *sql.Rows) ([]severityRow, error) {
	defer rows.Close()
	var out []severityRow
	for rows.Next() {
		var r severityRow
		if err := rows.Scan(&r.id, &r.account, &r.alert.EventID, &r.alert.WindowStart, &r.alert.WindowEnd, &r.alert.CreatedAt, &r.settled); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// newSeverities ranks the next batch of alerts that have none; it reports
// whether there may be more.
func (w *AlertRollupWorker) newSeverities(ctx context.Context, conn *sql.Conn, schema string) (bool, error) {
	alerts, sev, state := database.Table(schema, "alerts"), database.Table(schema, "alert_hourly_severity"), database.Table(schema, "alert_hourly_state")
	// The bound on s too: without it the anti join walks alert_hourly_severity
	// from its first id on every batch (12.8M entries, 1.4s at 1.4 crore).
	rows, err := conn.QueryContext(ctx, `
		SELECT a.id, a.account_id, a.event_id, a.window_start, a.window_end, a.created_at, a.created_at < now() - make_interval(secs => $2)
		FROM `+alerts+` a
		WHERE a.id > (SELECT severity_to FROM `+state+`)
		  AND NOT EXISTS (SELECT 1 FROM `+sev+` s WHERE s.alert_id = a.id AND s.alert_id > (SELECT severity_to FROM `+state+`))
		ORDER BY a.id LIMIT $1`, severityBatch, severitySettle.Seconds())
	if err != nil {
		return false, err
	}
	batch, err := scanSeverityRows(rows)
	if err != nil || len(batch) == 0 {
		return false, err
	}
	if err := w.rank(ctx, conn, schema, batch); err != nil {
		return false, err
	}
	// Advance the watermark over the settled prefix only.
	var upto int64
	for _, r := range batch {
		if !r.settled {
			break
		}
		upto = r.id
	}
	if upto > 0 {
		if _, err := conn.ExecContext(ctx, `UPDATE `+state+` SET severity_to = greatest(severity_to, $1)`, upto); err != nil {
			return false, err
		}
	}
	return len(batch) == severityBatch && batch[len(batch)-1].settled, nil
}

// recheckSeverities asks ClickHouse again for alerts due a recheck.
func (w *AlertRollupWorker) recheckSeverities(ctx context.Context, conn *sql.Conn, schema string) (bool, error) {
	alerts, sev := database.Table(schema, "alerts"), database.Table(schema, "alert_hourly_severity")
	// Rows of deleted alerts (account removed for good) never match the join.
	if _, err := conn.ExecContext(ctx, `UPDATE `+sev+` SET recheck_at = NULL WHERE recheck_at < now() - interval '2 days'`); err != nil {
		return false, err
	}
	rows, err := conn.QueryContext(ctx, `
		SELECT a.id, a.account_id, a.event_id, a.window_start, a.window_end, a.created_at, true
		FROM `+sev+` s JOIN `+alerts+` a ON a.id = s.alert_id
		WHERE s.recheck_at <= now()
		ORDER BY s.recheck_at LIMIT $1`, severityBatch)
	if err != nil {
		return false, err
	}
	batch, err := scanSeverityRows(rows)
	if err != nil || len(batch) == 0 {
		return false, err
	}
	return len(batch) == severityBatch, w.rank(ctx, conn, schema, batch)
}

// rank looks the batch up in ClickHouse and stores each alert's rank, raising
// max_rank of its rollup group. A failed lookup stores nothing (the alerts
// are tried again next tick), so "not found" is never a ClickHouse outage.
func (w *AlertRollupWorker) rank(ctx context.Context, conn *sql.Conn, schema string, batch []severityRow) error {
	refs := make([]AlertEventRef, 0, len(batch))
	seen := map[[2]string]bool{}
	for _, r := range batch {
		ref := AlertEventRefFor(r.account, r.alert)
		k := [2]string{ref.AccountID, ref.EventID}
		if ref.EventID != "" && !seen[k] {
			seen[k] = true
			refs = append(refs, ref)
		}
	}
	events, err := w.Events.AlertRiskEventsBounded(ctx, refs)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	ids := make(pq.Int64Array, len(batch))
	ranks := make(pq.Int64Array, len(batch))
	recheck := make(pq.BoolArray, len(batch))
	for i, r := range batch {
		ev, ok := events[r.account][strings.TrimSpace(r.alert.EventID)]
		rk := RankOfEvent(ev, ok)
		ids[i], ranks[i] = r.id, int64(rk)
		recheck[i] = rk <= 2 && now.Sub(r.alert.CreatedAt) < severityRecheckFor
	}
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	alerts, sev, groups := database.Table(schema, "alerts"), database.Table(schema, "alert_hourly_severity"), database.Table(schema, "alert_hourly_groups")
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO `+sev+` (alert_id, rank, recheck_at)
		SELECT id, rank, CASE WHEN again THEN now() + make_interval(secs => $4) END
		FROM unnest($1::bigint[], $2::smallint[], $3::boolean[]) v(id, rank, again)
		ON CONFLICT (alert_id) DO UPDATE SET rank = EXCLUDED.rank, recheck_at = EXCLUDED.recheck_at`,
		ids, ranks, recheck, severityRecheckEvery.Seconds()); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE `+groups+` g SET max_rank = x.rank
		FROM (SELECT a.account_id, a.source_type, a.identity_name, date_trunc('hour', a.created_at, 'UTC') AS hour,
		             a.dimension, a.status, `+AlertGroupHashSQL+` AS value_hash, max(v.rank) AS rank
		      FROM unnest($1::bigint[], $2::smallint[]) v(id, rank) JOIN `+alerts+` a ON a.id = v.id
		      GROUP BY 1, 2, 3, 4, 5, 6, 7) x
		WHERE (g.account_id, g.source_type, g.identity_name, g.hour, g.dimension, g.status, g.value_hash)
		    = (x.account_id, x.source_type, x.identity_name, x.hour, x.dimension, x.status, x.value_hash)
		  AND g.max_rank < x.rank`, ids, ranks); err != nil {
		return err
	}
	return tx.Commit()
}
