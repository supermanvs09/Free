package engine

import (
	"context"
	"encoding/json"
	"sort"
	"strings"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
)

// How another person is connected to an item.
const (
	HowDirect  = "direct"  // the policy is attached to their own user
	HowMember  = "member"  // they are in the group
	HowUsed    = "used"    // one of their sessions assumed the role
	HowTrusted = "trusted" // the role's trust policy names their IAM user
)

// SharedItem is a policy, group or role of the viewed person that other people
// are connected to as well.
type SharedItem struct {
	Key        string   `json:"key"`
	EntityType string   `json:"entityType"`
	Holders    []Holder `json:"holders"`
}

// Holder is one other person connected to a SharedItem.
type Holder struct {
	ID        string  `json:"id"`
	UserName  string  `json:"user_name"`
	Email     string  `json:"email"`
	AccountID string  `json:"account_id"`
	How       string  `json:"how"`
	LastUsed  *string `json:"last_used"` // set for "used" only
}

// Connection is one stored link between another person and one of the viewed
// person's items.
type Connection struct {
	ItemKey, EntityType, HolderKey, How, Evidence string
}

// Rules behind each kind of link: 1 HAS_IDENTITY, 2 MEMBER_OF, 3 ATTACHED_TO_HUMAN,
// 8 CAN_ASSUME, 10 INITIATES, 11 ASSUMES.
const sharedCypher = `
	MATCH (root:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:3}]->(item)
	WHERE item.key STARTS WITH 'policy:'
	WITH DISTINCT root, item
	MATCH (h)-[:HI_RELATED {tenant:$tenant, ruleId:3}]->(item) WHERE h <> root
	RETURN item.key AS item, 'ManagedPolicy' AS type, h.key AS holder, 'direct' AS how, '' AS evidence

	UNION ALL

	MATCH (root:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:2}]->(item)
	WITH DISTINCT root, item
	MATCH (h)-[:HI_RELATED {tenant:$tenant, ruleId:2}]->(item) WHERE h <> root
	RETURN item.key AS item, 'Group' AS type, h.key AS holder, 'member' AS how, '' AS evidence

	UNION ALL

	CALL {
		MATCH (:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:10}]->()-[:HI_RELATED {tenant:$tenant, ruleId:11}]->(item)
		RETURN item
		UNION
		MATCH (:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:1}]->()-[:HI_RELATED {tenant:$tenant, ruleId:8}]->(item)
		RETURN item
	}
	MATCH (h)-[:HI_RELATED {tenant:$tenant, ruleId:10}]->()-[a:HI_RELATED {tenant:$tenant, ruleId:11}]->(item) WHERE h.key <> $key
	RETURN item.key AS item, 'IAMRole' AS type, h.key AS holder, 'used' AS how, a.evidence AS evidence

	UNION ALL

	CALL {
		MATCH (:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:10}]->()-[:HI_RELATED {tenant:$tenant, ruleId:11}]->(item)
		RETURN item
		UNION
		MATCH (:HiEntity {key:$key})-[:HI_RELATED {tenant:$tenant, ruleId:1}]->()-[:HI_RELATED {tenant:$tenant, ruleId:8}]->(item)
		RETURN item
	}
	MATCH (h)-[:HI_RELATED {tenant:$tenant, ruleId:1}]->()-[:HI_RELATED {tenant:$tenant, ruleId:8}]->(item) WHERE h.key <> $key
	RETURN item.key AS item, 'IAMRole' AS type, h.key AS holder, 'trusted' AS how, '' AS evidence
`

// Connections returns the other people connected to the managed policies,
// groups and roles of the person whose node key is rootKey. A role counts for
// either side whether it was used or only trusted.
func (c *GraphClient) Connections(ctx context.Context, tenant, rootKey string) ([]Connection, error) {
	s := c.db.Session(ctx, neo4j.AccessModeRead)
	defer s.Close(ctx)

	res, err := s.Run(ctx, sharedCypher, map[string]any{"key": rootKey, "tenant": tenant})
	if err != nil {
		return nil, err
	}
	records, err := res.Collect(ctx)
	if err != nil {
		return nil, err
	}

	out := make([]Connection, 0, len(records))
	for _, rec := range records {
		text := func(name string) string {
			v, _ := rec.Get(name)
			s, _ := v.(string)
			return s
		}
		out = append(out, Connection{
			ItemKey: text("item"), EntityType: text("type"), HolderKey: text("holder"),
			How: text("how"), Evidence: text("evidence"),
		})
	}
	return out, nil
}

// BuildShared groups connections by item, naming each holder from people (the
// tenant's current people). A holder who is not in people is left out, and so
// is an item with no holder left.
func BuildShared(rootKey string, connections []Connection, people []HumanSummary) []SharedItem {
	byKey := make(map[string]HumanSummary, len(people))
	for _, p := range people {
		byKey["human:"+p.ID] = p
	}

	types := map[string]string{}
	holders := map[string]map[string]*Holder{} // item -> person+how
	for _, c := range connections {
		person, ok := byKey[c.HolderKey]
		if !ok || c.HolderKey == rootKey {
			continue
		}
		if holders[c.ItemKey] == nil {
			holders[c.ItemKey] = map[string]*Holder{}
			types[c.ItemKey] = c.EntityType
		}
		id := c.HolderKey + "|" + c.How
		h := holders[c.ItemKey][id]
		if h == nil {
			h = &Holder{ID: person.ID, UserName: person.UserName, Email: person.Email, AccountID: person.AccountID, How: c.How}
			holders[c.ItemKey][id] = h
		}
		if c.How == HowUsed {
			h.LastUsed = later(h.LastUsed, startedAt(c.Evidence))
		}
	}

	out := make([]SharedItem, 0, len(holders))
	for key, found := range holders {
		item := SharedItem{Key: key, EntityType: types[key], Holders: make([]Holder, 0, len(found))}
		for _, h := range found {
			item.Holders = append(item.Holders, *h)
		}
		sort.Slice(item.Holders, func(i, j int) bool {
			a, b := item.Holders[i], item.Holders[j]
			return strings.Join([]string{a.UserName, a.AccountID, a.ID, a.How}, "\x00") <
				strings.Join([]string{b.UserName, b.AccountID, b.ID, b.How}, "\x00")
		})
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out
}

// startedAt is the session start recorded in an ASSUMES edge's evidence.
func startedAt(evidence string) *string {
	var e struct {
		StartedAt string `json:"started_at"`
	}
	if json.Unmarshal([]byte(evidence), &e) != nil || e.StartedAt == "" {
		return nil
	}
	return &e.StartedAt
}

func later(a, b *string) *string {
	if a == nil {
		return b
	}
	if b == nil {
		return a
	}
	ta, errA := time.Parse(time.RFC3339Nano, *a)
	tb, errB := time.Parse(time.RFC3339Nano, *b)
	if errA == nil && errB == nil && tb.After(ta) {
		return b
	}
	return a
}
