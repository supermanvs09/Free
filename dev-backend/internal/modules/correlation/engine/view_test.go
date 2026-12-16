package engine

import (
	"reflect"
	"sort"
	"testing"
)

const (
	roleA   = "arn:aws:iam::111111111111:role/app"
	roleB   = "arn:aws:iam::222222222222:role/other"
	lambdaA = "arn:aws:lambda:us-east-1:111111111111:function:f"
	lambdaW = "arn:aws:lambda:eu-west-1:111111111111:function:f"
	bucket  = "arn:aws:s3:::reports"
	aws     = "arn:aws:iam::aws:policy/ReadOnlyAccess"
)

func TestViewAllowsNode(t *testing.T) {
	v := NewView([]string{"111111111111"}, []string{"us-east-1", "global"})
	cases := []struct {
		name string
		arn  string
		want bool
	}{
		{"role in a selected account (IAM follows global)", roleA, true},
		{"role in an account that is not selected", roleB, false},
		{"function in a selected region", lambdaA, true},
		{"function in a region that is not selected", lambdaW, false},
		{"S3 bucket has no account: reached through an in-scope node", bucket, true},
		{"AWS managed policy", aws, true},
		{"every resource", "*", true},
		{"every S3 resource", "*:s3", true},
		{"service principal is a leaf", "lambda.amazonaws.com", true},
		{"not an ARN: fail closed", "some-workload-id", false},
		{"malformed ARN: fail closed", "arn:aws:iam", false},
		{"empty", "", false},
	}
	for _, c := range cases {
		if got := v.AllowsNode(c.arn); got != c.want {
			t.Errorf("%s: AllowsNode(%q) = %v, want %v", c.name, c.arn, got, c.want)
		}
	}
}

func TestViewIAMNeedsTheGlobalRegion(t *testing.T) {
	// The regions the user picked do not include "global", where IAM is recorded.
	v := NewView([]string{"111111111111"}, []string{"us-east-1"})
	if v.AllowsNode(roleA) {
		t.Error("an IAM role follows the global region, which is not selected")
	}
	if !v.AllowsNode(lambdaA) {
		t.Error("the Lambda is in the selected region")
	}
}

func TestViewNilAllowsEverything(t *testing.T) {
	var v *View
	for _, arn := range []string{roleA, roleB, bucket, "", "x"} {
		if !v.AllowsNode(arn) {
			t.Errorf("a nil view must allow %q", arn)
		}
	}
	if v.Empty() {
		t.Error("a nil view is not empty")
	}
}

func TestViewEmptySelectionShowsNothing(t *testing.T) {
	for name, v := range map[string]*View{
		"no accounts": NewView(nil, []string{"us-east-1"}),
		"no regions":  NewView([]string{"111111111111"}, nil),
		"neither":     NewView(nil, nil),
	} {
		if !v.Empty() {
			t.Errorf("%s: the view is empty", name)
		}
		for _, arn := range []string{roleA, bucket, "*", aws} {
			if v.AllowsNode(arn) {
				t.Errorf("%s: an empty selection must not allow %q", name, arn)
			}
		}
	}
}

func TestNodeRegion(t *testing.T) {
	cases := map[string]string{
		roleA:                  globalRegion,
		lambdaA:                "us-east-1",
		bucket:                 "",
		aws:                    "",
		"*":                    "",
		"lambda.amazonaws.com": "",
		"arn:aws:sts::111111111111:assumed-role/r/s": globalRegion,
	}
	for arn, want := range cases {
		if got := NodeRegion(arn); got != want {
			t.Errorf("NodeRegion(%q) = %q, want %q", arn, got, want)
		}
	}
}

