// Package engine is the human-identity correlation engine: a fixed registry of
// 36 SQL-driven rules (ported from the standalone
// aws-human-identity-correlation-engine-full project's internal/correlator,
// internal/engine, internal/graph and internal/source packages) that derive
// human-identity-to-AWS-access relationships from this backend's own tenant
// schema and write them as a generic property graph into Neo4j.
package engine

import "strings"

type Rule struct {
	ID                                  int
	Name, Relationship, Source, Target string
	SQL                                 string
	Status                               string
	Notes                                string
}

// Registry returns the 36 correlation rules, with every rule's SQL targeted at
// the given tenant schema. Mappings intentionally only query tables/columns
// verified against this backend's real tenant schema (see
// docs/CORRELATION_MAPPING.md in the source project for the original audit);
// human_identity_sessions and aws_org_hierarchy are added by
// migrations/tenant/019_human_identity_graph_support.sql.
//
// SQL returns normalized rows:
//
//	src_type, src_key, tgt_type, tgt_key, source_record_id, evidence_json
func Registry(schema string) []Rule {
	q := func(s string) string {
		return strings.ReplaceAll(s, "%s", schema)
	}

	return []Rule{
		// 01 - HAS_IDENTITY
		{
			1,
			"HAS_IDENTITY",
			"HAS_IDENTITY",
			"Human",
			"AWSIdentity",
			q(`
				SELECT
					'Human' AS src_type,
					'human:' || h.id::text AS src_key,
					'AWSIdentity' AS tgt_type,
					'identity:' || h.arn AS tgt_key,
					h.id::text AS source_record_id,
					jsonb_build_object(
						'human_source', h.source,
						'human_source_id', h.source_id,
						'identity_arn', h.arn,
						'username', h.user_name,
						'account_id', h.account_id,
						'status', h.status,
						'match_method', 'human_identity_source'
					)::text AS evidence_json
				FROM %s.human_identities h
				WHERE h.arn IS NOT NULL
				  AND h.status = 'active'
				  AND h.deleted_at IS NULL
			`),
			"READY",
			"Human IAM identity directly sourced from human_identities; no NHI identities join.",
		},

		// 02 - MEMBER_OF
		{
			2,
			"MEMBER_OF",
			"MEMBER_OF",
			"Human",
			"Group",
			q(`
				SELECT
					'Human',
					'human:' || hg.human_id::text,
					'Group',
					'group:' || coalesce(hg.source, '') || ':' || hg.group_id,
					hg.id::text,
					jsonb_build_object(
						'group_name', hg.group_name,
						'source', hg.source
					)::text
				FROM %s.human_identity_groups hg
				WHERE hg.human_id IS NOT NULL
				  AND hg.group_id IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = hg.human_id AND d.deleted_at IS NOT NULL)
			`),
			"READY",
			"Group membership evidence.",
		},

		// 03 - ATTACHED_TO_HUMAN
		{
			3,
			"ATTACHED_TO_HUMAN",
			"ATTACHED_TO",
			"Human",
			"Policy",
			q(`
				-- Managed/customer policies directly attached to a human (IAM user)
				SELECT
					'Human',
					'human:' || a.human_id::text,
					'ManagedPolicy',
					'policy:' || a.policy_arn,
					a.id::text,
					jsonb_build_object(
						'mapping_rule', 'ATTACHED_TO_HUMAN',
						'source_table', 'human_identity_access',
						'policy_type', 'managed',
						'policy_arn', a.policy_arn,
						'policy_name', a.policy_name,
						'policy_document', a.policy_document,
						'account_id', a.account_id,
						'granted_via', a.granted_via
					)::text
				FROM %s.human_identity_access a
				WHERE a.human_id IS NOT NULL
				  AND a.access_type = 'iam_policy'
				  AND a.policy_arn IS NOT NULL
				  AND coalesce(a.granted_via, 'direct') = 'direct'
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = a.human_id AND d.deleted_at IS NOT NULL)

				UNION ALL

				-- Inline policies directly attached to a human (IAM user)
				SELECT
					'Human',
					'human:' || a.human_id::text,
					'InlinePolicy',
					'inline-policy:human:' || a.human_id::text || ':' || a.policy_name,
					a.id::text,
					jsonb_build_object(
						'mapping_rule', 'ATTACHED_TO_HUMAN',
						'source_table', 'human_identity_access',
						'policy_type', 'inline',
						'policy_name', a.policy_name,
						'policy_document', a.policy_document,
						'account_id', a.account_id,
						'granted_via', a.granted_via
					)::text
				FROM %s.human_identity_access a
				WHERE a.human_id IS NOT NULL
				  AND a.access_type = 'iam_inline_policy'
				  AND a.policy_name IS NOT NULL
				  AND coalesce(a.granted_via, 'direct') = 'direct'
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = a.human_id AND d.deleted_at IS NOT NULL)
			`),
			"READY",
			"Direct human-to-policy grants sourced from human_identity_access (access_type iam_policy/iam_inline_policy). Managed-policy branch reuses rule 6's ManagedPolicy key format ('policy:'+arn) so policies attached via a role and directly to a human merge into one node.",
		},

		// 04 - ASSIGNED_PERMISSION_SET_GROUP
		{
			4,
			"ASSIGNED_PERMISSION_SET_GROUP",
			"ASSIGNED_PERMISSION_SET",
			"Group",
			"PermissionSet",
			"",
			"SOURCE_GAP",
			"Existing human_identity_access group evidence requires validated group source/key semantics before emitting a group edge.",
		},

		// 05 - PROVISIONS
		{
			5,
			"PROVISIONS",
			"PROVISIONS",
			"PermissionSet",
			"IAMRole",
			"",
			"SOURCE_GAP",
			"Needs validated provisioned-role evidence and exact assignment/account mapping.",
		},

		// 06 - ATTACHED_TO
		{
			6,
			"ATTACHED_TO",
			"ATTACHED_TO",
			"IAMRole",
			"Policy",
			q(`
				-- Managed policies attached to IAM roles
				SELECT
					'IAMRole' AS src_type,
					'role:' || c.arn AS src_key,
					'ManagedPolicy' AS tgt_type,
					'policy:' || p.policy_arn AS tgt_key,
					c.id::text AS source_record_id,
					jsonb_build_object(
						'policy_type', 'managed',
						'policy_arn', p.policy_arn,
						'policy_name', p.policy_name,
						'policy_document', p.policy_document,
						'role_arn', c.arn,
						'role_name', c.name,
						'source_table', 'credentials',
						'mapping_rule', 'ATTACHED_TO'
					)::text AS evidence_json
				FROM %s.credentials c
				CROSS JOIN LATERAL jsonb_array_elements(
					COALESCE(c.attached_policies::jsonb, '[]'::jsonb)
				) AS policy_item
				CROSS JOIN LATERAL (
					SELECT
						policy_item->>'arn' AS policy_arn,
						policy_item->>'name' AS policy_name,
						policy_item->>'document' AS policy_document
				) p
				WHERE c.credential_type = 'iam_role'
				  AND c.deleted_at IS NULL
				  AND c.arn IS NOT NULL
				  AND p.policy_arn IS NOT NULL

				UNION ALL

				-- Inline policies belonging directly to IAM roles
				SELECT
					'IAMRole' AS src_type,
					'role:' || c.arn AS src_key,
					'InlinePolicy' AS tgt_type,
					'inline-policy:' || c.arn || ':' || p.policy_name AS tgt_key,
					c.id::text AS source_record_id,
					jsonb_build_object(
						'policy_type', 'inline',
						'policy_name', p.policy_name,
						'policy_document', p.policy_document,
						'role_arn', c.arn,
						'role_name', c.name,
						'source_table', 'credentials',
						'mapping_rule', 'ATTACHED_TO'
					)::text AS evidence_json
				FROM %s.credentials c
				CROSS JOIN LATERAL jsonb_array_elements(
					COALESCE(c.inline_policies::jsonb, '[]'::jsonb)
				) AS policy_item
				CROSS JOIN LATERAL (
					SELECT
						policy_item->>'name' AS policy_name,
						policy_item->>'document' AS policy_document
				) p
				WHERE c.credential_type = 'iam_role'
				  AND c.deleted_at IS NULL
				  AND c.arn IS NOT NULL
				  AND p.policy_name IS NOT NULL
			`),
			"READY",
			"Maps IAM roles to managed and inline policies. Managed policies use policy ARN as identity; inline policies use role ARN + policy name. Policy documents are preserved in evidence for Rule 7.",
		},

		// 07 - ALLOWS
		{
			7,
			"ALLOWS",
			"ALLOWS",
			"Policy",
			"ActionResource",
			q(`
				WITH policies AS (
					SELECT
						'ManagedPolicy' AS policy_type,
						'policy:' || (policy_item->>'arn') AS policy_key,
						policy_item->>'arn' AS policy_arn,
						policy_item->>'name' AS policy_name,
						c.arn AS role_arn,
						c.name AS role_name,
						c.id::text AS source_record_id,
						CASE
							WHEN jsonb_typeof(policy_item->'document') = 'object'
								THEN policy_item->'document'
							WHEN jsonb_typeof(policy_item->'document') = 'string'
								THEN (policy_item->>'document')::jsonb
							ELSE '{}'::jsonb
						END AS policy_document
					FROM %s.credentials c
					CROSS JOIN LATERAL jsonb_array_elements(
						COALESCE(c.attached_policies::jsonb, '[]'::jsonb)
					) AS policy_item
					WHERE c.credential_type = 'iam_role'
					  AND c.deleted_at IS NULL
					  AND c.arn IS NOT NULL
					  AND policy_item->>'arn' IS NOT NULL

					UNION ALL

					SELECT
						'InlinePolicy' AS policy_type,
						'inline-policy:' || c.arn || ':' ||
							(policy_item->>'name') AS policy_key,
						NULL AS policy_arn,
						policy_item->>'name' AS policy_name,
						c.arn AS role_arn,
						c.name AS role_name,
						c.id::text AS source_record_id,
						CASE
							WHEN jsonb_typeof(policy_item->'document') = 'object'
								THEN policy_item->'document'
							WHEN jsonb_typeof(policy_item->'document') = 'string'
								THEN (policy_item->>'document')::jsonb
							ELSE '{}'::jsonb
						END AS policy_document
					FROM %s.credentials c
					CROSS JOIN LATERAL jsonb_array_elements(
						COALESCE(c.inline_policies::jsonb, '[]'::jsonb)
					) AS policy_item
					WHERE c.credential_type = 'iam_role'
					  AND c.deleted_at IS NULL
					  AND c.arn IS NOT NULL
					  AND policy_item->>'name' IS NOT NULL
				),
				normalized_statements AS (
					SELECT
						p.*,
						statement
					FROM policies p
					CROSS JOIN LATERAL (
						SELECT
							CASE
								WHEN jsonb_typeof(p.policy_document->'Statement') = 'array'
									THEN p.policy_document->'Statement'
								WHEN jsonb_typeof(p.policy_document->'Statement') = 'object'
									THEN jsonb_build_array(p.policy_document->'Statement')
								ELSE '[]'::jsonb
							END AS statement_array
					) normalized
					CROSS JOIN LATERAL jsonb_array_elements(
						normalized.statement_array
					) AS statement
				)
				SELECT
					'Policy' AS src_type,
					policy_key AS src_key,
					'ActionResource' AS tgt_type,
					'permission-statement:' ||
						policy_key || ':' ||
						md5(statement::text) AS tgt_key,
					source_record_id,
					jsonb_build_object(
						'mapping_rule', 'ALLOWS',
						'source_table', 'credentials',
						'policy_type', policy_type,
						'policy_key', policy_key,
						'policy_arn', policy_arn,
						'policy_name', policy_name,
						'role_arn', role_arn,
						'role_name', role_name,
						'effect', statement->>'Effect',
						'action', statement->'Action',
						'not_action', statement->'NotAction',
						'resource', statement->'Resource',
						'not_resource', statement->'NotResource',
						'condition', statement->'Condition',
						'statement_id', statement->>'Sid',
						'statement', statement,
						'permission_semantics', jsonb_build_object(
							'action_type',
								CASE
									WHEN statement ? 'Action' THEN 'Action'
									WHEN statement ? 'NotAction' THEN 'NotAction'
									ELSE 'Unknown'
								END,
							'resource_type',
								CASE
									WHEN statement ? 'Resource' THEN 'Resource'
									WHEN statement ? 'NotResource' THEN 'NotResource'
									ELSE 'Unknown'
								END,
							'has_condition', statement ? 'Condition',
							'is_statement_level', true,
							'note',
								'This node represents the complete IAM policy statement. Action, Resource, exclusions, and conditions are preserved without flattening their semantics.'
						)
					)::text AS evidence_json
				FROM normalized_statements
				WHERE statement->>'Effect' = 'Allow'
			`),
			"READY",
			"Maps managed and inline IAM policy Allow statements to statement-level ActionResource nodes. Handles Statement object/array, Action/NotAction, Resource/NotResource, and Condition. Explicit Deny statements are excluded from ALLOWS edges. Original statement semantics are preserved in evidence.",
		},

		// 08 - CAN_ASSUME
		{
			8,
			"CAN_ASSUME",
			"CAN_ASSUME",
			"Principal",
			"IAMRole",
			q(`
				SELECT
					CASE
						WHEN t.source_arn LIKE '%:role/%' THEN 'IAMRole'
						WHEN t.source_arn LIKE '%:user/%' THEN 'IAMUser'
						WHEN t.source_arn LIKE '%:root' THEN 'AWSAccount'
						ELSE 'Principal'
					END AS src_type,
					'principal:' || t.source_arn AS src_key,
					'IAMRole' AS tgt_type,
					'role:' || t.target_arn AS tgt_key,
					t.id::text AS source_record_id,
					jsonb_build_object(
						'edge_type', t.edge_type,
						'conditions', t.conditions,
						'active', t.is_active,
						'mapping_rule', 'CAN_ASSUME'
					)::text AS evidence_json
				FROM %s.trust_edges t
				WHERE t.edge_type IN ('assume_role', 'cross_account')
				  AND t.is_active = true
				  AND t.source_arn IS NOT NULL
				  AND t.target_arn IS NOT NULL
			`),
			"READY",
			"CAN_ASSUME uses active assume_role and cross_account evidence only. Service trust, federation and PassRole are excluded.",
		},

		// 09 - HAS_CREDENTIAL
		{
			9,
			"HAS_CREDENTIAL",
			"HAS_CREDENTIAL",
			"HumanOrIdentity",
			"Credential",
			q(`
				SELECT
					'Human',
					'human:' || hc.human_id::text,
					'Credential',
					'credential:' || hc.credential_ref,
					hc.id::text,
					jsonb_build_object(
						'credential_type', hc.credential_type,
						'status', hc.status,
						'mfa_type', hc.mfa_type
					)::text
				FROM %s.human_identity_credentials hc
				WHERE hc.human_id IS NOT NULL
				  AND hc.credential_ref IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = hc.human_id AND d.deleted_at IS NOT NULL)
			`),
			"READY",
			"Human credential reference.",
		},

		// 10 - INITIATES
		{
			10,
			"INITIATES",
			"INITIATES",
			"Human",
			"Session",
			q(`
				SELECT
					'Human' AS src_type,
					'human:' || s.human_id::text AS src_key,
					'Session' AS tgt_type,
					'session:' || s.id::text AS tgt_key,
					s.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'INITIATES',
						'source_table', 'human_identity_sessions',
						'session_id', s.session_id,
						'session_arn', s.session_arn,
						'session_name', s.session_name,
						'account_id', s.account_id,
						'identity_arn', s.identity_arn,
						'authentication_method', s.authentication_method,
						'mfa_used', s.mfa_used,
						'source_ip', s.source_ip::text,
						'started_at', s.started_at,
						'ended_at', s.ended_at
					)::text AS evidence_json
				FROM %s.human_identity_sessions s
				WHERE s.human_id IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = s.human_id AND d.deleted_at IS NOT NULL)
			`),
			"READY",
			"Human-initiated session evidence sourced from human_identity_sessions.human_id.",
		},

		// 11 - ASSUMES
		{
			11,
			"ASSUMES",
			"ASSUMES",
			"SessionOrPrincipal",
			"IAMRole",
			q(`
				SELECT
					'Session' AS src_type,
					'session:' || s.id::text AS src_key,
					'IAMRole' AS tgt_type,
					'role:' || s.assumed_role_arn AS tgt_key,
					s.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'ASSUMES',
						'source_table', 'human_identity_sessions',
						'session_id', s.session_id,
						'identity_arn', s.identity_arn,
						'assumed_role_arn', s.assumed_role_arn,
						'source_identity_arn', s.source_identity_arn,
						'authentication_method', s.authentication_method,
						'started_at', s.started_at
					)::text AS evidence_json
				FROM %s.human_identity_sessions s
				WHERE s.assumed_role_arn IS NOT NULL
				  AND trim(s.assumed_role_arn) <> ''
			`),
			"READY",
			"Session-to-role assumption evidence sourced from human_identity_sessions.assumed_role_arn.",
		},

		// 12 - ACCESSES
		{
			12,
			"ACCESSES",
			"ACCESSES",
			"HumanOrIdentity",
			"Resource",
			q(`
				SELECT
					'IAMRole' AS src_type,
					'role:' || sla.role_arn AS src_key,
					'AWSService' AS tgt_type,
					'service:' || sla.service_namespace AS tgt_key,
					sla.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'ACCESSES',
						'source_table', 'nhi_service_last_accessed',
						'role_arn', sla.role_arn,
						'service_namespace', sla.service_namespace,
						'service_name', sla.service_name,
						'last_authenticated', sla.last_authenticated,
						'last_authenticated_entity', sla.last_authenticated_entity,
						'last_authenticated_region', sla.last_authenticated_region,
						'total_authenticated_entities', sla.total_authenticated_entities,
						'evidence_type', 'observed'
					)::text AS evidence_json
				FROM %s.nhi_service_last_accessed sla
				WHERE sla.role_arn IS NOT NULL
				  AND sla.service_namespace IS NOT NULL
				  AND sla.last_authenticated IS NOT NULL
			`),
			"READY",
			"Observed-access evidence sourced from nhi_service_last_accessed (AWS IAM Access Advisor), restricted to rows where last_authenticated is populated so only services actually invoked are emitted; services granted but never used are excluded.",
		},

		// 13 - AUTHENTICATES_THROUGH
		{
			13,
			"AUTHENTICATES_THROUGH",
			"AUTHENTICATES_THROUGH",
			"Human",
			"IdP",
			"",
			"SOURCE_GAP",
			"Existing IdP attributes need provider node normalization and mapping validation.",
		},

		// 14 - PERFORMS
		{
			14,
			"PERFORMS",
			"PERFORMS",
			"IdentityOrSession",
			"Activity",
			"",
			"SOURCE_GAP",
			"Requires CloudTrail event normalization.",
		},

		// 15 - HAS_FINDING
		{
			15,
			"HAS_FINDING",
			"HAS_FINDING",
			"Identity",
			"SecurityFinding",
			q(`
				SELECT
					'Identity' AS src_type,
					'identity:' || f.credential_arn AS src_key,
					'SecurityFinding' AS tgt_type,
					'finding:' || f.finding_id::text AS tgt_key,
					f.finding_id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'HAS_FINDING',
						'source_table', 'ispm_nhi_findings',
						'identity_arn', f.credential_arn,
						'identity_type', f.identity_type,
						'identity_name', f.identity_name,
						'identity_class', f.identity_class,
						'rule_id', f.rule_id,
						'rule_name', f.rule_name,
						'rule_category', f.rule_category,
						'severity', f.severity,
						'status', f.status,
						'risk_score', f.risk_score,
						'first_seen', f.first_seen,
						'last_seen', f.last_seen
					)::text AS evidence_json
				FROM %s.ispm_nhi_findings f
				WHERE f.credential_arn IS NOT NULL
				  AND trim(f.credential_arn) <> ''
			`),
			"READY",
			"Identity-to-finding evidence sourced from ispm_nhi_findings.credential_arn, which carries the exact ARN of the identity the finding was raised against.",
		},

		// 16 - BELONGS_TO
		{
			16,
			"BELONGS_TO",
			"BELONGS_TO",
			"HumanOrIdentity",
			"Account",
			q(`
				SELECT
					'Human',
					'human:' || h.id::text,
					'AWSAccount',
					'account:' || h.account_id,
					h.id::text,
					jsonb_build_object(
						'source', h.source,
						'source_id', h.source_id
					)::text
				FROM %s.human_identities h
				WHERE h.account_id IS NOT NULL
				  AND h.deleted_at IS NULL
			`),
			"READY",
			"Human identity account association.",
		},
		// 17 - CONTAINS_RESOURCE
		{
			17,
			"CONTAINS_RESOURCE",
			"CONTAINS",
			"Account",
			"Resource",
			q(`
				SELECT
					'AWSAccount' AS src_type,
					'account:' || nr.account_id AS src_key,
					'Resource' AS tgt_type,
					'resource:' || nr.resource_arn AS tgt_key,
					nr.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'CONTAINS_RESOURCE',
						'source_table', 'nhi_resources',
						'account_id', nr.account_id,
						'resource_arn', nr.resource_arn,
						'resource_type', nr.resource_type,
						'service', nr.service,
						'region', nr.region,
						'resource_name', nr.name,
						'source', nr.source,
						'fetch_unit', nr.fetch_unit,
						'scan_id', nr.scan_id
					)::text AS evidence_json
				FROM %s.nhi_resources nr
				WHERE nr.account_id IS NOT NULL
				  AND nr.resource_arn IS NOT NULL
			`),
			"READY",
			"Account-to-resource ownership sourced from nhi_resources using its explicit account_id and resource_arn. Account ID is not extracted from the ARN because some resource ARN formats, including S3 buckets, do not contain an account ID.",
		},

		// 18 - CONTAINS_ORG_OU
		{
			18,
			"CONTAINS_ORG_OU",
			"CONTAINS",
			"Organization",
			"OU",
			"",
			"SOURCE_GAP",
			"Requires aws_org_hierarchy migration/population.",
		},

		// 19 - CAN_ACCESS
		{
			19,
			"CAN_ACCESS",
			"CAN_ACCESS",
			"Principal",
			"Resource",
			q(`
				SELECT
					CASE
						WHEN e.source_arn LIKE '%:role/%' THEN 'IAMRole'
						WHEN e.source_arn LIKE '%:user/%' THEN 'IAMUser'
						WHEN e.source_arn LIKE '%:root' THEN 'AWSAccount'
						ELSE 'Principal'
					END AS src_type,
					'principal:' || e.source_arn AS src_key,
					CASE
						WHEN e.target_arn LIKE 'arn:%' THEN 'Resource'
						ELSE 'AWSService'
					END AS tgt_type,
					CASE
						WHEN e.target_arn LIKE 'arn:%' THEN 'resource:' || e.target_arn
						ELSE 'service:' || e.target_arn
					END AS tgt_key,
					e.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'CAN_ACCESS',
						'source_table', 'correlation_access_edges',
						'source_arn', e.source_arn,
						'target_arn', e.target_arn,
						'actions', e.actions,
						'evidence_type', e.evidence_type,
						'observed_count', e.observed_count,
						'first_observed_at', e.first_observed_at,
						'last_observed_at', e.last_observed_at
					)::text AS evidence_json
				FROM %s.correlation_access_edges e
				WHERE e.edge_type = 'CAN_ACCESS'
				  AND e.source_arn IS NOT NULL
				  AND e.target_arn IS NOT NULL
			`),
			"READY",
			"Configured-access evidence sourced from correlation_access_edges where edge_type='CAN_ACCESS'. Target is typed Resource for concrete ARNs and AWSService for service-level wildcard targets (e.g. '*:network-firewall').",
		},

		// 20 - TRUSTS
		{
			20,
			"TRUSTS",
			"TRUSTS",
			"PrincipalOrRole",
			"IAMRole",
			q(`
				SELECT
					CASE
						WHEN t.source_arn LIKE '%:role/%' THEN 'IAMRole'
						WHEN t.source_arn LIKE '%:user/%' THEN 'IAMUser'
						WHEN t.source_arn LIKE '%:root' THEN 'AWSAccount'
						WHEN t.source_arn LIKE '%:saml-provider/%' THEN 'SAMLProvider'
						WHEN t.source_arn = 'cognito-identity.amazonaws.com'
							THEN 'OIDCProvider'
						WHEN t.source_arn LIKE '%.amazonaws.com'
							THEN 'AWSService'
						ELSE 'Principal'
					END AS src_type,
					'principal:' || t.source_arn AS src_key,
					'IAMRole' AS tgt_type,
					'role:' || t.target_arn AS tgt_key,
					t.id::text AS source_record_id,
					jsonb_build_object(
						'edge_type', t.edge_type,
						'conditions', t.conditions,
						'active', t.is_active,
						'mapping_rule', 'TRUSTS'
					)::text AS evidence_json
				FROM %s.trust_edges t
				WHERE t.edge_type IN (
					'assume_role',
					'cross_account',
					'service_trust',
					'federated_oidc',
					'federated_saml'
				)
				  AND t.is_active = true
				  AND t.source_arn IS NOT NULL
				  AND t.target_arn IS NOT NULL
			`),
			"READY",
			"Trust relationships mapped with typed source principals. PassRole excluded because it is a separate capability.",
		},

		// 21 - HAS_INLINE_POLICY
		{
			21,
			"HAS_INLINE_POLICY",
			"HAS_INLINE_POLICY",
			"Principal",
			"InlinePolicy",
			q(`
				SELECT
					'Principal' AS src_type,
					'principal:' || c.arn AS src_key,
					'InlinePolicy' AS tgt_type,
					'inline-policy:' || c.arn || ':' ||
						(policy_item->>'name') AS tgt_key,
					c.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'HAS_INLINE_POLICY',
						'source_table', 'credentials',
						'principal_arn', c.arn,
						'principal_name', c.name,
						'credential_type', c.credential_type,
						'policy_name', policy_item->>'name',
						'policy_document', policy_item->'document',
						'policy_source', 'inline_policies'
					)::text AS evidence_json
				FROM %s.credentials c
				CROSS JOIN LATERAL jsonb_array_elements(
					COALESCE(c.inline_policies::jsonb, '[]'::jsonb)
				) AS policy_item
				WHERE c.arn IS NOT NULL
				  AND c.deleted_at IS NULL
				  AND policy_item->>'name' IS NOT NULL
			`),
			"READY",
			"Inline policy associations sourced from credentials.inline_policies. Inline policy identity is principal ARN plus policy name.",
		},

		// 22 - HAS_MANAGED_POLICY
		{
			22,
			"HAS_MANAGED_POLICY",
			"HAS_MANAGED_POLICY",
			"Principal",
			"ManagedPolicy",
			q(`
				SELECT
					'Principal' AS src_type,
					'principal:' || c.arn AS src_key,
					'ManagedPolicy' AS tgt_type,
					'policy:' || (policy_item->>'arn') AS tgt_key,
					c.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'HAS_MANAGED_POLICY',
						'source_table', 'credentials',
						'principal_arn', c.arn,
						'principal_name', c.name,
						'credential_type', c.credential_type,
						'policy_arn', policy_item->>'arn',
						'policy_name', policy_item->>'name',
						'policy_document', policy_item->'document',
						'policy_source', 'attached_policies'
					)::text AS evidence_json
				FROM %s.credentials c
				CROSS JOIN LATERAL jsonb_array_elements(
					COALESCE(c.attached_policies::jsonb, '[]'::jsonb)
				) AS policy_item
				WHERE c.arn IS NOT NULL
				  AND c.deleted_at IS NULL
				  AND policy_item->>'arn' IS NOT NULL
			`),
			"READY",
			"Managed policy associations sourced from credentials.attached_policies. Managed policy identity is its ARN.",
		},

		// 23 - HAS_POLICY
		{
			23,
			"HAS_POLICY",
			"HAS_POLICY",
			"Entity",
			"Policy",
			q(`
				SELECT
					'Resource' AS src_type,
					'resource:' || rp.resource_arn AS src_key,
					'ResourcePolicy' AS tgt_type,
					'resource-policy:' || rp.resource_arn || ':' ||
						rp.policy_type || ':' ||
						COALESCE(rp.policy_name, '') AS tgt_key,
					rp.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'HAS_POLICY',
						'source_table', 'nhi_resource_policies',
						'resource_arn', rp.resource_arn,
						'policy_type', rp.policy_type,
						'policy_name', rp.policy_name,
						'policy_document', rp.document,
						'account_id', rp.account_id,
						'region', rp.region,
						'source', rp.source,
						'fetch_unit', rp.fetch_unit,
						'scan_id', rp.scan_id
					)::text AS evidence_json
				FROM %s.nhi_resource_policies rp
				WHERE rp.resource_arn IS NOT NULL
				  AND rp.document IS NOT NULL
			`),
			"READY",
			"Resource-to-resource-policy association sourced from nhi_resource_policies. Resource policies are represented separately from IAM managed/inline policies. KMS grants are not included in this rule.",
		},

		// 24 - ASSIGNED_TO_ACCOUNT
		{
			24,
			"ASSIGNED_TO_ACCOUNT",
			"ASSIGNED_TO_ACCOUNT",
			"PermissionSet",
			"Account",
			q(`
				SELECT
					'PermissionSet',
					'permission-set:' || a.permission_set_arn,
					'AWSAccount',
					'account:' || a.account_id,
					a.id::text,
					jsonb_build_object(
						'permission_set_name', a.permission_set_name,
						'role_arn', a.role_arn
					)::text
				FROM %s.human_identity_access a
				WHERE a.permission_set_arn IS NOT NULL
				  AND a.account_id IS NOT NULL
			`),
			"SOURCE_GAP",
			"Permission Set to account assignment source currently has no validated Permission Set ARN evidence.",
		},

		// 25 - CONTAINS_MEMBER
		{
			25,
			"CONTAINS_MEMBER",
			"CONTAINS_MEMBER",
			"Group",
			"Human",
			q(`
				SELECT
					'Group',
					'group:' || coalesce(hg.source, '') || ':' || hg.group_id,
					'Human',
					'human:' || hg.human_id::text,
					hg.id::text,
					jsonb_build_object(
						'group_name', hg.group_name
					)::text
				FROM %s.human_identity_groups hg
				WHERE hg.human_id IS NOT NULL
				  AND hg.group_id IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM %s.human_identities d
					                  WHERE d.id = hg.human_id AND d.deleted_at IS NOT NULL)
			`),
			"READY",
			"Reverse direction of verified membership source.",
		},
		// 26 - RESTRICTS
		{
			26,
			"RESTRICTS",
			"RESTRICTS",
			"OrganizationPolicy",
			"AccountOrPrincipal",
			"",
			"SOURCE_GAP",
			"Organization policy target and inheritance mapping requires populated nhi_org_policies and aws_org_hierarchy.",
		},

		// 27 - HAS_BOUNDARY
		{
			27,
			"HAS_BOUNDARY",
			"HAS_BOUNDARY",
			"Principal",
			"PermissionBoundary",
			q(`
				SELECT
					'Principal' AS src_type,
					'principal:' || c.arn AS src_key,
					'PermissionBoundary' AS tgt_type,
					'permission-boundary:' ||
						c.permission_boundary_arn AS tgt_key,
					c.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'HAS_BOUNDARY',
						'source_table', 'credentials',
						'principal_arn', c.arn,
						'principal_name', c.name,
						'credential_type', c.credential_type,
						'permission_boundary_arn',
							c.permission_boundary_arn
					)::text AS evidence_json
				FROM %s.credentials c
				WHERE c.arn IS NOT NULL
				  AND c.deleted_at IS NULL
				  AND c.permission_boundary_arn IS NOT NULL
				  AND trim(c.permission_boundary_arn) <> ''
			`),
			"READY",
			"Permission boundary associations sourced from credentials.permission_boundary_arn. Empty strings are excluded. Validated boundary evidence was found for four principals.",
		},

		// 28 - HAS_SCP
		{
			28,
			"HAS_SCP",
			"HAS_SCP",
			"OrganizationOrAccount",
			"SCP",
			"",
			"SOURCE_GAP",
			"SCP policy type/targets mapping pending source data validation.",
		},

		// 29 - HAS_RCP
		{
			29,
			"HAS_RCP",
			"HAS_RCP",
			"OrganizationOrAccount",
			"RCP",
			"",
			"SOURCE_GAP",
			"RCP policy type/targets mapping pending source data validation.",
		},

		// 30 - AUTHENTICATED_WITH
		{
			30,
			"AUTHENTICATED_WITH",
			"AUTHENTICATED_WITH",
			"Session",
			"Credential",
			q(`
				SELECT
					'Session' AS src_type,
					'session:' || s.id::text AS src_key,
					'Credential' AS tgt_type,
					'credential:' || s.credential_arn AS tgt_key,
					s.id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'AUTHENTICATED_WITH',
						'source_table', 'human_identity_sessions',
						'session_id', s.session_id,
						'identity_arn', s.identity_arn,
						'credential_arn', s.credential_arn,
						'authentication_method', s.authentication_method,
						'mfa_used', s.mfa_used,
						'started_at', s.started_at
					)::text AS evidence_json
				FROM %s.human_identity_sessions s
				WHERE s.credential_arn IS NOT NULL
				  AND trim(s.credential_arn) <> ''
			`),
			"READY",
			"Session-to-credential evidence sourced from human_identity_sessions.credential_arn.",
		},

		// 31 - BELONGS_TO_SESSION
		{
			31,
			"BELONGS_TO_SESSION",
			"BELONGS_TO_SESSION",
			"Activity",
			"Session",
			"",
			"SOURCE_GAP",
			"Requires normalized event/session evidence.",
		},

		// 32 - TARGETS
		{
			32,
			"TARGETS",
			"TARGETS",
			"Activity",
			"Resource",
			"",
			"SOURCE_GAP",
			"Requires event/resource mapping.",
		},

		// 33 - AFFECTS_ROLE
		{
			33,
			"AFFECTS_ROLE",
			"AFFECTS",
			"Finding",
			"IAMRole",
			q(`
				SELECT
					'SecurityFinding' AS src_type,
					'finding:' || f.finding_id::text AS src_key,
					'IAMRole' AS tgt_type,
					'role:' || f.credential_arn AS tgt_key,
					f.finding_id::text AS source_record_id,
					jsonb_build_object(
						'mapping_rule', 'AFFECTS_ROLE',
						'source_table', 'ispm_nhi_findings',
						'role_arn', f.credential_arn,
						'rule_id', f.rule_id,
						'rule_name', f.rule_name,
						'rule_category', f.rule_category,
						'severity', f.severity,
						'status', f.status
					)::text AS evidence_json
				FROM %s.ispm_nhi_findings f
				WHERE f.identity_type = 'IAM_ROLE'
				  AND f.credential_arn IS NOT NULL
				  AND trim(f.credential_arn) <> ''
			`),
			"READY",
			"Finding-to-role evidence restricted to ispm_nhi_findings rows where identity_type='IAM_ROLE', so credential_arn is a verified IAM role ARN rather than a guessed affected entity.",
		},

		// 34 - AFFECTS_RESOURCE
		{
			34,
			"AFFECTS_RESOURCE",
			"AFFECTS",
			"Finding",
			"Resource",
			"",
			"SOURCE_GAP",
			"Requires structured affected entity in finding evidence.",
		},

		// 35 - PROVIDES_IDENTITY
		{
			35,
			"PROVIDES_IDENTITY",
			"PROVIDES_IDENTITY",
			"IdP",
			"Human",
			"",
			"SOURCE_GAP",
			"Existing IdP fields/aliases require provider entity resolution.",
		},

		// 36 - CONTAINS_ORG_ACCOUNT
		{
			36,
			"CONTAINS_ORG_ACCOUNT",
			"CONTAINS",
			"Organization",
			"AccountOrOU",
			"",
			"SOURCE_GAP",
			"Requires populated organization hierarchy.",
		},
	}
}
