package identitytimeline

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/summarycommon"
	"nhi-backend-api/internal/platform/scope"
)

type IdentityTimelineRepository struct{}

func NewIdentityTimelineRepository() *IdentityTimelineRepository {
	return &IdentityTimelineRepository{}
}

type TimelineDimensionRow struct {
	Dimension        string
	AlertCount       int64
	OpenCount        int64
	LatestOccurredAt time.Time
	LatestAlertID    int64
	LatestReason     string
}

// AlertDimensions aggregates matching alerts per dimension in a single pass
// backed by alerts_account_identity_dim_created_id_idx.
func (r *IdentityTimelineRepository) AlertDimensions(
	ctx context.Context,
	resolved *scope.DataScope,
	accounts []string,
	keys []summarycommon.MonitoringKey,
) ([]TimelineDimensionRow, error) {
	output := []TimelineDimensionRow{}
	if resolved == nil || len(keys) == 0 || len(accounts) == 0 {
		return output, nil
	}

	sourceTypes, identityNames := summarycommon.KeyArrays(keys)
	tbl := resolved.Table("alerts")
	query := `
		WITH RECURSIVE requested_keys AS (
			SELECT DISTINCT acct AS account_id, u.source_type, u.identity_name
			FROM unnest($3::text[]) AS acct
			CROSS JOIN unnest($1::text[], $2::text[]) AS u(source_type, identity_name)
		),
		dims AS (
			SELECT r.account_id, r.source_type, r.identity_name, d0.dimension
			FROM requested_keys r
			CROSS JOIN LATERAL (
				SELECT a.dimension
				FROM ` + tbl + ` a
				WHERE a.account_id = r.account_id
				  AND a.source_type = r.source_type
				  AND a.identity_name = r.identity_name
				ORDER BY a.dimension ASC
				LIMIT 1
			) d0
			UNION ALL
			SELECT d.account_id, d.source_type, d.identity_name, d1.dimension
			FROM dims d
			CROSS JOIN LATERAL (
				SELECT a.dimension
				FROM ` + tbl + ` a
				WHERE a.account_id = d.account_id
				  AND a.source_type = d.source_type
				  AND a.identity_name = d.identity_name
				  AND a.dimension > d.dimension
				ORDER BY a.dimension ASC
				LIMIT 1
			) d1
		),
		dim_status AS (
			SELECT d.account_id, d.source_type, d.identity_name, d.dimension, s0.status
			FROM dims d
			CROSS JOIN LATERAL (
				SELECT a.status
				FROM ` + tbl + ` a
				WHERE a.account_id = d.account_id
				  AND a.source_type = d.source_type
				  AND a.identity_name = d.identity_name
				  AND a.dimension = d.dimension
				ORDER BY a.status ASC
				LIMIT 1
			) s0
			UNION ALL
			SELECT ds.account_id, ds.source_type, ds.identity_name, ds.dimension, s1.status
			FROM dim_status ds
			CROSS JOIN LATERAL (
				SELECT a.status
				FROM ` + tbl + ` a
				WHERE a.account_id = ds.account_id
				  AND a.source_type = ds.source_type
				  AND a.identity_name = ds.identity_name
				  AND a.dimension = ds.dimension
				  AND a.status > ds.status
				ORDER BY a.status ASC
				LIMIT 1
			) s1
		),
		per_ds AS (
			SELECT
				ds.account_id,
				ds.source_type,
				ds.identity_name,
				ds.dimension,
				ds.status,
				cnt.slice_count,
				cnt.latest_at
			FROM dim_status ds
			CROSS JOIN LATERAL (
				SELECT COUNT(*)::bigint AS slice_count, MAX(c.created_at) AS latest_at
				FROM (
					SELECT a.created_at
					FROM ` + tbl + ` a
					WHERE a.account_id = ds.account_id
					  AND a.source_type = ds.source_type
					  AND a.identity_name = ds.identity_name
					  AND a.dimension = ds.dimension
					  AND a.status = ds.status
					ORDER BY a.created_at DESC, a.id DESC
					LIMIT 100
				) c
			) cnt
			WHERE cnt.slice_count > 0
		),
		dim_groups AS (
			SELECT
				p.dimension,
				LEAST(SUM(p.slice_count), 100)::bigint AS alert_count,
				LEAST(COALESCE(SUM(p.slice_count) FILTER (WHERE p.status = 'open'), 0), 100)::bigint AS open_count,
				MAX(p.latest_at) AS latest_occurred_at
			FROM per_ds p
			GROUP BY p.dimension
		)
		SELECT
			dg.dimension,
			dg.alert_count,
			dg.open_count,
			dg.latest_occurred_at,
			latest_row.id AS latest_id,
			COALESCE(latest_row.reason, '') AS latest_reason
		FROM dim_groups dg
		CROSS JOIN LATERAL (
			SELECT top_cand.id, top_cand.reason
			FROM per_ds p2
			CROSS JOIN LATERAL (
				SELECT a2.id, a2.reason
				FROM ` + tbl + ` a2
				WHERE a2.account_id = p2.account_id
				  AND a2.source_type = p2.source_type
				  AND a2.identity_name = p2.identity_name
				  AND a2.dimension = p2.dimension
				  AND a2.status = p2.status
				  AND a2.created_at = dg.latest_occurred_at
				ORDER BY a2.id DESC
				LIMIT 1
			) top_cand
			WHERE p2.dimension = dg.dimension
			  AND p2.latest_at = dg.latest_occurred_at
			ORDER BY top_cand.id DESC
			LIMIT 1
		) latest_row
		ORDER BY dg.latest_occurred_at DESC, dg.dimension ASC
	`

	rows, err := resolved.DB.QueryContext(ctx, query, sourceTypes, identityNames, pq.Array(accounts))
	if err != nil {
		return nil, summarycommon.WrapMonitoringErr("timeline alert dimensions", err)
	}
	defer rows.Close()

	for rows.Next() {
		var row TimelineDimensionRow
		if err := rows.Scan(
			&row.Dimension,
			&row.AlertCount,
			&row.OpenCount,
			&row.LatestOccurredAt,
			&row.LatestAlertID,
			&row.LatestReason,
		); err != nil {
			return nil, summarycommon.WrapMonitoringErr("timeline alert dimension scan", err)
		}
		row.LatestOccurredAt = row.LatestOccurredAt.UTC()
		output = append(output, row)
	}
	if err := rows.Err(); err != nil {
		return nil, summarycommon.WrapMonitoringErr("timeline alert dimensions", err)
	}
	return output, nil
}

