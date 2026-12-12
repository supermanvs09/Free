package awsintegration

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/lib/pq"

	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/database"
)

// The AWS integration lives in one table per tenant schema: accounts. It is
// both the scope table every screen filters by (one row per account, regions
// text[], is_default) and the connection record (client_role_arn,
// external_id, is_connected, account_status, ...). The connection columns
// beyond the scanner's are added by migrations/tenant/004_accounts_connection.sql.
// globalRegion is the scanner's synthetic region for global resources (IAM).
const globalRegion = "global"

const accountsTable = "accounts"

// connectionRow limits reads to accounts someone has connected through the
// Integrations page; scanner-only scope rows carry no role.
const connectionRow = `client_role_arn IS NOT NULL AND client_role_arn <> ''`

var (
	// ErrAWSAccountClaimed: the AWS account is connected to another tenant.
	ErrAWSAccountClaimedByTenant = errors.New("aws account is connected to another tenant")
	// ErrAWSAccountNotFound: the tenant has no such account.
	ErrAWSAccountNotFound = errors.New("aws account not found")
	// ErrAWSAccountNotConnected: the account has not passed all checks.
	ErrAWSAccountNotConnected = errors.New("aws account is not connected")
	// ErrAWSSyncNotCancellable: the sync is already running (the worker has
	// it), or there is no queued sync to cancel.
	ErrAWSSyncRunning   = errors.New("aws sync already running")
	ErrAWSSyncNotQueued = errors.New("aws sync not queued")
	// ErrAWSTablesMissing: a migration has not been applied.
	// ErrGitHubPerCompany: GitHub scanning is a company setting, not an AWS account's.
	ErrGitHubPerCompany = errors.New("GitHub scanning is switched on for the whole company, not per AWS account")
	ErrAWSTablesMissing = errors.New("aws integration schema is missing: apply migrations/global/004_tenant_collector.sql and, per tenant schema, migrations/tenant/004_accounts_connection.sql")
)

// missingSchema maps undefined_table (42P01) and undefined_column (42703) to
// ErrAWSTablesMissing, so a deployment that skipped a migration says so.
func missingSchema(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && (pgErr.Code == "42P01" || pgErr.Code == "42703") {
		return fmt.Errorf("%w (%s)", ErrAWSTablesMissing, pgErr.Message)
	}
	return err
}

// AWSIntegrationRepository reads the tenant's collector values from
// nhi_global.tenants and keeps the connection columns of <tenant
// schema>.accounts. Every tenant query is schema-qualified
// with the schema from the caller's token.
type AWSIntegrationRepository struct {
	db           *database.PostgresDB
	globalSchema string
}

func NewAWSIntegrationRepository(db *database.PostgresDB) *AWSIntegrationRepository {
	schema := config.DefaultGlobalSchema
	if db != nil && strings.TrimSpace(db.GlobalSchema()) != "" {
		schema = db.GlobalSchema()
	}
	return &AWSIntegrationRepository{db: db, globalSchema: schema}
}

func (r *AWSIntegrationRepository) pool() (*sql.DB, error) {
	if r == nil || r.db == nil || r.db.DB == nil {
		return nil, errors.New("aws integration repository is not initialized")
	}
	return r.db.DB, nil
}

// tenantPool validates the tenant schema name and returns the shared pool.
func (r *AWSIntegrationRepository) tenantPool(schema string) (*sql.DB, error) {
	if r == nil || r.db == nil {
		return nil, errors.New("aws integration repository is not initialized")
	}
	return r.db.GetTenantDB(schema)
}

// accountsDB is the tenant pool, with the accounts table's approval columns
// made sure of first: every account read and write returns them, and a
// schema that has not run migrations/tenant/009 must not fail on its first
// verification or sync.
func (r *AWSIntegrationRepository) accountsDB(ctx context.Context, schema string) (*sql.DB, error) {
	db, err := r.tenantPool(schema)
	if err != nil {
		return nil, err
	}
	if err := r.ensureApprovalColumns(ctx, db, schema); err != nil {
		return nil, err
	}
	return db, nil
}

