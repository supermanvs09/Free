package humanidentitygraph

import (
	"encoding/json"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"nhi-backend-api/internal/modules/humanidentitygraph/engine"
)

func TestParseAccountIDs(t *testing.T) {
	many := make([]string, 51)
	for i := range many {
		many[i] = strconv.Itoa(100000000000 + i)
	}

	cases := []struct {
		name  string
		query string
		want  []string
		fail  bool
	}{
		{"no parameter means all accounts", "", nil, false},
		{"one account", "account_id=111111111111", []string{"111111111111"}, false},
		{"several, order kept, spaces trimmed", "account_id=222222222222,%20111111111111", []string{"222222222222", "111111111111"}, false},
		{"duplicates dropped", "account_id=111111111111,111111111111", []string{"111111111111"}, false},
		{"11 digits", "account_id=11111111111", nil, true},
		{"13 digits", "account_id=1111111111111", nil, true},
		{"letters", "account_id=abc", nil, true},
		{"empty value", "account_id=", nil, true},
		{"empty item", "account_id=111111111111,", nil, true},
		{"given twice", "account_id=111111111111&account_id=222222222222", nil, true},
		{"51 accounts", "account_id=" + strings.Join(many, ","), nil, true},
		{"50 accounts", "account_id=" + strings.Join(many[:50], ","), many[:50], false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			q, err := url.ParseQuery(c.query)
			if err != nil {
				t.Fatal(err)
			}
			got, err := parseAccountIDs(q)
			if (err != nil) != c.fail {
				t.Fatalf("error = %v, want failure %v", err, c.fail)
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Fatalf("got %v, want %v", got, c.want)
			}
		})
	}
}

func TestNewHumansResponse(t *testing.T) {
	people := []engine.HumanSummary{
		{ID: "1", UserName: "raj", AccountID: "222222222222"},
		{ID: "2", UserName: "jane", AccountID: "111111111111"},
		{ID: "3", UserName: "al", AccountID: "222222222222"},
		{ID: "4", UserName: "no-account"},
	}

	all := newHumansResponse(people, nil)
	if !reflect.DeepEqual(all.Meta.Accounts, []string{"111111111111", "222222222222"}) || all.Meta.Total != 4 || all.Meta.AccountIDs != nil {
		t.Fatalf("no filter: %+v", all.Meta)
	}

	asked := []string{"222222222222", "111111111111"}
	got := newHumansResponse(people[:3], asked)
	if !reflect.DeepEqual(got.Meta.AccountIDs, asked) || !reflect.DeepEqual(got.Meta.Accounts, []string{"111111111111", "222222222222"}) {
		t.Fatalf("filter: %+v", got.Meta)
	}

	none := newHumansResponse(nil, []string{"333333333333"})
	b, err := json.Marshal(none)
	if err != nil {
		t.Fatal(err)
	}
	// an empty result is [] and not null, and meta is the last key
	if want := `{"data":[],"meta":{"account_ids":["333333333333"],"accounts":[],"total":0}}`; string(b) != want {
		t.Fatalf("empty result: %s\nwant %s", b, want)
	}

	b, _ = json.Marshal(all)
	if !strings.Contains(string(b), `"meta":{"accounts":["111111111111","222222222222"],"total":4}}`) {
		t.Fatalf("without a filter account_ids is left out: %s", b)
	}
}
