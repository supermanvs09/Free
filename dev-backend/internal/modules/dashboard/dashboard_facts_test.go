package dashboard

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"nhi-backend-api/internal/identitygraph"
)

var factsNow = time.Date(2026, 12, 11, 15, 30, 0, 0, time.UTC)

func newResp() *DashboardOverviewResponse {
	return &DashboardOverviewResponse{Charts: DashboardCharts{
		IdentitiesByType:            []identitygraph.TypeCountFilter{},
		IdentitiesByFunctionalClass: []identitygraph.ClassCountFilter{},
		IdentitiesByAccount:         []AccountCountItem{},
		IdentitiesByRegion:          []identitygraph.RegionFilter{},
		CredentialTypes:             []identitygraph.TypeCountFilter{},
		EventVolume:                 []GrowthPoint{},
	}}
}

func regionRow(account, region string, computed time.Time) factRow {
	return factRow{
		AccountID: account, Region: region, ComputedAt: computed, CloudTrailAvailable: true,
		TotalIdentities: 10, IdentitiesWithoutOwner: 2, IdentitiesReachable: 1, IdentitiesUnused90d: 4,
		TotalCredentials: 6, CredentialsUsed90d: 5, CredentialsUnused90d: 1, CredentialsNotUsedByIdentity: 3,
		PermissionsUsed: 25, PermissionsGranted: 100,
		IdentitiesByType:    map[string]int64{"iam_role": 7, "iam_user": 3},
		IdentitiesByPurpose: map[string]int64{"workload": 10},
		CredentialsByType:   map[string]int64{"access_key": 6},
	}
}

func TestApplyFactsSumsRegionRowsAndIgnoresAllRollup(t *testing.T) {
	older := factsNow.Add(-2 * time.Hour)
	rows := []factRow{
		regionRow("111111111111", "ap-south-1", factsNow),
		regionRow("111111111111", "global", older),
		regionRow("222222222222", "global", factsNow),
		// The rollup carries the account's totals again; it must not be added.
		{AccountID: "111111111111", Region: "all", ComputedAt: factsNow, CloudTrailAvailable: true,
			TotalIdentities: 20, TotalCredentials: 12, PermissionsUsed: 50, PermissionsGranted: 200,
			IdentitiesByType: map[string]int64{"iam_role": 14}},
	}
	resp := newResp()
	applyFacts(resp, rows, factsNow)

	k := resp.KPIs
	want := DashboardKPIs{
		TotalIdentities: 30, ShadowIdentities: 6, PubliclyAccessible: 3, StaleIdentities: 12,
		TotalCredentials: 18, ActiveCredentials: 15, StaleCredentials: 3, OrphanedCredentials: 9,
		AccountsScanned: 2, PermissionUtilizationPct: 25,
	}
	if k != want {
		t.Fatalf("kpis = %+v\nwant   %+v", k, want)
	}
	if resp.Charts.StaleVsActive != (StaleVsActive{Active: 18, Stale: 12}) {
		t.Fatalf("stale_vs_active = %+v", resp.Charts.StaleVsActive)
	}
	if got := resp.Charts.IdentitiesByType; !reflect.DeepEqual(got, []identitygraph.TypeCountFilter{{Type: "iam_role", Count: 21}, {Type: "iam_user", Count: 9}}) {
		t.Fatalf("identities_by_type = %+v", got)
	}
	if got := resp.Charts.IdentitiesByFunctionalClass; !reflect.DeepEqual(got, []identitygraph.ClassCountFilter{{Class: "workload", Count: 30}}) {
		t.Fatalf("identities_by_functional_class = %+v", got)
	}
	if got := resp.Charts.CredentialTypes; !reflect.DeepEqual(got, []identitygraph.TypeCountFilter{{Type: "access_key", Count: 18}}) {
		t.Fatalf("credential_types = %+v", got)
	}
	if got := resp.Charts.IdentitiesByAccount; !reflect.DeepEqual(got, []AccountCountItem{{AccountID: "111111111111", Count: 20}, {AccountID: "222222222222", Count: 10}}) {
		t.Fatalf("identities_by_account = %+v", got)
	}
	if got := resp.Charts.IdentitiesByRegion; !reflect.DeepEqual(got, []identitygraph.RegionFilter{{Region: "global", Count: 20}, {Region: "ap-south-1", Count: 10}}) {
		t.Fatalf("identities_by_region = %+v", got)
	}
	if !resp.ActivityDataAvailable {
		t.Fatal("activity_data_available = false, want true")
	}
	if resp.FactsComputedAt == nil || !resp.FactsComputedAt.Equal(older) {
		t.Fatalf("facts_computed_at = %v, want %v (the oldest row)", resp.FactsComputedAt, older)
	}
	if len(resp.Charts.EventVolume) != 0 {
		t.Fatalf("event_volume = %+v, want empty (no CloudTrail series)", resp.Charts.EventVolume)
	}
}