// TenantSettings returns the tenant's collector values, or nil when the
// tenant does not exist. Unset columns come back empty. collector_regions is
// read through to_jsonb so a text[] or jsonb column both work.
func (r *AWSIntegrationRepository) TenantSettings(ctx context.Context, tenantID string) (*AWSTenantSettings, error) {
	db, err := r.pool()
	if err != nil {
		return nil, err
	}
	q := `SELECT COALESCE(domain_name, ''), COALESCE(collector_aws_account_id, ''), COALESCE(collector_external_id, ''),
			COALESCE(collector_event_bridge_arn, ''), COALESCE(to_jsonb(collector_regions), '[]'::jsonb)::text,
			COALESCE(to_jsonb(t)->>'github_active', '0') = '1', COALESCE(to_jsonb(t)->>'bitbucket_active', '0') = '1'
		FROM ` + database.Table(r.globalSchema, "tenants") + ` t WHERE tenant_id = $1::uuid`
	var s AWSTenantSettings
	var regions string
	err = db.QueryRowContext(ctx, q, tenantID).Scan(&s.Domain, &s.AWSAccountID, &s.ExternalID, &s.EventBusARN, &regions, &s.GitHubActive, &s.BitbucketActive)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load tenant collector settings: %w", missingSchema(err))
	}
	s.Domain = strings.TrimPrefix(strings.ToLower(strings.TrimSpace(s.Domain)), "@")
	s.AWSAccountID = strings.TrimSpace(s.AWSAccountID)
	s.ExternalID = strings.TrimSpace(s.ExternalID)
	s.EventBusARN = strings.TrimSpace(s.EventBusARN)
	s.Regions = parseRegionList(regions)
	return &s, nil
}

// parseRegionList accepts a JSON array, or a JSON string holding a
// comma-separated list, and returns trimmed lower-case codes.
func parseRegionList(raw string) []string {
	out := []string{}
	var list []string
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		var single string
		if json.Unmarshal([]byte(raw), &single) != nil {
			return out
		}
		list = strings.Split(single, ",")
	}
	for _, v := range list {
		if v = strings.ToLower(strings.TrimSpace(v)); v != "" {
			out = append(out, v)
		}
	}
	return out
}

// accountColumns reads one accounts row as an AWSAccountRecord. The scanner's
// names are github_enabled / codecommit_enabled; regions carry 'global',
// which is stripped in scanAccount (customers pick real regions only).
const accountColumns = `account_id, COALESCE(client_role_arn, ''), COALESCE(regions, '{}'::text[]), COALESCE(external_id, ''),
	account_status, is_connected, checks,
	COALESCE(last_verified_at, updated_at), last_verified_by, connected_at,
	github_enabled, COALESCE(github_secret_arn, ''), github_checks, github_verified_at,
	codecommit_enabled, codecommit_checks, codecommit_verified_at, COALESCE(codecommit_repositories, '[]'::jsonb), exposure_updated_by,
	sync_status, sync_requested_at, sync_requested_by, sync_started_at, last_synced_at, last_sync_error,
	COALESCE(approval_status, ''), approval_requested_at, COALESCE(approval_requested_by, ''),
	approved_at, COALESCE(approved_by, ''), COALESCE(approval_note, '')`

type rowScanner interface{ Scan(dest ...any) error }

func decodeChecks(raw []byte) ([]AWSCheck, error) {
	out := make([]AWSCheck, 0)
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode checks: %w", err)
	}
	return out, nil
}

// dbStatusActive is accounts.account_status of an account whose latest check passed.
const dbStatusActive = "active"

func scanAccount(row rowScanner) (*AWSAccountRecord, error) {
	var rec AWSAccountRecord
	var regions pq.StringArray
	var checks, ghChecks, ccChecks, ccRepos []byte
	var connectedAt, ghVerified, ccVerified, requestedAt, startedAt, syncedAt, apprRequested, apprDecided sql.NullTime
	if err := row.Scan(&rec.AccountID, &rec.RoleARN, &regions, &rec.ExternalID, &rec.Status, &rec.IsConnected, &checks,
		&rec.LastVerifiedAt, &rec.LastVerifiedBy, &connectedAt,
		&rec.GitHubConnected, &rec.GitHubSecretARN, &ghChecks, &ghVerified,
		&rec.CodeCommitConnected, &ccChecks, &ccVerified, &ccRepos, &rec.ExposureUpdatedBy,
		&rec.SyncStatus, &requestedAt, &rec.SyncRequestedBy, &startedAt, &syncedAt, &rec.LastSyncError,
		&rec.Approval.Status, &apprRequested, &rec.Approval.RequestedBy, &apprDecided, &rec.Approval.DecidedBy, &rec.Approval.Note); err != nil {
		return nil, err
	}
	rec.Approval.RequestedAt = utcPtr(apprRequested)
	rec.Approval.DecidedAt = utcPtr(apprDecided)
	rec.Regions = withoutGlobal(regions)
	// The table stores a connected account as 'active'; the API keeps its
	// own word for it (rows written before the change still say 'connected').
	switch strings.ToLower(strings.TrimSpace(rec.Status)) {
	case dbStatusActive:
		rec.Status = AWSStatusConnected
	case "inactive", "disabled", "disconnected", "deactivated":
		// Switched off directly in the table: whatever is_connected still
		// says, it is not connected - not listed as connected, not synced.
		rec.Status = AWSStatusDisconnected
		rec.IsConnected = false
	}
	var err error
	if rec.Checks, err = decodeChecks(checks); err != nil {
		return nil, err
	}
	if rec.GitHubChecks, err = decodeChecks(ghChecks); err != nil {
		return nil, err
	}
	if rec.CodeCommitChecks, err = decodeChecks(ccChecks); err != nil {
		return nil, err
	}
	if len(ccRepos) > 0 {
		_ = json.Unmarshal(ccRepos, &rec.CodeCommitRepos) // a malformed value reads as "all"
	}
	rec.LastVerifiedAt = rec.LastVerifiedAt.UTC()
	rec.ConnectedAt = utcPtr(connectedAt)
	rec.GitHubVerified = utcPtr(ghVerified)
	rec.CodeCommitVerified = utcPtr(ccVerified)
	rec.SyncRequestedAt = utcPtr(requestedAt)
	rec.SyncStartedAt = utcPtr(startedAt)
	rec.LastSyncedAt = utcPtr(syncedAt)
	return &rec, nil
}