func TestFilterPathsCutsAtTheBoundary(t *testing.T) {
	v := NewView([]string{"111111111111"}, []string{"us-east-1", "global"})
	inside := BlastRadiusPath{SourceARN: roleA, TargetARN: bucket,
		Hops: []PathHop{{FromARN: roleA, ToARN: bucket}}}
	leaves := BlastRadiusPath{SourceARN: roleA, TargetARN: roleB,
		Hops: []PathHop{{FromARN: roleA, ToARN: roleB}}}
	viaOutside := BlastRadiusPath{SourceARN: roleA, TargetARN: bucket,
		Hops: []PathHop{{FromARN: roleA, ToARN: roleB}, {FromARN: roleB, ToARN: bucket}}}

	got := v.FilterPaths([]BlastRadiusPath{inside, leaves, viaOutside})
	if len(got) != 1 || got[0].TargetARN != bucket || len(got[0].Hops) != 1 {
		t.Fatalf("only the path that stays inside survives: %+v", got)
	}
	if all := (*View)(nil).FilterPaths([]BlastRadiusPath{inside, leaves}); len(all) != 2 {
		t.Errorf("a nil view keeps every path: %d", len(all))
	}
}

func TestScopeBlastRadiusDoesNotTouchTheOriginal(t *testing.T) {
	v := NewView([]string{"111111111111"}, []string{"us-east-1", "global"})
	res := &BlastRadiusResult{SourceARN: roleA, Paths: []BlastRadiusPath{
		{SourceARN: roleA, TargetARN: bucket, Phase: 1, PathType: PathDirectAccess,
			Hops: []PathHop{{FromARN: roleA, ToARN: bucket}}},
		{SourceARN: roleA, TargetARN: roleB, Phase: 3, PathType: PathCrossAccount,
			Hops: []PathHop{{FromARN: roleA, ToARN: roleB}}},
	}}
	e := NewEngine(nil)
	out, err := e.scopeBlastRadius(nil, v, res)
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Paths) != 1 || out.TotalPaths != 1 || out.CrossAccountPaths != 0 {
		t.Errorf("the cross-account path is cut and the summary follows: %+v", out)
	}
	if len(res.Paths) != 2 {
		t.Errorf("the whole-tenant original (the cached one) is left alone: %d paths", len(res.Paths))
	}

	// A source outside the selection does not exist for this user.
	other := &BlastRadiusResult{SourceARN: roleB}
	if _, err := e.scopeBlastRadius(nil, v, other); err != ErrCredentialNotFound {
		t.Errorf("a source outside the selection is not found, got %v", err)
	}
	// No view: the result is returned as it is.
	if same, err := e.scopeBlastRadius(nil, nil, res); err != nil || same != res {
		t.Errorf("a nil view returns the same result: %v", err)
	}
}

func TestScopeInbound(t *testing.T) {
	v := NewView([]string{"111111111111"}, []string{"us-east-1", "global"})
	in := &InboundResult{RoleARN: roleA, AccountID: "111111111111",
		Principals: []InboundPrincipal{
			{Kind: PrincipalRole, Value: roleA, Account: "111111111111"},
			{Kind: PrincipalRole, Value: roleB, Account: "222222222222"},
			{Kind: PrincipalService, Value: "lambda.amazonaws.com"},
		},
		Callers: []InboundCaller{
			{ARN: roleA, Path: []string{roleA, roleA}},
			{ARN: roleB, Path: []string{roleB, roleA}},
		},
	}
	out, ok := v.scopeInbound(in)
	if !ok || len(out.Principals) != 2 || len(out.Callers) != 1 {
		t.Fatalf("principals and callers outside the selection are dropped: %+v", out)
	}
	if len(in.Principals) != 3 {
		t.Error("the whole-tenant original is left alone")
	}
	if _, ok := v.scopeInbound(&InboundResult{RoleARN: roleB}); ok {
		t.Error("a role outside the selection is not found")
	}
}

func TestCypherParams(t *testing.T) {
	p := map[string]interface{}{}
	(*View)(nil).cypherParams(p)
	if p["scoped"] != false {
		t.Errorf("no view turns the condition off: %v", p["scoped"])
	}
	q := map[string]interface{}{}
	NewView([]string{"111111111111"}, []string{"us-east-1"}).cypherParams(q)
	if q["scoped"] != true {
		t.Errorf("a view turns it on: %v", q["scoped"])
	}
	accs := []string{}
	for _, a := range q["vacc"].([]interface{}) {
		accs = append(accs, a.(string))
	}
	sort.Strings(accs)
	if !reflect.DeepEqual(accs, []string{"111111111111"}) {
		t.Errorf("the accounts are passed on: %v", accs)
	}
}
