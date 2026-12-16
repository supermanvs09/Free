package anomalylist

import (
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

func TestCanonicalObservedValues(t *testing.T) {
	cases := []struct {
		a, b  string
		equal bool
	}{
		{`{"b":2,"a":1}`, `{"a":1.0,"b":2}`, true},
		{`1e3`, `1000.0`, true},
		{`"1"`, `1`, false},
		{`[1,2]`, `[2,1]`, false},
		{`{"v":1}`, `{"v":2}`, false},
	}
	for _, tc := range cases {
		a, _, err := canonicalJSON([]byte(tc.a))
		if err != nil {
			t.Fatal(err)
		}
		b, _, err := canonicalJSON([]byte(tc.b))
		if err != nil {
			t.Fatal(err)
		}
		if (a == b) != tc.equal {
			t.Fatalf("%s vs %s: %q %q", tc.a, tc.b, a, b)
		}
	}
}

func TestGroupsCapCountAndIsolateAccountStateAndValue(t *testing.T) {
	groups := map[groupedKey]*aggregate{}
	ref := common.AnomalyIdentityRef{SourceType: "EC2", IdentityName: "identity", DisplayName: "name"}
	start := time.Date(2026, 10, 13, 9, 0, 0, 0, time.UTC)
	mk := func(account, state, value string, id int64, sev string) {
		key, raw, err := canonicalJSON([]byte(value))
		if err != nil {
			t.Fatal(err)
		}
		a := scopedAlert{AccountID: account, Row: common.AlertRow{ID: id, Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "identity"}, Dimension: "frequency", Status: state, CreatedAt: start.Add(time.Duration(id) * time.Second)}}
		addGroupedAlert(groups, a, ref, key, raw, &sev)
	}
	for i := int64(1201); i >= 1; i-- {
		s := "Low"
		if i == 1201 {
			s = "Critical"
		}
		mk("a", "open", `150`, i, s)
	}
	mk("a", "open", `200`, 1202, "High")
	mk("a", "closed", `150`, 1203, "Medium")
	mk("b", "open", `150`, 1204, "Low")
	if len(groups) != 4 {
		t.Fatalf("expected 4 isolated groups, got %d", len(groups))
	}
	k, _, _ := canonicalJSON([]byte("150"))
	g := groups[groupedKey{identityKey{"a", "EC2", "identity"}, "frequency", "open", k}]
	if g == nil || g.item.Count != 100 || g.item.Severity == nil || *g.item.Severity != "Critical" || !g.item.LatestDetectedAt.Equal(start.Add(1201*time.Second)) {
		t.Fatalf("incorrect grouped count, severity or latest timestamp: %+v", g)
	}
}
func TestNestedResponseAndPagination(t *testing.T) {
	groups := map[groupedKey]*aggregate{}
	base := time.Date(2026, 10, 13, 9, 0, 0, 0, time.UTC)
	add := func(account, name, dimension, value string, id int64) {
		ref := common.AnomalyIdentityRef{SourceType: "EC2", IdentityName: name, DisplayName: name}
		key, raw, err := canonicalJSON([]byte(value))
		if err != nil {
			t.Fatal(err)
		}
		alert := scopedAlert{AccountID: account, Row: common.AlertRow{ID: id, Key: common.MonitoringKey{SourceType: "EC2", IdentityName: name}, Dimension: dimension, Status: "open", CreatedAt: base.Add(time.Duration(id) * time.Second)}}
		sev := "High"
		addGroupedAlert(groups, alert, ref, key, raw, &sev)
	}
	for i := int64(100); i >= 1; i-- {
		add("acct1", "identity-A", "frequency", `545`, i)
	}
	add("acct1", "identity-A", "frequency", `544`, 101)
	add("acct1", "identity-A", "resource_pattern", `"resource-A"`, 102)
	add("acct2", "identity-B", "frequency", `1`, 103)
	page1 := nestedResponse(groups, "", 1, 1)
	if page1.TotalCount != 4 || page1.TotalIdentities != 2 || page1.PageCount != 2 || len(page1.Items) != 1 || page1.Items[0].Identity.IdentityName != "identity-B" {
		t.Fatalf("bad page 1: %+v", page1)
	}
	page2 := nestedResponse(groups, "", 2, 1)
	if page2.TotalCount != 4 || page2.TotalIdentities != 2 || page2.PageCount != 2 || len(page2.Items) != 1 || page2.Items[0].Identity.IdentityName != "identity-A" || len(page2.Items[0].Dimensions) != 2 {
		t.Fatalf("bad page 2: %+v", page2)
	}
	var frequency *Dimension
	for i := range page2.Items[0].Dimensions {
		if page2.Items[0].Dimensions[i].Dimension == "frequency" {
			frequency = &page2.Items[0].Dimensions[i]
		}
	}
	if frequency == nil || len(frequency.Groups) != 2 || frequency.Groups[0].Count != 1 || frequency.Groups[1].Count != 100 {
		t.Fatalf("bad frequency grouping: %+v", frequency)
	}
	encoded, err := json.Marshal(page2)
	if err != nil {
		t.Fatal(err)
	}
	text := string(encoded)
	for _, part := range []string{`"dimensions"`, `"groups"`, `"total_count":4`, `"total_identities":2`, `"count":"99+"`} {
		if !strings.Contains(text, part) {
			t.Fatalf("missing %s: %s", part, text)
		}
	}
	if strings.Contains(text, `canonical_identity_id`) {
		t.Fatal(text)
	}
	empty := nestedResponse(map[groupedKey]*aggregate{}, "", 1, 25)
	encoded, err = json.Marshal(empty)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(encoded), `"items":[]`) {
		t.Fatalf("expected empty items array: %s", encoded)
	}
}