func utcPtr(t sql.NullTime) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}

// ListAccounts returns the tenant's AWS accounts, connected first.
func (r *AWSIntegrationRepository) ListAccounts(ctx context.Context, schema string) ([]AWSAccountRecord, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	if err := r.ensureApprovalColumns(ctx, db, schema); err != nil {
		return nil, err
	}
	q := `SELECT ` + accountColumns + ` FROM ` + database.Table(schema, accountsTable) + `
		WHERE ` + connectionRow + `
		ORDER BY is_connected DESC, created_at, account_id`
	rows, err := db.QueryContext(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("list aws accounts: %w", missingSchema(err))
	}
	defer rows.Close()
	out := make([]AWSAccountRecord, 0)
	for rows.Next() {
		rec, err := scanAccount(rows)
		if err != nil {
			return nil, fmt.Errorf("scan aws account: %w", err)
		}
		out = append(out, *rec)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate aws accounts: %w", err)
	}
	applyLastScans(ctx, db, schema, out)
	return out, nil
}

// applyLastScans makes the scanner's own completed runs count as syncs: the
// scanner records them in nhi_scans_aws and never touches last_synced_at, so
// without this an account it scanned yesterday reads "not synced yet". Best
// effort - a schema without the scanner's table keeps last_synced_at as is.
func applyLastScans(ctx context.Context, db *sql.DB, schema string, accounts []AWSAccountRecord) {
	rows, err := db.QueryContext(ctx, `SELECT account_id::text, max(scan_end) FROM `+database.Table(schema, "nhi_scans_aws")+`
		WHERE upper(status) = 'COMPLETED' AND scan_end IS NOT NULL GROUP BY 1`)
	if err != nil {
		return
	}
	defer rows.Close()
	last := map[string]time.Time{}
	for rows.Next() {
		var id string
		var at time.Time
		if rows.Scan(&id, &at) == nil {
			last[id] = at.UTC()
		}
	}
	for i := range accounts {
		at, ok := last[accounts[i].AccountID]
		if ok && (accounts[i].LastSyncedAt == nil || at.After(*accounts[i].LastSyncedAt)) {
			accounts[i].LastSyncedAt = &at
			if accounts[i].SyncStatus == "idle" {
				accounts[i].SyncStatus = "succeeded"
			}
		}
	}
	applyRunningScans(ctx, db, schema, accounts, time.Now())
}

// runningScanMaxAge: a scanner row still RUNNING after this long is a scan
// that died without closing its row, not one in progress.
const runningScanMaxAge = 6 * time.Hour

// applyRunningScans marks the accounts the scanner is reading right now as
// running: those whose newest nhi_scans_aws row is RUNNING. The scanner writes
// one row per account per scan, so this names exactly the accounts in a sync,
// whoever started it. Best effort, like applyLastScans.
func applyRunningScans(ctx context.Context, db *sql.DB, schema string, accounts []AWSAccountRecord, now time.Time) {
	rows, err := db.QueryContext(ctx, `SELECT DISTINCT ON (account_id) account_id::text, COALESCE(status,''), COALESCE(scan_id,'')
		FROM `+database.Table(schema, "nhi_scans_aws")+` WHERE account_id IS NOT NULL ORDER BY account_id, id DESC`)
	if err != nil {
		return
	}
	defer rows.Close()
	running := map[string]bool{}
	for rows.Next() {
		var id, status, scanID string
		if rows.Scan(&id, &status, &scanID) == nil && strings.EqualFold(status, "RUNNING") && scanFresh(scanID, now) {
			running[id] = true
		}
	}
	for i := range accounts {
		if running[accounts[i].AccountID] && accounts[i].SyncStatus != AWSSyncQueued {
			accounts[i].SyncStatus = AWSSyncRunning
		}
	}
}