type BaselineMilestoneRow struct {
	Key           summarycommon.MonitoringKey
	FirstSeenDate *time.Time
	ActiveSince   *time.Time
}

func (r *IdentityTimelineRepository) BaselineMilestones(ctx context.Context, resolved *scope.DataScope, accounts []string, keys []summarycommon.MonitoringKey) (*BaselineMilestoneRow, error) {
	if resolved == nil || len(keys) == 0 || len(accounts) == 0 {
		return nil, nil
	}
	types, names := summarycommon.KeyArrays(keys)
	q := `SELECT b.source_type, b.identity_name, b.first_seen_date, b.active_since
	      FROM ` + resolved.Table("baselines") + ` b` + fmt.Sprintf(summarycommon.KeyPreferenceJoinSQL, "b") + `
	      WHERE b.account_id = ANY($3::text[])
	      ORDER BY k.preference
	      LIMIT 1`
	var (
		row       BaselineMilestoneRow
		firstSeen sql.NullTime
		active    sql.NullTime
	)
	err := resolved.DB.QueryRowContext(ctx, q, types, names, pq.Array(accounts)).Scan(&row.Key.SourceType, &row.Key.IdentityName, &firstSeen, &active)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, summarycommon.WrapMonitoringErr("baseline milestones", err)
	}
	if firstSeen.Valid {
		d := firstSeen.Time
		t := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
		row.FirstSeenDate = &t
	}
	if active.Valid {
		t := active.Time.UTC()
		row.ActiveSince = &t
	}
	return &row, nil
}

type PublishedVersionRow struct {
	Key         summarycommon.MonitoringKey
	Version     int64
	PublishedAt time.Time
}

func (r *IdentityTimelineRepository) PublishedVersions(ctx context.Context, resolved *scope.DataScope, accounts []string, key summarycommon.MonitoringKey, limit int) ([]PublishedVersionRow, error) {
	out := []PublishedVersionRow{}
	if resolved == nil || len(accounts) == 0 {
		return out, nil
	}
	if limit < 1 {
		limit = 200
	}
	q := `SELECT v.source_type, v.identity_name, v.version, v.published_at
	      FROM ` + resolved.Table("baseline_versions") + ` v
	      WHERE v.source_type = $1 AND v.identity_name = $2 AND v.account_id = ANY($3::text[])
	      ORDER BY v.published_at DESC, v.version DESC
	      LIMIT $4`
	rows, err := resolved.DB.QueryContext(ctx, q, key.SourceType, key.IdentityName, pq.Array(accounts), limit)
	if err != nil {
		return nil, summarycommon.WrapMonitoringErr("published baseline versions", err)
	}
	defer rows.Close()
	for rows.Next() {
		var v PublishedVersionRow
		if err := rows.Scan(&v.Key.SourceType, &v.Key.IdentityName, &v.Version, &v.PublishedAt); err != nil {
			return nil, summarycommon.WrapMonitoringErr("published baseline versions", err)
		}
		v.PublishedAt = v.PublishedAt.UTC()
		out = append(out, v)
	}
	return out, summarycommon.WrapMonitoringErr("published baseline versions", rows.Err())
}
