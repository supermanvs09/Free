package anomalylist

import (
	"context"
	"testing"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

func TestWindowIndexCache(t *testing.T) {
	r := NewRepository()
	if _, ok := r.cached("k"); ok {
		t.Fatal("hit on an empty cache")
	}
	r.store("k", windowIndex{total: 7, identities: 2, order: []common.ScopedMonitoringKey{{AccountID: "a"}, {AccountID: "b"}}})
	idx, ok := r.cached("k")
	if !ok || idx.total != 7 {
		t.Fatalf("cached = %+v, %v", idx, ok)
	}
	r.index["k"] = windowIndex{at: time.Now().Add(-indexTTL)}
	if _, ok := r.cached("k"); ok {
		t.Fatal("hit after the TTL")
	}
	// A page past the last identity groups nothing and keeps the window's totals.
	res, err := r.pageFrom(context.Background(), nil, Filter{}, pageQuery{Page: 9, Limit: 25}, idx)
	if err != nil || len(res.Page) != 0 || res.Total != 7 || res.Identities != 2 {
		t.Fatalf("pageFrom = %+v, %v", res, err)
	}
}