// scanFresh reports whether a scan started recently enough to still be
// running. The scanner names scans scan-YYYYMMDD-HHMMSS (UTC); an ID in any
// other form is taken as fresh.
// ponytail: start time read from the ID; use a scan_start column if the scanner adds one.
func scanFresh(scanID string, now time.Time) bool {
	started, err := time.Parse("20060102-150405", strings.TrimPrefix(scanID, "scan-"))
	if err != nil {
		return true
	}
	return now.Sub(started) < runningScanMaxAge
}

// GetAccount returns one of the tenant's accounts, or nil.
func (r *AWSIntegrationRepository) GetAccount(ctx context.Context, schema, accountID string) (*AWSAccountRecord, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	if err := r.ensureApprovalColumns(ctx, db, schema); err != nil {
		return nil, err
	}
	q := `SELECT ` + accountColumns + ` FROM ` + database.Table(schema, accountsTable) + `
		WHERE account_id = $1 AND ` + connectionRow
	rec, err := scanAccount(db.QueryRowContext(ctx, q, accountID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load aws account: %w", missingSchema(err))
	}
	return rec, nil
}

type queryer interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

// AccountClaimedByOther reports whether the AWS account is saved by any
// tenant other than tenantID. One AWS account belongs to one tenant: the
// event pipeline maps an event's account to a tenant, so a shared account
// would leak one tenant's activity into another.
func (r *AWSIntegrationRepository) AccountClaimedByOther(ctx context.Context, tenantID, accountID string) (bool, error) {
	db, err := r.pool()
	if err != nil {
		return false, err
	}
	return r.claimedByOther(ctx, db, tenantID, accountID)
}

func (r *AWSIntegrationRepository) claimedByOther(ctx context.Context, q queryer, tenantID, accountID string) (bool, error) {
	// A row in another tenant's schema claims the account once it is PROVEN:
	// the account is connected, or its role check passed (the tenant controls
	// the account), or the row has no approval state at all (registered by the
	// scanner, or connected before approvals existed). A request that only asks
	// for approval proves nothing - anybody can type any account id - so it must
	// not keep the real owner from connecting. Proven rows scope that tenant's
	// CloudTrail events, so a second owner would share them.
	// to_jsonb(a) keeps this valid on schemas that lack a newer column.
	rows, err := q.QueryContext(ctx, `SELECT t.db_name
		FROM `+database.Table(r.globalSchema, "tenants")+` t
		JOIN pg_namespace n ON n.nspname = t.db_name
		JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = $2 AND c.relkind IN ('r', 'p')
		WHERE t.tenant_id <> $1::uuid`,
		tenantID, accountsTable)
	if err != nil {
		return false, fmt.Errorf("list tenant schemas: %w", missingSchema(err))
	}
	parts := make([]string, 0)
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			rows.Close()
			return false, fmt.Errorf("scan tenant schema: %w", err)
		}
		if config.ValidateSchemaName(s) == nil {
			parts = append(parts, `SELECT 1 FROM `+database.Table(s, accountsTable)+` a WHERE a.account_id = $1 AND (
				COALESCE(to_jsonb(a)->>'approval_status', '') = ''
				OR to_jsonb(a)->>'connected_at' IS NOT NULL
				OR COALESCE(to_jsonb(a)->'checks', '[]'::jsonb) @> '[{"key":"assume_role","state":"pass"}]'::jsonb)`)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return false, fmt.Errorf("iterate tenant schemas: %w", err)
	}
	if len(parts) == 0 {
		return false, nil
	}
	var one int
	err = q.QueryRowContext(ctx, `SELECT 1 FROM (`+strings.Join(parts, " UNION ALL ")+`) owners LIMIT 1`, accountID).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check aws account owner: %w", missingSchema(err))
	}
	return true, nil
}