func TestBoundedWindow(t *testing.T) {
	now := time.Date(2026, 10, 13, 10, 0, 0, 0, time.UTC)
	from, to, err := boundedWindow(nil, nil, now)
	if err != nil || !to.Equal(now) || !from.Equal(now.Add(-24*time.Hour)) {
		t.Fatalf("bad default %v %v %v", from, to, err)
	}
	fixed := now.Add(-48 * time.Hour)
	from, to, err = boundedWindow(nil, &fixed, now)
	if err != nil || !from.Equal(fixed.Add(-24*time.Hour)) || !to.Equal(fixed) {
		t.Fatalf("bad end-only %v %v %v", from, to, err)
	}
	old := now.Add(-32 * 24 * time.Hour)
	if _, _, err = boundedWindow(&old, nil, now); err == nil {
		t.Fatal("window too long should fail")
	}
	future := now.Add(time.Hour)
	if _, _, err = boundedWindow(&future, nil, now); err == nil {
		t.Fatal("future start should fail")
	}
}

func TestCountCapAndSeverityUseNewest99(t *testing.T) {
	groups := map[groupedKey]*aggregate{}
	ref := common.AnomalyIdentityRef{SourceType: "EC2", IdentityName: "identity", DisplayName: "name"}
	key, raw, err := canonicalJSON([]byte(`"value"`))
	if err != nil {
		t.Fatal(err)
	}
	base := time.Date(2026, 10, 13, 9, 0, 0, 0, time.UTC)
	for i := 120; i >= 1; i-- {
		a := scopedAlert{AccountID: "a", Row: common.AlertRow{ID: int64(i), Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "identity"}, Dimension: "frequency", Status: "open", CreatedAt: base.Add(time.Duration(i) * time.Second)}}
		sev := "Low"
		if i == 22 {
			sev = "High"
		}
		if i == 21 {
			sev = "Critical"
		} // 99th and 100th newest
		addGroupedAlert(groups, a, ref, key, raw, &sev)
		g := groups[groupedKey{identityKey{"a", "EC2", "identity"}, "frequency", "open", key}]
		n := 121 - i
		if n == 98 && (g.item.Count != 98) {
			t.Fatalf("98: %+v", g.item.Group)
		}
		if n == 99 && (g.item.Count != 99 || g.item.Severity == nil || *g.item.Severity != "High") {
			t.Fatalf("99: %+v", g.item.Group)
		}
		if n == 100 && (g.item.Count != 100 || *g.item.Severity != "High") {
			t.Fatalf("100: %+v", g.item.Group)
		}
	}
	g := groups[groupedKey{identityKey{"a", "EC2", "identity"}, "frequency", "open", key}]
	if g.item.Count != 100 || *g.item.Severity != "High" {
		t.Fatalf("after cap: %+v", g.item.Group)
	}
}

