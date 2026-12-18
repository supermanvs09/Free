package anomalylist

import (
	"fmt"
	"time"
)

func boundedWindow(from, to *time.Time, now time.Time) (*time.Time, *time.Time, error) {
	if from == nil && to == nil {
		f, t := now.Add(-24*time.Hour), now
		from, to = &f, &t
	} else if from == nil {
		f := to.Add(-24 * time.Hour)
		from = &f
	} else if to == nil {
		t := now
		to = &t
	}
	if !from.Before(*to) || to.Sub(*from) > 31*24*time.Hour {
		return nil, nil, fmt.Errorf("from must be before to")
	}
	return from, to, nil
}