// lockAccount serializes every write about one AWS account across tenants,
// so two tenants cannot both claim it and registrations cannot interleave.
func lockAccount(ctx context.Context, tx *sql.Tx, accountID string) error {
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtext('nhi_aws_account:' || $1))`, accountID); err != nil {
		return fmt.Errorf("lock aws account: %w", err)
	}
	return nil
}

// SaveVerification records the outcome of a verification on the account's
// accounts row (added when missing). connected_at is set the first time the
// account passes and kept afterwards; that first time a sync is queued. The
// row's regions always include 'global' so IAM identities stay in scope.
func (r *AWSIntegrationRepository) SaveVerification(ctx context.Context, tenantID, schema string, rec AWSAccountRecord) (saved *AWSAccountRecord, syncQueued bool, err error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, false, err
	}
	checks, err := json.Marshal(nonNil(rec.Checks))
	if err != nil {
		return nil, false, fmt.Errorf("encode checks: %w", err)
	}
	table := database.Table(schema, accountsTable)

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockAccount(ctx, tx, rec.AccountID); err != nil {
		return nil, false, err
	}
	claimed, err := r.claimedByOther(ctx, tx, tenantID, rec.AccountID)
	if err != nil {
		return nil, false, err
	}
	if claimed {
		return nil, false, ErrAWSAccountClaimedByTenant
	}

	var prevConnected sql.NullTime
	var prevSync string
	err = tx.QueryRowContext(ctx, `SELECT connected_at, sync_status FROM `+table+`
		WHERE account_id = $1 FOR UPDATE`, rec.AccountID).Scan(&prevConnected, &prevSync)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, false, fmt.Errorf("lock aws account row: %w", missingSchema(err))
	}
	passed := rec.Status == AWSStatusConnected
	queue := passed && !prevConnected.Valid &&
		prevSync != AWSSyncQueued && prevSync != AWSSyncRunning

	// $5 is the outcome of this check (connected / not). account_status:
	// active when it passed (the API reports it as "connected"); action_needed when it failed after having
	// connected before; pending otherwise.
	q := `INSERT INTO ` + table + ` AS a
			(tenant_id, account_id, is_default, client_aws_account_id, client_role_arn, regions, external_id,
			 is_connected, account_status, checks,
			 last_verified_at, last_verified_by, connected_at,
			 sync_status, sync_requested_at, sync_requested_by, updated_at)
		VALUES ($10::uuid, $1::text, true, $1::text, $2::text, $3::text[], $4::text, $5, CASE WHEN $5 THEN 'active' ELSE 'pending' END, $6::jsonb, $7, $8,
			CASE WHEN $5 THEN $7::timestamptz END,
			CASE WHEN $9 THEN 'queued' ELSE 'idle' END,
			CASE WHEN $9 THEN $7::timestamptz END,
			CASE WHEN $9 THEN $8 ELSE '' END,
			now())
		ON CONFLICT (account_id) DO UPDATE SET
			client_aws_account_id = EXCLUDED.client_aws_account_id,
			client_role_arn = EXCLUDED.client_role_arn,
			regions = EXCLUDED.regions,
			external_id = EXCLUDED.external_id,
			is_connected = EXCLUDED.is_connected,
			account_status = CASE WHEN EXCLUDED.is_connected THEN 'active'
			                      WHEN a.connected_at IS NOT NULL THEN 'action_needed'
			                      ELSE 'pending' END,
			checks = EXCLUDED.checks,
			last_verified_at = EXCLUDED.last_verified_at,
			last_verified_by = EXCLUDED.last_verified_by,
			connected_at = COALESCE(a.connected_at, EXCLUDED.connected_at),
			sync_status = CASE WHEN $9 THEN 'queued' ELSE a.sync_status END,
			sync_requested_at = CASE WHEN $9 THEN EXCLUDED.sync_requested_at ELSE a.sync_requested_at END,
			sync_requested_by = CASE WHEN $9 THEN EXCLUDED.sync_requested_by ELSE a.sync_requested_by END,
			last_sync_error = CASE WHEN $9 THEN '' ELSE a.last_sync_error END,
			updated_at = now()
		RETURNING ` + accountColumns
	saved, err = scanAccount(tx.QueryRowContext(ctx, q, rec.AccountID, rec.RoleARN, pq.Array(scopeRegions(rec.Regions)),
		rec.ExternalID, passed, checks, rec.LastVerifiedAt, rec.LastVerifiedBy, queue, tenantID))
	if err != nil {
		return nil, false, fmt.Errorf("save aws account: %w", missingSchema(err))
	}
	if err := tx.Commit(); err != nil {
		return nil, false, fmt.Errorf("commit aws account: %w", err)
	}
	return saved, queue, nil
}

// UpdateRegions replaces the regions an account is read in ('global' kept).
func (r *AWSIntegrationRepository) UpdateRegions(ctx context.Context, tenantID, schema, accountID string, regions []string) (*AWSAccountRecord, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockAccount(ctx, tx, accountID); err != nil {
		return nil, err
	}
	q := `UPDATE ` + database.Table(schema, accountsTable) + `
		SET regions = $2::text[], updated_at = now()
		WHERE account_id = $1 AND tenant_id = $3::uuid AND ` + connectionRow + `
		RETURNING ` + accountColumns
	rec, err := scanAccount(tx.QueryRowContext(ctx, q, accountID, pq.Array(scopeRegions(regions)), tenantID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrAWSAccountNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("update aws account regions: %w", missingSchema(err))
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit: %w", err)
	}
	return rec, nil
}

// ExposureUpdate is the outcome of an exposed-credential change for one
// account. A nil platform pointer leaves that platform as it is.
type ExposureUpdate struct {
	GitHub     *ExposurePlatformUpdate
	CodeCommit *ExposurePlatformUpdate
	Actor      string
	At         time.Time
}

type ExposurePlatformUpdate struct {
	Connected bool
	Checks    []AWSCheck
	// Repositories is the CodeCommit selection to store; nil leaves it as it is.
	Repositories *[]AWSRepoRef
	// SecretARN is stored for GitHub; empty clears it.
	SecretARN string
}

// SaveExposure stores the exposed-credential state of one account.
func (r *AWSIntegrationRepository) SaveExposure(ctx context.Context, schema, accountID string, u ExposureUpdate) (*AWSAccountRecord, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	sets := []string{"exposure_updated_by = $2", "updated_at = now()"}
	args := []any{accountID, u.Actor}
	add := func(expr string, v any) {
		args = append(args, v)
		sets = append(sets, fmt.Sprintf(expr, len(args)))
	}
	if p := u.GitHub; p != nil {
		checks, err := json.Marshal(nonNil(p.Checks))
		if err != nil {
			return nil, fmt.Errorf("encode github checks: %w", err)
		}
		add("github_enabled = $%d", p.Connected)
		add("github_checks = $%d::jsonb", checks)
		add("github_secret_arn = NULLIF($%d, '')", p.SecretARN)
		if len(p.Checks) > 0 {
			add("github_verified_at = $%d", u.At)
		} else {
			sets = append(sets, "github_verified_at = NULL")
		}
	}
	if p := u.CodeCommit; p != nil {
		checks, err := json.Marshal(nonNil(p.Checks))
		if err != nil {
			return nil, fmt.Errorf("encode codecommit checks: %w", err)
		}
		if p.Repositories != nil {
			raw, err := json.Marshal(*p.Repositories)
			if err != nil {
				return nil, fmt.Errorf("encode codecommit repositories: %w", err)
			}
			add("codecommit_repositories = $%d::jsonb", raw)
		}
		add("codecommit_enabled = $%d", p.Connected)
		add("codecommit_checks = $%d::jsonb", checks)
		if len(p.Checks) > 0 {
			add("codecommit_verified_at = $%d", u.At)
		} else {
			sets = append(sets, "codecommit_verified_at = NULL")
		}
	}
	q := `UPDATE ` + database.Table(schema, accountsTable) + ` SET ` + strings.Join(sets, ", ") + `
		WHERE account_id = $1 AND ` + connectionRow + ` RETURNING ` + accountColumns
	rec, err := scanAccount(db.QueryRowContext(ctx, q, args...))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrAWSAccountNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("save exposure: %w", missingSchema(err))
	}
	return rec, nil
}

// CancelSync withdraws a queued sync that the worker has not claimed yet.
// The account's sync state goes back to what it was: succeeded when it has
// synced before, idle otherwise. A running sync is the worker's and is not
// cancelled from here.
func (r *AWSIntegrationRepository) CancelSync(ctx context.Context, schema, accountID string) (*AWSAccountRecord, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	q := `UPDATE ` + database.Table(schema, accountsTable) + `
		SET sync_status = CASE WHEN last_synced_at IS NOT NULL THEN 'succeeded' ELSE 'idle' END,
			sync_requested_at = NULL, sync_requested_by = '', updated_at = now()
		WHERE account_id = $1 AND ` + connectionRow + ` AND sync_status = 'queued'
		RETURNING ` + accountColumns
	rec, err := scanAccount(db.QueryRowContext(ctx, q, accountID))
	if err == nil {
		return rec, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("cancel aws sync: %w", missingSchema(err))
	}
	current, err := r.GetAccount(ctx, schema, accountID)
	switch {
	case err != nil:
		return nil, err
	case current == nil:
		return nil, ErrAWSAccountNotFound
	case current.SyncStatus == AWSSyncRunning:
		return current, ErrAWSSyncRunning
	default:
		return current, ErrAWSSyncNotQueued
	}
}

// RequestSync queues a sync of a connected account. When one is already
// queued or running it changes nothing and reports alreadyQueued.
func (r *AWSIntegrationRepository) RequestSync(ctx context.Context, schema, accountID, actor string, at time.Time) (rec *AWSAccountRecord, alreadyQueued bool, err error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, false, err
	}
	q := `UPDATE ` + database.Table(schema, accountsTable) + `
		SET sync_status = 'queued', sync_requested_at = $2, sync_requested_by = $3,
			last_sync_error = '', updated_at = now()
		WHERE account_id = $1 AND ` + connectionRow + `
		  AND is_connected AND sync_status NOT IN ('queued', 'running')
		RETURNING ` + accountColumns
	rec, err = scanAccount(db.QueryRowContext(ctx, q, accountID, at, actor))
	if err == nil {
		return rec, false, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, false, fmt.Errorf("queue aws sync: %w", missingSchema(err))
	}
	// Nothing updated: say why.
	current, err := r.GetAccount(ctx, schema, accountID)
	if err != nil {
		return nil, false, err
	}
	switch {
	case current == nil:
		return nil, false, ErrAWSAccountNotFound
	case !current.IsConnected:
		return current, false, ErrAWSAccountNotConnected
	default:
		return current, true, nil
	}
}

// DeleteAccount removes the account: everything the platform stored for it in
// the tenant schema (discovered identities, credentials, posture, findings,
// change history, remediation) and then its accounts row, in one transaction,
// so no page keeps showing an account that is gone. Tenant-wide trend
// snapshots are left as history; the next posture scan recomputes them
// without the account. It returns the rows removed per table, for the log.
func (r *AWSIntegrationRepository) DeleteAccount(ctx context.Context, tenantID, schema, accountID string) (map[string]int64, error) {
	db, err := r.accountsDB(ctx, schema)
	if err != nil {
		return nil, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := lockAccount(ctx, tx, accountID); err != nil {
		return nil, err
	}
	var exists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+database.Table(schema, accountsTable)+`
		WHERE tenant_id = $1::uuid AND account_id = $2 AND `+connectionRow+`)`, tenantID, accountID).Scan(&exists); err != nil {
		return nil, fmt.Errorf("look up aws account: %w", missingSchema(err))
	}
	if !exists {
		return nil, ErrAWSAccountNotFound
	}
	purged, err := purgeAccountData(ctx, tx, schema, accountID)
	if err != nil {
		return nil, err
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM `+database.Table(schema, accountsTable)+`
		WHERE tenant_id = $1::uuid AND account_id = $2 AND `+connectionRow, tenantID, accountID)
	if err != nil {
		return nil, fmt.Errorf("delete aws account: %w", missingSchema(err))
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("count deleted aws accounts: %w", err)
	}
	if n == 0 {
		return nil, ErrAWSAccountNotFound
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit: %w", err)
	}
	return purged, nil
}

