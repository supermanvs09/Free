package anomalylist

import (
	"sort"
	"strings"
)

// groupSample is how many groups of a dimension a list response carries
// (newest first); the dimension's totals still count all of them. An identity
// with a new source IP per call had lakhs of groups, and one page of the list
// was 24-80 MB of JSON.
const groupSample = 20

// priorityBucket orders groups as the console does: Critical, High, Medium,
// Low, then the rest (pending, unknown, unrated) together.
func priorityBucket(sev *string) int {
	if sev == nil {
		return 4
	}
	switch strings.ToLower(*sev) {
	case "critical":
		return 0
	case "high":
		return 1
	case "medium":
		return 2
	case "low":
		return 3
	}
	return 4
}

// shapeGroups fills each dimension's totals from all its groups, then keeps
// only the groups the response carries: the newest groupSample per dimension,
// or with groupPage > 0 the identity's groups worst first, one page of
// groupLimit. The raw read uses it; the rollup read does the same in SQL.
func shapeGroups(resp *Response, groupPage, groupLimit int) {
	for i := range resp.Items {
		dims := resp.Items[i].Dimensions
		type ref struct {
			dim int
			g   Group
		}
		var all []ref
		for d := range dims {
			dim := &dims[d]
			dim.GroupCount = len(dim.Groups)
			for _, g := range dim.Groups {
				dim.AlertCount += g.Count
				if g.Count >= groupCountCap {
					dim.AlertCountCapped = true
				}
				if severityRank(g.Severity) <= 2 {
					dim.UnratedCount++
				}
				if severityRank(g.Severity) > severityRank(dim.Severity) {
					dim.Severity = g.Severity
				}
				if g.LatestDetectedAt.After(dim.LatestDetectedAt) {
					dim.LatestDetectedAt = g.LatestDetectedAt
				}
				all = append(all, ref{d, g})
			}
		}
		if groupPage < 1 {
			for d := range dims {
				if len(dims[d].Groups) > groupSample {
					dims[d].Groups = dims[d].Groups[:groupSample]
				}
			}
			continue
		}
		sort.SliceStable(all, func(a, b int) bool {
			x, y := all[a].g, all[b].g
			if bx, by := priorityBucket(x.Severity), priorityBucket(y.Severity); bx != by {
				return bx < by
			}
			if !x.LatestDetectedAt.Equal(y.LatestDetectedAt) {
				return x.LatestDetectedAt.After(y.LatestDetectedAt)
			}
			return x.LatestID > y.LatestID
		})
		start := min((groupPage-1)*groupLimit, len(all))
		end := min(start+groupLimit, len(all))
		for d := range dims {
			dims[d].Groups = []Group{}
		}
		for _, r := range all[start:end] {
			dims[r.dim].Groups = append(dims[r.dim].Groups, r.g)
		}
	}
}
