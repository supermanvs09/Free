# Human Identity Graph API

A separate correlation engine from the main `/correlation/*` API (blast
radius, access graph, paths — Postgres + ClickHouse). This one is a fixed
registry of 36 rules, ported from the standalone
`aws-human-identity-correlation-engine-full` project, that derives
human-identity-to-AWS-access relationships from this tenant's own data
(`human_identities`, `credentials`, `trust_edges`, `ispm_nhi_findings`, ...)
and writes them as a property graph into **Neo4j**. It answers "which AWS
roles, policies, credentials and resources can this person reach, and
through what evidence?"

Code: `internal/modules/humanidentitygraph` (handler/service, plus the
`engine` sub-package: the 36-rule registry, the Postgres reader, and the
Neo4j writer/reader). Routes: `internal/routes/humanidentitygraph_routes.go`.

## Turning it on

Off by default. Set in `.env` (see `.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `NHI_HIGRAPH_ENABLED` | `false` | `false` = none of the routes below exist (404), nothing else here is read. |
| `NHI_HIGRAPH_DRY_RUN` | `true` | `true` = rules run and are reported, but Neo4j is never written (and need not even be reachable). Set to `false` once Neo4j is up. |
| `NHI_NEO4J_URI` | — | e.g. `bolt://127.0.0.1:7687`. Required when `DRY_RUN=false`. |
| `NHI_NEO4J_USER` | `neo4j` | |
| `NHI_NEO4J_PASSWORD` | — | |
| `NHI_NEO4J_DATABASE` | `neo4j` | |

The Neo4j database is shared with the other graphs; this one owns the
`HiEntity` label and the `HI_RELATED` relationship type
(`docs/neo4j-shared.md`). The `hi_entity_key` uniqueness constraint on
`HiEntity.key` is created before the first write. Sync saves edges in batches of
1,000 inside one transaction. The backend starts even when Neo4j is down.

**Upgrading from an earlier graph:** data labelled `GraphEntity` is ignored. Run
sync again for each tenant (`docs/neo4j-shared.md` covers removing the old data).

A local Neo4j is provided by `docker-compose.yml`'s `neo4j` service:

```bash
docker compose up -d neo4j
```

The tenant schema needs two extra tables the rule registry reads
(`human_identity_sessions`, `aws_org_hierarchy`); apply
`migrations/tenant/019_human_identity_graph_support.sql` if not already
applied (`scripts/migrate.sh`, or `docker compose --profile tools run --rm migrate`
applies every tenant migration, idempotently).

## Auth

Same as every other API here: `Authorization: Bearer <token>` from
`POST /api/v1/login`, scoped to the caller's tenant (`AccountFilterMiddleware`
→ `Authorize`). There is no separate human-identity-graph permission — it
follows the same read/write default as any other route.

## Endpoints

Mounted at `/human-identity-graph`, below both `/api/v1` and `/api`.

| Method | Path | What it does |
|---|---|---|
| GET | `/human-identity-graph/humans` | Lists the tenant's `human_identities` rows that are not deleted (id, arn, user_name, email, account_id). Optional `?account_id=<id>[,<id>...]` limits it to those AWS accounts; `meta` at the end names the accounts. |
| GET | `/human-identity-graph/graph?human=<id>` | The graph around one human: every node/edge reachable within 4 hops, read from Neo4j. |
| POST | `/human-identity-graph/sync` | Re-runs all 36 rules against the tenant's current data and (unless dry-run) makes the tenant's stored edges match the result, removing ones no longer found. Run this before the first `/graph` call, and again whenever the tenant's data changes. Optional `?account_id=<id>[,<id>...]` syncs only those AWS accounts; `meta` at the end names them. |

Every response is wrapped as `{"data": ...}`; errors as
`{"error": {"code": "...", "message": "...", "field": "..."}}` (same shape
other APIs here use).

### `GET /human-identity-graph/humans`

