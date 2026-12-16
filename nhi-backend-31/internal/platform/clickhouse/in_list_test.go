package clickhouse

import (
	"os"
	"regexp"
	"testing"
)

// has({list:Array(String)}, col) scans the whole list once per row: 1,000
// event ids over 2.8M rows took 5.6 s and tripped the 5 s query timeout
// (dashboard summary, anomalies 504). col IN {list:Array(String)} hashes the
// list once: 0.04 s. Keep long lists on IN.
func TestLongListsUseIN(t *testing.T) {
	slow := regexp.MustCompile(`has\(\s*\{(event_ids|names|keys):Array`)
	for _, f := range []string{
		"event_identity.go",
		"../../modules/genome/common/monitoring_events.go",
		"../../modules/genome/common/monitoring_key.go",
		"../../modules/genome/summarycommon/monitoring_events_store.go",
	} {
		src, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if loc := slow.FindIndex(src); loc != nil {
			t.Errorf("%s: has() over a long list at byte %d; use col IN {list:Array(String)}", f, loc[0])
		}
	}
}
