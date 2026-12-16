package identitybaseline

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
)

type Repository struct{}

func NewRepository() *Repository { return &Repository{} }

type BaselineVersionRow struct {
	Key         common.MonitoringKey
	Version     int64
	PublishedAt time.Time
}

// Versions returns the most recently published versions (newest first, without
// reading profile_json TOAST blobs).
func (r *Repository) Versions(ctx context.Context, resolved *scope.DataScope, accountID string, keys []common.MonitoringKey, limit int) ([]BaselineVersionRow, error) {
	out := []BaselineVersionRow{}
	if resolved == nil || len(keys) == 0 || limit < 1 {
		return out, nil
	}
	types, names := common.KeyArrays(keys)
	accounts := resolved.AccountIDs
	if strings.TrimSpace(accountID) != "" {
		accounts = []string{strings.TrimSpace(accountID)}
	}
	q := `SELECT v.source_type, v.identity_name, v.version, v.published_at
	      FROM ` + resolved.Table("baseline_versions") + ` v` + common.KeyPreferenceJoin("v") + `
	      WHERE v.account_id = ANY($4::text[])
	      ORDER BY k.preference, v.published_at DESC, v.version DESC
	      LIMIT $3`
	rows, err := resolved.DB.QueryContext(ctx, q, types, names, limit, pq.Array(accounts))
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "baseline versions", err)
	}
	defer rows.Close()
	for rows.Next() {
		var v BaselineVersionRow
		if err := rows.Scan(&v.Key.SourceType, &v.Key.IdentityName, &v.Version, &v.PublishedAt); err != nil {
			return nil, common.WrapMonitoringErr(ctx, "baseline versions", err)
		}
		if len(out) > 0 && v.Key != out[0].Key {
			break
		}
		v.PublishedAt = v.PublishedAt.UTC()
		out = append(out, v)
	}
	return out, common.WrapMonitoringErr(ctx, "baseline versions", rows.Err())
}

// DataPoints sums daily_stats.event_count over the most recent `periods` rows
// scoped to the identity's account_id.
func (r *Repository) DataPoints(ctx context.Context, resolved *scope.DataScope, accountID string, keys []common.MonitoringKey, periods int) (int64, error) {
	if resolved == nil || len(keys) == 0 || periods < 1 {
		return 0, nil
	}
	types, names := common.KeyArrays(keys)
	accounts := resolved.AccountIDs
	if strings.TrimSpace(accountID) != "" {
		accounts = []string{strings.TrimSpace(accountID)}
	}
	q := `SELECT COALESCE(SUM(w.event_count), 0)
	      FROM (
	          SELECT d.event_count
	          FROM ` + resolved.Table("daily_stats") + ` d
	          JOIN unnest($1::text[], $2::text[]) WITH ORDINALITY AS k(nhi_type, identity_name, preference)
	            ON k.nhi_type = d.nhi_type AND k.identity_name = d.identity_name
	          WHERE d.account_id = ANY($4::text[])
	          ORDER BY k.preference ASC, d.period_start DESC
	          LIMIT $3
	      ) w`
	var total int64
	if err := resolved.DB.QueryRowContext(ctx, q, types, names, periods, pq.Array(accounts)).Scan(&total); err != nil {
		return 0, common.WrapMonitoringErr(ctx, "daily stats", err)
	}
	return total, nil
}

// ModelConfidence reads optional model_confidence from identity_drift_scores
// without requiring the removed identitydrift package.
func (r *Repository) ModelConfidence(ctx context.Context, resolved *scope.DataScope, keys []common.MonitoringKey) (*float64, error) {
	if resolved == nil || len(keys) == 0 {
		return nil, nil
	}
	types, names := common.KeyArrays(keys)
	q := `SELECT to_jsonb(d)->>'model_confidence'
	      FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS k(source_type, identity_name, preference)
	      JOIN ` + resolved.Table("identity_drift_scores") + ` d
	        ON d.source_type = k.source_type AND d.identity_name = k.identity_name
	      WHERE d.window_end <= now()
	      ORDER BY k.preference, d.window_end DESC
	      LIMIT 1`
	var raw sql.NullString
	err := resolved.DB.QueryRowContext(ctx, q, types, names).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "identity model confidence", err)
	}
	if !raw.Valid || strings.TrimSpace(raw.String) == "" {
		return nil, nil
	}
	val, parseErr := strconv.ParseFloat(strings.TrimSpace(raw.String), 64)
	if parseErr != nil {
		return nil, nil
	}
	return &val, nil
}
