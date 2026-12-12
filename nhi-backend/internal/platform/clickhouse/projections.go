package clickhouse

import (
	"context"
	"strings"
	"sync"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

// projectedTTL is how long one answer of ReadProjected is reused per table.
const projectedTTL = 5 * time.Minute

var projected = struct {
	sync.Mutex
	m map[string]projectedEntry
}{m: map[string]projectedEntry{}}

type projectedEntry struct {
	at   time.Time
	defs string // the table's CREATE statement, "" when unknown
}

// ReadProjected returns table when its CREATE statement declares every one of
// the named projections (migrations/clickhouse/001_read_projections.sql),
// else "". table is `db`.`name` or db.name. Queries rewritten for a
// projection are only cheaper with it: without it a tenant keeps the old
// query. A failed check counts as "not there" and is retried after
// projectedTTL.
func ReadProjected(ctx context.Context, conn driver.Conn, table string, names ...string) string {
	defs := tableDefs(ctx, conn, table)
	for _, n := range names {
		if !strings.Contains(defs, "PROJECTION "+n+" ") {
			return ""
		}
	}
	return table
}

func tableDefs(ctx context.Context, conn driver.Conn, table string) string {
	now := time.Now()
	projected.Lock()
	e, ok := projected.m[table]
	projected.Unlock()
	if ok && now.Sub(e.at) < projectedTTL {
		return e.defs
	}
	db, name, found := strings.Cut(strings.ReplaceAll(table, "`", ""), ".")
	var defs string
	if found && conn != nil {
		qctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if err := conn.QueryRow(qctx, `SELECT create_table_query FROM system.tables WHERE database = {db:String} AND name = {name:String}`,
			ch.Named("db", db), ch.Named("name", name)).Scan(&defs); err != nil {
			defs = ""
		}
	}
	projected.Lock()
	projected.m[table] = projectedEntry{at: now, defs: defs}
	projected.Unlock()
	return defs
}
