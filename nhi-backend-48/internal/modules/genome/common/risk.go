package common

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"sort"
	"strings"
	"time"

	"github.com/lib/pq"
	"nhi-backend-api/internal/platform/scope"
)

type IdentityRiskSnapshotRow struct {
	Key                 MonitoringKey
	RiskScore           *int
	Severity            string
	ScoreStatus         string
	EventCount          int
	AnomalousEventCount int
	WindowStart         time.Time
	WindowEnd           time.Time
	ComputedAt          time.Time
}

var sharedRiskSnapshotsCache = NewSWRCache[map[MonitoringKey]IdentityRiskSnapshotRow](
	256,
	60*time.Second,
	10*time.Minute,
)

func riskSnapshotsCacheKey(resolved *scope.DataScope, keys []MonitoringKey) string {
	h := sha256.New()
	h.Write([]byte(resolved.Table("identity_risk_scores")))
	h.Write([]byte{0})
	accts := append([]string(nil), resolved.AccountIDs...)
	sort.Strings(accts)
	for _, a := range accts {
		h.Write([]byte(strings.TrimSpace(a)))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	norm := make([]string, 0, len(keys))
	seen := make(map[MonitoringKey]struct{}, len(keys))
	for _, k := range keys {
		mk := MonitoringKey{
			SourceType:   strings.TrimSpace(k.SourceType),
			IdentityName: strings.TrimSpace(k.IdentityName),
		}
		if mk.SourceType == "" || mk.IdentityName == "" {
			continue
		}
		if _, dup := seen[mk]; dup {
			continue
		}
		seen[mk] = struct{}{}
		norm = append(norm, mk.SourceType+"|"+mk.IdentityName)
	}
	sort.Strings(norm)
	for _, item := range norm {
		h.Write([]byte(item))
		h.Write([]byte{2})
	}
	return hex.EncodeToString(h.Sum(nil))
}

func LatestRiskSnapshots(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []MonitoringKey,
) (map[MonitoringKey]IdentityRiskSnapshotRow, error) {
	if resolved == nil || resolved.DB == nil || len(keys) == 0 || len(resolved.AccountIDs) == 0 {
		return map[MonitoringKey]IdentityRiskSnapshotRow{}, nil
	}
	cacheKey := riskSnapshotsCacheKey(resolved, keys)
	cached, err := sharedRiskSnapshotsCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) (map[MonitoringKey]IdentityRiskSnapshotRow, error) {
		return queryLatestRiskSnapshots(loadCtx, resolved, keys)
	})
	if err != nil {
		return nil, err
	}
	out := make(map[MonitoringKey]IdentityRiskSnapshotRow, len(cached))
	for k, v := range cached {
		out[k] = v
	}
	return out, nil
}

func queryLatestRiskSnapshots(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []MonitoringKey,
) (map[MonitoringKey]IdentityRiskSnapshotRow, error) {
	out := make(map[MonitoringKey]IdentityRiskSnapshotRow, len(keys))
	accts := make([]string, 0, len(keys)*len(resolved.AccountIDs))
	types := make([]string, 0, len(keys)*len(resolved.AccountIDs))
	names := make([]string, 0, len(keys)*len(resolved.AccountIDs))
	seen := make(map[ScopedMonitoringKey]struct{}, len(keys)*len(resolved.AccountIDs))
	for _, acct := range resolved.AccountIDs {
		acct = strings.TrimSpace(acct)
		if acct == "" {
			continue
		}
		for _, k := range keys {
			st := strings.TrimSpace(k.SourceType)
			nm := strings.TrimSpace(k.IdentityName)
			if st == "" || nm == "" {
				continue
			}
			sk := ScopedMonitoringKey{AccountID: acct, SourceType: st, IdentityName: nm}
			if _, dup := seen[sk]; dup {
				continue
			}
			seen[sk] = struct{}{}
			accts = append(accts, acct)
			types = append(types, st)
			names = append(names, nm)
		}
	}
	if len(accts) == 0 {
		return out, nil
	}

	// Leading (account_id, source_type, identity_name) equality probe on
	// identity_risk_scores_account_key_window_idx (LIMIT 1 backward scan per key).
	q := `SELECT
		s.source_type,
		s.identity_name,
		s.risk_score,
		COALESCE(s.severity, ''),
		COALESCE(s.score_status, ''),
		COALESCE(s.event_count, 0),
		COALESCE(s.anomalous_event_count, 0),
		s.window_start,
		s.window_end,
		s.computed_at
	FROM unnest($1::text[], $2::text[], $3::text[]) AS k(account_id, source_type, identity_name)
	CROSS JOIN LATERAL (
		SELECT
			s.source_type,
			s.identity_name,
			s.risk_score,
			s.severity,
			s.score_status,
			s.event_count,
			s.anomalous_event_count,
			s.window_start,
			s.window_end,
			s.computed_at
		FROM ` + resolved.Table("identity_risk_scores") + ` s
		WHERE s.account_id = k.account_id
		  AND s.source_type = k.source_type
		  AND s.identity_name = k.identity_name
		  AND s.window_end <= NOW()
		ORDER BY s.window_end DESC, s.computed_at DESC
		LIMIT 1
	) s`

	rows, err := resolved.DB.QueryContext(ctx, q, pq.Array(accts), pq.Array(types), pq.Array(names))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "read identity risk snapshots", err)
	}
	defer rows.Close()

	for rows.Next() {
		var row IdentityRiskSnapshotRow
		var score sql.NullInt64
		if err := rows.Scan(
			&row.Key.SourceType,
			&row.Key.IdentityName,
			&score,
			&row.Severity,
			&row.ScoreStatus,
			&row.EventCount,
			&row.AnomalousEventCount,
			&row.WindowStart,
			&row.WindowEnd,
			&row.ComputedAt,
		); err != nil {
			return nil, WrapMonitoringErr(ctx, "read identity risk snapshots", err)
		}
		if score.Valid {
			v := int(score.Int64)
			row.RiskScore = &v
		}
		row.WindowStart = row.WindowStart.UTC()
		row.WindowEnd = row.WindowEnd.UTC()
		row.ComputedAt = row.ComputedAt.UTC()
		if existing, exists := out[row.Key]; !exists || betterRiskSnapshot(row, existing) {
			out[row.Key] = row
		}
	}
	if err := rows.Err(); err != nil {
		return nil, WrapMonitoringErr(ctx, "read identity risk snapshots", err)
	}
	return out, nil
}

func betterRiskSnapshot(candidate, existing IdentityRiskSnapshotRow) bool {
	if candidate.RiskScore != nil && existing.RiskScore == nil {
		return true
	}
	if candidate.RiskScore == nil && existing.RiskScore != nil {
		return false
	}
	if candidate.RiskScore != nil && existing.RiskScore != nil && *candidate.RiskScore != *existing.RiskScore {
		return *candidate.RiskScore > *existing.RiskScore
	}
	if !candidate.WindowEnd.Equal(existing.WindowEnd) {
		return candidate.WindowEnd.After(existing.WindowEnd)
	}
	return candidate.ComputedAt.After(existing.ComputedAt)
}

func LatestRiskSnapshot(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []MonitoringKey,
) (*IdentityRiskSnapshotRow, error) {
	rows, err := LatestRiskSnapshots(ctx, resolved, keys)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	for _, k := range keys {
		if row, ok := rows[k]; ok {
			cp := row
			return &cp, nil
		}
	}
	return nil, nil
}

func LatestRiskPreferred(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []MonitoringKey,
) (*IdentityRiskSnapshotRow, error) {
	return LatestRiskSnapshot(ctx, resolved, keys)
}