func TestApplyFactsActivityFlagNeedsEveryRegionRow(t *testing.T) {
	a := regionRow("111111111111", "global", factsNow)
	b := regionRow("111111111111", "ap-south-1", factsNow)
	b.CloudTrailAvailable = false
	resp := newResp()
	applyFacts(resp, []factRow{a, b}, factsNow)
	if resp.ActivityDataAvailable {
		t.Fatal("activity_data_available = true with one row lacking CloudTrail")
	}

	// Only the rollup row: no region facts, so no activity claim.
	resp = newResp()
	applyFacts(resp, []factRow{{AccountID: "111111111111", Region: "all", ComputedAt: factsNow, CloudTrailAvailable: true}}, factsNow)
	if resp.ActivityDataAvailable || resp.KPIs.AccountsScanned != 0 {
		t.Fatalf("rollup only: available=%v accounts=%d", resp.ActivityDataAvailable, resp.KPIs.AccountsScanned)
	}
}

func TestApplyFactsNoRows(t *testing.T) {
	resp := newResp()
	applyFacts(resp, nil, factsNow)
	if resp.KPIs != (DashboardKPIs{}) || resp.ActivityDataAvailable || resp.FactsComputedAt != nil {
		t.Fatalf("empty facts: kpis=%+v available=%v computed=%v", resp.KPIs, resp.ActivityDataAvailable, resp.FactsComputedAt)
	}
	// Slices stay non-nil so they serialise as [] rather than null.
	b, _ := json.Marshal(resp.Charts)
	var charts map[string]json.RawMessage
	_ = json.Unmarshal(b, &charts)
	for _, key := range []string{"identities_by_type", "identities_by_functional_class", "identities_by_account", "identities_by_region", "credential_types", "event_volume"} {
		if string(charts[key]) != "[]" {
			t.Errorf("%s = %s, want []", key, charts[key])
		}
	}
}

func TestApplyFactsZeroGrantedGivesZeroPct(t *testing.T) {
	r := regionRow("111111111111", "global", factsNow)
	r.PermissionsGranted = 0
	resp := newResp()
	applyFacts(resp, []factRow{r}, factsNow)
	if resp.KPIs.PermissionUtilizationPct != 0 {
		t.Fatalf("pct = %v, want 0", resp.KPIs.PermissionUtilizationPct)
	}
}

func TestApplyFactsEventVolumeFromRollupRows(t *testing.T) {
	rows := []factRow{
		// A region row's series is ignored: event volume is account-wide.
		func() factRow {
			r := regionRow("111111111111", "global", factsNow)
			r.Events30d = map[string]int64{"2026-12-11": 999}
			return r
		}(),
		{AccountID: "111111111111", Region: "all", ComputedAt: factsNow,
			Events30d: map[string]int64{"2026-12-11": 5, "2026-12-01": 7, "2026-10-01": 100}},
		{AccountID: "222222222222", Region: "all", ComputedAt: factsNow,
			Events30d: map[string]int64{"2026-12-11": 3}},
		// NULL series (no CloudTrail) adds nothing.
		{AccountID: "333333333333", Region: "all", ComputedAt: factsNow},
	}
	resp := newResp()
	applyFacts(resp, rows, factsNow)
	ev := resp.Charts.EventVolume
	if len(ev) != eventVolumeDays {
		t.Fatalf("event_volume has %d points, want %d", len(ev), eventVolumeDays)
	}
	if ev[0].Date != "2026-11-12" || ev[len(ev)-1].Date != "2026-12-11" {
		t.Fatalf("window = %s..%s, want 2026-11-12..2026-12-11", ev[0].Date, ev[len(ev)-1].Date)
	}
	byDay := map[string]int{}
	total := 0
	for _, p := range ev {
		byDay[p.Date] = p.Count
		total += p.Count
	}
	if byDay["2026-12-11"] != 8 || byDay["2026-12-01"] != 7 || total != 15 {
		t.Fatalf("event_volume = %+v (want 12-11=8, 12-01=7, total 15; out-of-window day dropped)", ev)
	}
}

func TestDecodeCountMap(t *testing.T) {
	if m, err := decodeCountMap(nil); err != nil || m != nil {
		t.Fatalf("NULL: %v %v", m, err)
	}
	m, err := decodeCountMap([]byte(`{"iam_role": 42, "iam_user": 7}`))
	if err != nil || m["iam_role"] != 42 || m["iam_user"] != 7 {
		t.Fatalf("map: %v %v", m, err)
	}
	if _, err := decodeCountMap([]byte(`[{"type":"iam_role","count":1}]`)); err == nil {
		t.Fatal("array shape should be reported as unreadable")
	}
}

func TestSortedCountsDropsZeroAndBlankAndIsStable(t *testing.T) {
	dst := map[string]int64{}
	addCounts(dst, map[string]int64{"b": 2, "a": 2, "": 9, "z": 0, "c": 5})
	got := sortedCounts(dst)
	want := []keyCount{{"c", 5}, {"a", 2}, {"b", 2}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("sortedCounts = %+v, want %+v", got, want)
	}
}
