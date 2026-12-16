# One Neo4j database, two graphs

The access graph (correlation) and the human identity graph share one Neo4j
database. They are separate because the code keeps them separate. Neo4j does not
enforce it: memory, password, backups and outages are shared.

## Who owns what

| Graph          | Labels                       | Relationship types                   | Constraints                       |
| -------------- | ---------------------------- | ------------------------------------ | --------------------------------- |
| Access graph   | `NhiNode`, `NhiGraphVersion` | `CAN_ASSUME`, `CAN_ACCESS`, and more | `nhi_node_key`, `nhi_version_key` |
| Human identity | `HiEntity`                   | `HI_RELATED`                         | `hi_entity_key`                   |

## Rules for code

1. Every query that matches, writes or deletes names its graph's label or
   relationship type. Never `MATCH (n)` on its own.
2. Never create a relationship between the two graphs. A cleanup that removes a
   node removes all its relationships.
3. Connect through `internal/platform/neo4jdb`. Do not create another driver.
4. Settings are `NHI_NEO4J_URI`, `_USER`, `_PASSWORD` and `_DATABASE`.
5. A Neo4j outage must not stop the backend starting.

## Rules for operations

- One Neo4j per environment. Tenants are identified by schema name, so two
  environments on one Neo4j can delete each other's data.
- Backends sharing a Neo4j must share one tenant registry.
- Tests that write to Neo4j get a throwaway server, never a shared one.
- Restoring a backup rolls back both graphs. Both can instead be rebuilt from
  PostgreSQL: the access graph by itself, the human identity graph by running its
  sync for each tenant.

## Upgrading from the earlier names

The access graph used `Node` and `GraphVersion`; the human identity graph used
`GraphEntity` and `RELATED`. Old data is ignored, not migrated.

1. Apply the migrations (`021_correlation_one_running_build.sql`).
2. Stop all old instances, then start the new ones.
3. Rebuild each tenant's access graph (`POST /api/v1/correlation/refresh`, or wait
   for the keeper). Until then expand answers from PostgreSQL and impact is
   unavailable.
4. Run the human identity sync for each tenant.
5. Check both graphs, then delete the old data. This cannot be undone. Run each
   statement on its own (an auto-commit session) in a database that held only
   these two graphs. `cypher-shell` runs them as written; in Neo4j Browser put
   `:auto ` in front of each:

```cypher
MATCH (n:Node) WHERE n.tenant IS NOT NULL CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 5000 ROWS;
MATCH (n:GraphVersion) CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 5000 ROWS;
MATCH (n:GraphEntity) CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 5000 ROWS;
```

The old indexes and constraint can go too:

```cypher
DROP INDEX fact_node_tenant_arn IF EXISTS;
DROP INDEX fact_version_tenant IF EXISTS;
DROP CONSTRAINT graph_entity_key IF EXISTS;
```