```bash
curl -s https://<host>/api/v1/human-identity-graph/humans \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": [
    { "id": "360fde28-9772-4feb-bbdc-c045fb2e98b0", "arn": "arn:aws:iam::123456789012:user/jane", "user_name": "jane", "email": "jane@example.com", "account_id": "123456789012" }
  ],
  "meta": { "accounts": ["123456789012"], "total": 1 }
}
```

Without a filter this lists **every** non-deleted row of `human_identities`, not
only the ones with AWS access evidence — a human with no mapped IAM identity,
group, credential or session will legitimately return an empty graph from
`/graph` below.

**Optional filter:** `?account_id=<id>[,<id>...]` returns only the humans of
those AWS accounts.

```bash
curl -s "https://<host>/api/v1/human-identity-graph/humans?account_id=123456789012,210987654321" \
  -H "Authorization: Bearer $TOKEN"
```

- Each ID must be 12 digits. Repeats are ignored, at most 50 are accepted, and
  the parameter may be given once (separate accounts with commas). Anything else
  is `400 invalid_parameter` with `field: "account_id"`.
- An account with no humans adds nothing; if none match, `data` is `[]`.
- `meta` is the last key of the response: `account_ids` are the accounts you
  asked for (left out when you sent no filter), `accounts` are the distinct
  accounts actually present in `data`, and `total` is the number of rows.
- `/graph` is not narrowed by this filter.

### `POST /human-identity-graph/sync`

```bash
curl -s -X POST https://<host>/api/v1/human-identity-graph/sync \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": {
    "run_id": "hi-graph-<schema>-<unix-nano>",
    "schema": "<tenant schema>",
    "dry_run": false,
    "total_rules": 36,
    "candidate_edges": 19825,
    "sync_edges": 19825,
    "graph_counts": { "nodes": 9918, "relationships": 19825 },
    "rules": [
      { "rule_id": 1, "rule_name": "HAS_IDENTITY", "registry_status": "READY", "source_rows": 420, "generated_edges": 420, "invalid_rows": 0, "status": "DATA_AVAILABLE" }
    ],
    "meta": {
      "accounts": ["111111111111", "222222222222"],
      "edges_by_account": { "111111111111": 12100, "222222222222": 7200, "unassigned": 525 }
    }
  }
}
```

**Optional filter:** `POST /sync?account_id=<id>[,<id>...]` syncs only those AWS accounts.

```bash
curl -s -X POST "https://<host>/api/v1/human-identity-graph/sync?account_id=111111111111,222222222222" \
  -H "Authorization: Bearer $TOKEN"
```

