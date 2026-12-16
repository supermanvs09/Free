package correlation

import (
	"context"
	"errors"
	"testing"

	"nhi-backend-api/internal/platform/scope"
)

type stubResolver struct {
	ds                     *scope.DataScope
	err                    error
	gotUser, gotTenant, db string
}

func (s *stubResolver) Resolve(_ context.Context, userID, tenantID, dbName string) (*scope.DataScope, error) {
	s.gotUser, s.gotTenant, s.db = userID, tenantID, dbName
	return s.ds, s.err
}

func TestScopeFollowsTheUsersSavedSelection(t *testing.T) {
	r := &stubResolver{ds: &scope.DataScope{AccountIDs: []string{"111111111111"}, Regions: []string{"us-east-1", "global"}}}
	s := &Service{resolver: r}
	c := caller{TenantID: "t1", DBName: "acme", UserID: "alice@example.com"}

	ds, view, err := s.scope(context.Background(), c)
	if err != nil {
		t.Fatal(err)
	}
	if r.gotUser != "alice@example.com" || r.gotTenant != "t1" || r.db != "acme" {
		t.Errorf("the resolver is asked for this caller: %q %q %q", r.gotUser, r.gotTenant, r.db)
	}
	if ds.Schema != "acme" || len(ds.AccountIDs) != 0 || len(ds.Regions) != 0 {
		t.Errorf("loading stays whole-tenant so the caches are shared: %+v", ds)
	}
	if view == nil || ds.View != view {
		t.Fatal("the user's selection rides on the scope as a view")
	}
	if !view.AllowsNode("arn:aws:iam::111111111111:role/a") || view.AllowsNode("arn:aws:iam::222222222222:role/b") {
		t.Error("the view allows the selected account and refuses the other")
	}
}

func TestScopeEmptySelectionShowsNothing(t *testing.T) {
	// A saved empty selection: like the other pages, nothing is shown.
	s := &Service{resolver: &stubResolver{ds: &scope.DataScope{AccountIDs: []string{}, Regions: []string{}}}}
	_, view, err := s.scope(context.Background(), caller{UserID: "u", TenantID: "t", DBName: "d"})
	if err != nil {
		t.Fatal(err)
	}
	if view == nil || !view.Empty() {
		t.Fatal("an empty selection is an empty view, not a view that allows everything")
	}
	if view.AllowsNode("arn:aws:s3:::bucket") || view.AllowsNode("*") {
		t.Error("an empty selection allows no node")
	}
}

func TestScopeResolverFailureIsNotFailOpen(t *testing.T) {
	s := &Service{resolver: &stubResolver{err: errors.New("settings unavailable")}}
	if ds, view, err := s.scope(context.Background(), caller{UserID: "u", TenantID: "t", DBName: "d"}); err == nil || ds != nil || view != nil {
		t.Errorf("when the selection cannot be read the request fails, it does not show everything: %v", err)
	}
}

func TestScopeWithoutResolverIsTheWholeTenant(t *testing.T) {
	s := &Service{}
	ds, view, err := s.scope(context.Background(), caller{DBName: "d"})
	if err != nil || view != nil || ds.View != nil {
		t.Errorf("tests without a resolver see the whole tenant: %v", err)
	}
}
