package identitypeers

import (
	"nhi-backend-api/internal/modules/genome/common"
	"testing"
)

func TestPeerGroupCountsScopeAndState(t *testing.T) {
	id := common.MonitoredIdentity{AccountID: "A", Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "one"}}
	rows := []common.GroupedAnomalyStat{{Key: common.ScopedMonitoringKey{AccountID: "A", SourceType: "EC2", IdentityName: "one"}, Dimension: "frequency", State: "open", Count: 2}, {Key: common.ScopedMonitoringKey{AccountID: "A", SourceType: "EC2", IdentityName: "one"}, Dimension: "resource", State: "open", Count: 1}, {Key: common.ScopedMonitoringKey{AccountID: "B", SourceType: "EC2", IdentityName: "one"}, Dimension: "wrong", State: "open", Count: 8}, {Key: common.ScopedMonitoringKey{AccountID: "A", SourceType: "EC2", IdentityName: "one"}, Dimension: "wrong", State: "closed", Count: 4}}
	n, dim := peerGroupSummary(rows, id)
	if n != 3 || dim != "frequency" {
		t.Fatalf("got %d %s", n, dim)
	}
}
