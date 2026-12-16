package config

import "strings"

// Neo4jConfig is the one Neo4j database shared by every graph feature.
//
// It is read only from the environment (and .env):
//
//	NHI_NEO4J_URI       default empty; empty = no Neo4j
//	                    bolt://127.0.0.1:7687 — use 127.0.0.1, not localhost
//	NHI_NEO4J_USER      default neo4j
//	NHI_NEO4J_PASSWORD  default empty
//	NHI_NEO4J_DATABASE  default neo4j (Community edition has only this one)
type Neo4jConfig struct {
	URI      string
	User     string
	Password string
	Database string
}

// Neo4j reads the Neo4j connection settings from the environment.
func Neo4j() Neo4jConfig {
	e := &remEnv{}
	return Neo4jConfig{
		URI:      strings.TrimSpace(e.str("NHI_NEO4J_URI", "")),
		User:     e.str("NHI_NEO4J_USER", "neo4j"),
		Password: e.str("NHI_NEO4J_PASSWORD", ""),
		Database: e.str("NHI_NEO4J_DATABASE", "neo4j"),
	}
}