func TestStageBatchSkipsSeverityLookupsAfterFirst99AcrossBatches(t *testing.T) {
	groups := map[groupedKey]*aggregate{}
	counts := map[groupedKey]int64{}
	ref := common.AnomalyIdentityRef{SourceType: "EC2", IdentityName: "id", DisplayName: "display"}
	k := identityKey{"acct", "EC2", "id"}
	refs := map[identityKey]common.AnomalyIdentityRef{k: ref}
	mk := func(i int) scopedAlert {
		return scopedAlert{AccountID: "acct", Row: common.AlertRow{ID: int64(i), Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "id"}, Dimension: "frequency", Status: "open", EventID: strconv.Itoa(i), ObservedValue: []byte(`1`), CreatedAt: time.Unix(int64(i), 0)}}
	}
	var first []scopedAlert
	for i := 120; i > 22; i-- {
		first = append(first, mk(i))
	} // 98
	staged, ids, err := stageBatch(first, refs, counts, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(ids["acct"]) != 98 {
		t.Fatalf("expected 98 lookups, got %d", len(ids["acct"]))
	}
	sev := "Low"
	for _, v := range staged {
		addGroupedAlert(groups, v.alert, v.ref, v.valueKey, v.raw, &sev)
	}
	second := []scopedAlert{mk(22), mk(21), mk(20)}
	staged, ids, err = stageBatch(second, refs, counts, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(ids["acct"]) != 1 || ids["acct"][0] != "22" || !staged[0].needsSeverity || staged[1].needsSeverity || staged[2].needsSeverity {
		t.Fatalf("incorrect 99 cutoff: %+v %+v", staged, ids)
	}
}

func TestGroupJSONDoesNotExposeCountDisplay(t *testing.T) {
	raw, err := json.Marshal(Group{Count: 100})
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	if err = json.Unmarshal(raw, &fields); err != nil {
		t.Fatal(err)
	}
	if _, ok := fields["count_display"]; ok {
		t.Fatalf("unexpected count_display: %s", raw)
	}
	// The cap renders as the literal "99+"; counts below it stay numbers.
	if fields["count"] != "99+" {
		t.Fatalf("expected capped count rendered as \"99+\": %s", raw)
	}
	raw, err = json.Marshal(Group{Count: 99})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"count":99,`) {
		t.Fatalf("expected numeric count below the cap: %s", raw)
	}
}

func TestSeverityCountsRepresentGroups(t *testing.T) {
	c := SeverityCounts{}
	critical, low := "Critical", "Low"
	addGroupSeverity(&c, &critical)
	addGroupSeverity(&c, &low)
	addGroupSeverity(&c, nil)
	if c.Critical != 1 || c.Low != 1 || c.Unknown != 1 || c.High != 0 {
		t.Fatalf("wrong group severity counts: %+v", c)
	}
}

func TestKeepScoped(t *testing.T) {
	row := func(account string) scopedAlert {
		return scopedAlert{AccountID: account, Row: common.AlertRow{Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "same"}}}
	}
	all := func() []scopedAlert { return []scopedAlert{row("a"), row("b")} }
	if got := keepScoped(all(), nil); len(got) != 2 {
		t.Fatalf("nil scope must keep every row: %+v", got)
	}
	if got := keepScoped(all(), map[identityKey]bool{{"b", "EC2", "same"}: true}); len(got) != 1 || got[0].AccountID != "b" {
		t.Fatalf("scoped rows leaked: %+v", got)
	}
	if got := keepScoped(all(), map[identityKey]bool{}); len(got) != 0 {
		t.Fatalf("empty scope leaked: %+v", got)
	}
}

func TestGroupPaginationSlicesGroupsAndComputesMetadata(t *testing.T) {
	groups := map[groupedKey]*aggregate{}
	base := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	ref := common.AnomalyIdentityRef{SourceType: "LAMBDA", IdentityName: "fn-1", DisplayName: "fn-1"}
	sev := "High"

	for i := 1; i <= 5; i++ {
		val := `"` + strconv.Itoa(i) + `"`
		k, raw, err := canonicalJSON([]byte(val))
		if err != nil {
			t.Fatal(err)
		}
		a := scopedAlert{
			AccountID: "acct-1",
			Row: common.AlertRow{
				ID:        int64(i),
				Key:       common.MonitoringKey{SourceType: "LAMBDA", IdentityName: "fn-1"},
				Dimension: "resource_pattern",
				Status:    "open",
				CreatedAt: base.Add(time.Duration(i) * time.Minute),
			},
		}
		addGroupedAlert(groups, a, ref, k, raw, &sev)
	}

	p1 := nestedResponseWithGroups(groups, "", 1, 10, 1, 2)
	if p1.GroupPage != 1 || p1.GroupLimit != 2 || p1.TotalCount != 5 || len(p1.Items) != 1 {
		t.Fatalf("unexpected page 1 response: %+v", p1)
	}
	if p1.Items[0].TotalGroups != 5 || p1.Items[0].GroupPageCount != 3 {
		t.Fatalf("unexpected identity group metadata: %+v", p1.Items[0])
	}
	dim1 := p1.Items[0].Dimensions[0]
	if dim1.TotalGroups != 5 || dim1.GroupPage != 1 || dim1.GroupLimit != 2 || dim1.GroupPageCount != 3 || !dim1.HasMoreGroups || len(dim1.Groups) != 2 {
		t.Fatalf("unexpected dim page 1: %+v", dim1)
	}
	if dim1.Groups[0].LatestID != 5 || dim1.Groups[1].LatestID != 4 {
		t.Fatalf("expected newest groups [5,4], got [%d,%d]", dim1.Groups[0].LatestID, dim1.Groups[1].LatestID)
	}

	p3 := nestedResponseWithGroups(groups, "", 1, 10, 3, 2)
	dim3 := p3.Items[0].Dimensions[0]
	if dim3.HasMoreGroups || len(dim3.Groups) != 1 || dim3.Groups[0].LatestID != 1 {
		t.Fatalf("unexpected dim page 3: %+v", dim3)
	}

	p4 := nestedResponseWithGroups(groups, "", 1, 10, 4, 2)
	dim4 := p4.Items[0].Dimensions[0]
	if dim4.HasMoreGroups || dim4.Groups == nil || len(dim4.Groups) != 0 {
		t.Fatalf("expected empty non-nil groups slice on out-of-range group_page, got %+v", dim4)
	}
}
