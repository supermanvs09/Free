package common

import (
	"testing"
	"time"
)

func TestNormalizeAnomalyWindow(t *testing.T) {
	now := time.Date(2026, 1, 4, 12, 0, 0, 0, time.UTC)
	start := now.Add(-12 * time.Hour)
	end := now.Add(-2 * time.Hour)
	bad := now.Add(-32 * 24 * time.Hour)
	tests := []struct {
		name             string
		from, to         *time.Time
		wantFrom, wantTo time.Time
		invalid          bool
	}{
		{"default", nil, nil, now.Add(-24 * time.Hour), now, false},
		{"from only", &start, nil, start, now, false},
		{"to only", nil, &end, end.Add(-24 * time.Hour), end, false},
		{"explicit", &start, &end, start, end, false},
		{"bad order", &end, &start, time.Time{}, time.Time{}, true},
		{"too long", &bad, &now, time.Time{}, time.Time{}, true},
	}
	for _, x := range tests {
		t.Run(x.name, func(t *testing.T) {
			f, e, err := NormalizeAnomalyWindow(x.from, x.to, now)
			if x.invalid {
				if err == nil {
					t.Fatal("expected error")
				}
				return
			}
			if err != nil || !f.Equal(x.wantFrom) || !e.Equal(x.wantTo) {
				t.Fatalf("got %v %v %v", f, e, err)
			}
		})
	}
}
