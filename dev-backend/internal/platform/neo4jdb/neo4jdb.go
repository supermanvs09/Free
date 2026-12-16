// Package neo4jdb is the backend's single connection to Neo4j. Every graph
// feature shares one driver and one database, and stays apart from the others by
// its own labels and relationship types (docs/neo4j-shared.md).
package neo4jdb

import (
	"context"
	"fmt"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	neo4jconfig "github.com/neo4j/neo4j-go-driver/v5/neo4j/config"

	"nhi-backend-api/internal/platform/config"
)

// Client is the shared driver and the database every session opens.
type Client struct {
	driver   neo4j.DriverWithContext
	database string
}

// New returns nil (and no error) when no URI is configured. The driver is lazy:
// it does not connect here, so a Neo4j outage never stops the backend starting.
func New(cfg config.Neo4jConfig) (*Client, error) {
	if cfg.URI == "" {
		return nil, nil
	}
	// The driver retries a failed transaction for 30 seconds by default. With Neo4j
	// down that made every graph request wait half a minute before it could be
	// answered another way, so connecting and retrying are capped to a few seconds.
	driver, err := neo4j.NewDriverWithContext(
		cfg.URI,
		neo4j.BasicAuth(cfg.User, cfg.Password, ""),
		func(c *neo4jconfig.Config) {
			c.MaxTransactionRetryTime = 3 * time.Second
			c.ConnectionAcquisitionTimeout = 3 * time.Second
			c.SocketConnectTimeout = 2 * time.Second
		},
	)
	if err != nil {
		return nil, fmt.Errorf("neo4j driver: %w", err)
	}
	return &Client{driver: driver, database: cfg.Database}, nil
}

// Session opens a session on the configured database. The caller closes it.
func (c *Client) Session(ctx context.Context, mode neo4j.AccessMode) neo4j.SessionWithContext {
	return c.driver.NewSession(ctx, neo4j.SessionConfig{DatabaseName: c.database, AccessMode: mode})
}

// Ping verifies that Neo4j answers.
func (c *Client) Ping(ctx context.Context) error {
	if c == nil {
		return fmt.Errorf("neo4j not configured")
	}
	return c.driver.VerifyConnectivity(ctx)
}

// Close closes the driver. Safe on a nil client.
func (c *Client) Close(ctx context.Context) error {
	if c == nil {
		return nil
	}
	return c.driver.Close(ctx)
}
