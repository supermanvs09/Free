package engine

import (
	"strings"
	"testing"

	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/remediation/domain"
)

// REMEDIATION_ONE_CLICK_ENABLED off: no fix is One-click eligible, whatever the account allows.
func TestOneClickSwitch(t *testing.T) {
	acct := &domain.Account{AccountID: "111122223333", Enabled: true, RoleARN: "arn:aws:iam::111122223333:role/r"}
	act := &domain.Action{ActionType: "deactivate_key", OneClickSupported: true}
	off := &Service{cfg: &config.RemediationConfig{}}
	if ok, why := off.oneClickEligible(acct, act, nil, ""); ok || !strings.Contains(why, "REMEDIATION_ONE_CLICK_ENABLED") {
		t.Fatalf("off: got %v %q", ok, why)
	}
	on := &Service{cfg: &config.RemediationConfig{Safety: config.RemediationSafetyConfig{OneClickEnabled: true}}}
	if ok, why := on.oneClickEligible(acct, act, nil, ""); ok || strings.Contains(why, "REMEDIATION_ONE_CLICK_ENABLED") {
		t.Fatalf("on: the switch must not be the reason, got %v %q", ok, why) // no provider here, so still not eligible
	}
	if off.OneClickEnabled() || !on.OneClickEnabled() {
		t.Fatal("OneClickEnabled does not follow the config")
	}
}
