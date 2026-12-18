package identitylist

import (
	"context"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
)

type Repository struct{}

func NewRepository() *Repository { return &Repository{} }

// TotalOpenAnomalyGroupCounts returns ALL-TIME grouped open anomaly counts
// (status = 'open', no 24h cutoff) keyed by (account_id, source_type, identity_name).
func (r *Repository) TotalOpenAnomalyGroupCounts(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []common.ScopedMonitoringKey,
) (map[common.ScopedMonitoringKey]int, error) {
	if resolved == nil || len(keys) == 0 || len(resolved.AccountIDs) == 0 {
		return map[common.ScopedMonitoringKey]int{}, nil
	}
	return common.TotalOpenAnomalyGroupCounts(ctx, resolved, keys)
}

// OpenAnomalyGroupCounts returns grouped open anomaly counts keyed by
// (account_id, source_type, identity_name) inside an explicit [from, to) window.
func (r *Repository) OpenAnomalyGroupCounts(
	ctx context.Context,
	resolved *scope.DataScope,
	keys []common.ScopedMonitoringKey,
	from time.Time,
	to time.Time,
) (map[common.ScopedMonitoringKey]int, error) {
	out := make(map[common.ScopedMonitoringKey]int, len(keys))
	if resolved == nil || len(keys) == 0 || len(resolved.AccountIDs) == 0 {
		return out, nil
	}
	stats, err := common.GroupedAnomalyStats(ctx, resolved, keys, from, to)
	if err != nil {
		return nil, err
	}
	for _, stat := range stats {
		if stat.State == "open" {
			out[stat.Key] += stat.Count
		}
	}
	return out, nil
}
