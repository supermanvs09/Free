package database

import (
	"database/sql"
	"log/slog"
	"time"
)

// watchPool logs, at most once per interval, when requests had to wait for a
// free connection: the pool's 30 connections were all in use. Timeouts on
// trivial reads (load user settings) are this, not a slow query; the line
// says how many waited and for how long. ponytail: runs for the process
// lifetime, like the pool.
func watchPool(db *sql.DB, every time.Duration) {
	go func() {
		t := time.NewTicker(every)
		defer t.Stop()
		last := db.Stats()
		for range t.C {
			st := db.Stats()
			if waited := st.WaitCount - last.WaitCount; waited > 0 {
				slog.Default().Warn("postgres pool saturated: requests waited for a connection",
					"waited", waited, "wait_ms", (st.WaitDuration - last.WaitDuration).Milliseconds(),
					"in_use", st.InUse, "idle", st.Idle, "max_open", st.MaxOpenConnections)
			}
			last = st
		}
	}()
}