// purgeKeep are tenant tables that hold an account_id but are not the
// account's data: the accounts row itself is deleted last by the caller.
// alert_groups_hourly is derived from alerts (migrations/tenant/020): the
// triggers on alerts update it when an account's alerts leave or come back.
var purgeKeep = map[string]bool{accountsTable: true, "alert_groups_hourly": true}

// purgeSkipped prefixes, in DeleteAccount's result, a table whose delete was
// refused and rolled back (its value is -1).
const purgeSkipped = "skipped:"

// purgeAccountData deletes the account's rows from every table of the tenant
// schema that records it (see accountSelections). Partitions are reached
// through their parent; foreign keys that cascade (finding history, runtime
// config, permission usage) follow on their own.
func purgeAccountData(ctx context.Context, tx *sql.Tx, schema, accountID string) (map[string]int64, error) {
	sels, err := accountSelections(ctx, tx, schema, false)
	if err != nil {
		return nil, err
	}
	purged := map[string]int64{}
	for _, sel := range sels {
		n, skipped, err := inSavepoint(ctx, tx, func() (int64, error) {
			res, err := tx.ExecContext(ctx, `DELETE FROM `+database.Table(schema, sel.table)+` WHERE `+sel.where, accountID)
			if err != nil {
				return 0, err
			}
			return res.RowsAffected()
		})
		if err != nil {
			return nil, fmt.Errorf("remove account data from %s: %w", sel.table, err)
		}
		if skipped {
			purged[purgeSkipped+sel.table] = -1
		} else if n > 0 {
			purged[sel.table] += n
		}
	}
	return purged, nil
}

