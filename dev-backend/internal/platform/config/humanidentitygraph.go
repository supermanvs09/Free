package config

import (
	"fmt"
	"strings"
)

// HumanIdentityGraphConfig holds the settings of the human-identity
// correlation graph engine (the 36-rule registry that writes a human
// identity -> AWS access graph into Neo4j). It is a separate feature from
// the main correlation engine (blast radius, access graph, paths), kept on
// its own feature flag and its own infrastructure.
//
// It is read only from the environment (and .env):
//
//	NHI_HIGRAPH_ENABLED          default false; false = no /human-identity-graph routes, nothing else read
//	NHI_HIGRAPH_DRY_RUN          default true; true = rules run and are reported, but Neo4j is never written
//
// Neo4j itself is configured in Neo4jConfig (neo4j.go); NHI_NEO4J_URI is
// required when NHI_HIGRAPH_DRY_RUN=false.
type HumanIdentityGraphConfig struct {
	Enabled bool
	DryRun  bool
}

// HumanIdentityGraph reads the human-identity graph settings from the
// environment. With NHI_HIGRAPH_ENABLED=false (the default) nothing else is
// read or checked, so a wrong key here can never stop the rest of the
// backend from starting.
func HumanIdentityGraph() (HumanIdentityGraphConfig, error) {
	e := &remEnv{}
	if !e.bool("NHI_HIGRAPH_ENABLED", false) {
		if len(e.errs) > 0 {
			return HumanIdentityGraphConfig{}, fmt.Errorf("config: %s", strings.Join(e.errs, "; "))
		}
		return HumanIdentityGraphConfig{}, nil
	}

	c := HumanIdentityGraphConfig{
		Enabled: true,
		DryRun:  e.bool("NHI_HIGRAPH_DRY_RUN", true),
	}

	if !c.DryRun && Neo4j().URI == "" {
		e.errs = append(e.errs, "NHI_NEO4J_URI is required when NHI_HIGRAPH_DRY_RUN=false")
	}
	if len(e.errs) > 0 {
		return HumanIdentityGraphConfig{}, fmt.Errorf("config: %s", strings.Join(e.errs, "; "))
	}
	return c, nil
}