- The rules still read the whole tenant, so links between accounts stay correct. The filter decides which edges are **written and cleaned up**: other accounts' edges in Neo4j are not touched.
- An edge belongs to the account of its source (a person's account comes from `human_identities`, a role's from the account in its ARN), or of its target when the source has none. A scoped sync writes the edges of the accounts asked for, plus account-less edges reachable from them (a person's managed-policy actions, for example). Items with no account, such as groups, services and AWS-managed policies, are `unassigned` in `meta`.
- A cross-account role a person assumes is reached through the person's edge. That role's own policies belong to the other account and are not written unless you include it.
- Each edge written now stores its `accountId`. Edges written before this change have none, so a scoped sync leaves them alone and only a plain sync (no filter) removes them when stale.
- Same input rules as `GET /humans`: 12-digit IDs separated by commas, repeats ignored, at most 50, given once; otherwise `400 invalid_parameter` with `field: "account_id"`. Works with `NHI_HIGRAPH_DRY_RUN=true` too (nothing is written; `meta` is still reported).
- `meta` is the last key. `account_ids` repeats the accounts you asked for (left out without a filter), `accounts` lists the accounts among the edges synced, and `edges_by_account` counts them.
- `sync_edges` is the number of edges actually written. `candidate_edges` and `rules` still describe the whole tenant, because every rule runs whatever the accounts.

- `graph_counts` is only present when `NHI_HIGRAPH_DRY_RUN=false` (the tenant's nodes and relationships after the write).
- The tenant's relationships that this run did not find again are removed. Relationships of a rule that ended in `ERROR` or had invalid rows are kept.
- `rules` lists the outcome of all 36 registry rules, including the ones with status `SOURCE_GAP` (registered but not wired to a source yet — see `rules.go`'s notes for which and why) and any that errored (`status: "ERROR"`, with an `error` field).
- Can be slow (seconds, depending on tenant size): the rule set touches most of the identity/credential/trust tables. There is no background queue for it, unlike `/correlation/runs` — it runs synchronously and the HTTP call blocks until done.

Only one sync runs at a time, for all tenants: a second one gets `409`
(`conflict`) and can be retried. `503` (`unavailable`) means Neo4j did not
answer, here and on `/graph`.

### `GET /human-identity-graph/graph?human=<id>`

```bash
curl -s "https://<host>/api/v1/human-identity-graph/graph?human=360fde28-9772-4feb-bbdc-c045fb2e98b0" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": {
    "nodes": [
      { "key": "human:360fde28-9772-4feb-bbdc-c045fb2e98b0", "entityType": "Human" },
      { "key": "role:arn:aws:iam::123456789012:role/Deploy", "entityType": "IAMRole" }
    ],
    "edges": [
      { "sourceKey": "human:360fde28-9772-4feb-bbdc-c045fb2e98b0", "sourceType": "Human", "targetKey": "role:arn:aws:iam::123456789012:role/Deploy", "targetType": "IAMRole", "relationshipType": "ASSUMES", "ruleName": "ASSUMES (via session, collapsed)", "evidence": "{...}" }
    ]
  }
}
```

- `human` must be a `human_identities.id` (the UUID from the `/humans` list), not an ARN or email. An id that is not one of the tenant's current people returns an empty graph.
- Reads from Neo4j only — it never touches Postgres or re-runs any rule. If `NHI_HIGRAPH_DRY_RUN=true` (or the feature just hasn't been synced yet), this returns `503` with `the human identity graph is not connected to Neo4j (NHI_HIGRAPH_DRY_RUN=true)`.
- Only the caller's tenant's relationships are followed, and the graph never steps onto another person.
- One IAM role or user has one node key whichever rule found it: `role:<arn>` or `identity:<arn>`.
- An empty `{"nodes":[],"edges":[]}` for a real human means that person has no AWS-access evidence in any of the 36 rules' source tables (not an error).
- Session nodes are collapsed into a direct `Human -ASSUMES-> IAMRole` edge (see `graph.go`'s `collapseSessions`), and account-wide resource inventory (`AWSAccount -CONTAINS-> Resource`, rule 17) is dropped, so the result reflects real per-identity reachability, not noise.

### `shared`: who else is connected

`/graph` also returns the other people connected to this person's managed
policies, groups and roles. They are never added to `nodes` or `edges`.

```json
"shared": [
  { "key": "policy:arn:aws:iam::aws:policy/AdministratorAccess", "entityType": "ManagedPolicy",
    "holders": [ { "id": "...", "user_name": "ravi", "email": "", "account_id": "123456789012", "how": "direct", "last_used": null } ] }
]
```

| `how` | The other person |
|---|---|
| `direct` | has the policy attached to their own user |
| `member` | is in the group |
| `used` | had a session that assumed the role (`last_used` = latest start) |
| `trusted` | is named, by their IAM user, in the role's trust policy |

- A role is listed whether the viewed person used it or is only trusted by it, and so are the others.
- `shared` is `[]` when nobody else is connected to anything of theirs.
- Someone who both used a role and is trusted by it appears once for each.
- `trusted` is what the trust policy says; conditions or the user's own policies may still stop it.
- Not covered: inline policies, credentials, accounts, access through role chaining.
- The data is as recent as the last AWS scan followed by a sync.

## Reference

- The 36 rules themselves, with their source tables and READY/SOURCE_GAP status: `internal/modules/humanidentitygraph/engine/rules.go`.
- Each edge's `evidence` field is the rule's own evidence JSON — what row produced it and why.
- This feature does not use the `scope.DataScope` account/region filter other modules use: results are tenant-wide (every account registered to the tenant).