// selection is the account's rows in one table: WHERE where, with $1 = the
// AWS account id.
type selection struct{ table, where string }

// accountSelections lists, in a safe order, every table of the tenant schema
// that records the account, found from the catalog so tables added by the
// scanners later are covered too:
//   - ispm_* tables keyed only by identity_id (posture history, role use),
//     through the account's identities in ispm_identity_posture - first, as
//     those posture rows are removed in the next pass;
//   - tables with an account_id column;
//   - the credential-exposure scanner's CodeCommit tables (client_id is the account);
//   - tables with only an ARN (identity_arn or arn): the account is its fifth field.
//
// withAccounts adds the accounts row itself, last. Archive tables
// (removed__*) are never listed.
func accountSelections(ctx context.Context, tx *sql.Tx, schema string, withAccounts bool) ([]selection, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT c.relname,
		       bool_or(a.attname = 'account_id'),
		       bool_or(a.attname = 'identity_id'),
		       bool_or(a.attname = 'client_id'),
		       COALESCE(max(a.attname) FILTER (WHERE a.attname = 'identity_arn'), max(a.attname) FILTER (WHERE a.attname = 'arn'), '')
		  FROM pg_class c
		  JOIN pg_namespace n ON n.oid = c.relnamespace
		  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
		 WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') AND NOT c.relispartition
		   AND c.relname NOT LIKE 'removed\_\_%'
		 GROUP BY c.relname
		 ORDER BY c.relname`, schema)
	if err != nil {
		return nil, fmt.Errorf("list tenant tables: %w", err)
	}
	type table struct {
		name                               string
		hasAccount, hasIdentity, hasClient bool
		arnColumn                          string
	}
	var tables []table
	hasPosture := false
	for rows.Next() {
		var t table
		if err := rows.Scan(&t.name, &t.hasAccount, &t.hasIdentity, &t.hasClient, &t.arnColumn); err != nil {
			rows.Close()
			return nil, fmt.Errorf("list tenant tables: %w", err)
		}
		if t.name == "ispm_identity_posture" && t.hasAccount && t.hasIdentity {
			hasPosture = true
		}
		tables = append(tables, t)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list tenant tables: %w", err)
	}

	var out []selection
	if hasPosture {
		for _, t := range tables {
			if t.hasAccount || !t.hasIdentity || !strings.HasPrefix(t.name, "ispm_") || purgeKeep[t.name] {
				continue
			}
			out = append(out, selection{t.name, `identity_id::text IN (
				SELECT identity_id::text FROM ` + database.Table(schema, "ispm_identity_posture") + ` WHERE account_id::text = $1)`})
		}
	}
	for _, t := range tables {
		if purgeKeep[t.name] {
			continue
		}
		switch {
		case t.hasAccount:
			out = append(out, selection{t.name, `account_id::text = $1`})
		case t.hasClient && (t.name == "secscan_findings" || t.name == "secscan_deep_findings"):
			// The scanner's merged tables hold every platform; only CodeCommit
			// is keyed by the AWS account (a row without platform is CodeCommit).
			out = append(out, selection{t.name, `client_id = $1 AND COALESCE(NULLIF(platform, ''), 'codecommit') = 'codecommit'`})
		case t.hasClient && strings.HasPrefix(t.name, "secscan_") && strings.HasSuffix(t.name, "_codecommit"):
			out = append(out, selection{t.name, `client_id = $1`})
		case t.arnColumn != "":
			out = append(out, selection{t.name, `split_part("` + t.arnColumn + `"::text, ':', 5) = $1`})
		}
	}
	if withAccounts {
		out = append(out, selection{accountsTable, `account_id::text = $1`})
	}
	return out, nil
}

// inSavepoint runs fn in its own savepoint: a table that refuses (an
// append-only audit table, a trigger) is rolled back and reported as skipped,
// and the rest goes on.
func inSavepoint(ctx context.Context, tx *sql.Tx, fn func() (int64, error)) (n int64, skipped bool, err error) {
	if _, err := tx.ExecContext(ctx, `SAVEPOINT account_table`); err != nil {
		return 0, false, err
	}
	n, ferr := fn()
	if ferr != nil {
		if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT account_table`); err != nil {
			return 0, false, ferr
		}
		return 0, true, nil
	}
	if _, err := tx.ExecContext(ctx, `RELEASE SAVEPOINT account_table`); err != nil {
		return 0, false, err
	}
	return n, false, nil
}

// scopeRegions is what accounts.regions stores: the chosen regions plus the
// synthetic "global" region (IAM roles, users and other global resources are
// recorded under it; without it a connected account would show none of its
// IAM identities), de-duplicated and sorted.
func scopeRegions(regions []string) []string {
	seen := map[string]bool{globalRegion: true}
	out := []string{globalRegion}
	for _, r := range regions {
		if r = strings.TrimSpace(r); r != "" && !seen[strings.ToLower(r)] {
			seen[strings.ToLower(r)] = true
			out = append(out, r)
		}
	}
	sort.Strings(out)
	return out
}

// withoutGlobal is the inverse for the API: the regions a customer chose.
func withoutGlobal(regions []string) []string {
	out := make([]string, 0, len(regions))
	for _, r := range regions {
		if !strings.EqualFold(strings.TrimSpace(r), globalRegion) && strings.TrimSpace(r) != "" {
			out = append(out, r)
		}
	}
	return out
}

func nonNil(c []AWSCheck) []AWSCheck {
	if c == nil {
		return []AWSCheck{}
	}
	return c
}
