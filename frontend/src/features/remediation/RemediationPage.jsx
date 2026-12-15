import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, Hand, Inbox, ListTodo, RotateCcw, SearchX, ShieldCheck, ThumbsUp } from 'lucide-react';
import { approvePlan, fetchActions, fetchFindingsToFix, fetchPlans } from '../../lib/api/remediation';
import { useAuth } from '../../app/AuthContext';
import { Modal } from '../../ui/Overlay';
import { useToast } from '../../ui/Toast';
import { evidence, groupErrors, pool } from './oneClick';
import { useDebouncedValue, useQuery } from '../../lib/hooks';
import { formatNumber, formatRelative } from '../../lib/format';
import { severityMeta } from '../../lib/domain';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { DataGrid } from '../../ui/DataGrid';
import { SearchInput, Select, Textarea } from '../../ui/Field';
import { Pagination } from '../../ui/Pagination';
import { Panel } from '../../ui/Panel';
import { StatStripSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { SegmentedControl, Tabs } from '../../ui/Tabs';
import { RefreshButton, TableToolbar } from '../../ui/TableTools';
import { RecordBar, ResultCount } from '../../ui/WorkArea';
import { TONE_BG, cn } from '../../ui/cn';
import { MODE_LABEL, fixName, isCreator, targetLabel } from './meta';
import { useOneClick } from './useOneClick';
import { OneClickSetup } from './OneClickSetup';
import { useAccess } from '../../app/useAccess';
import { Tag } from '../../ui/Tag';
import { PlanStatusTag, SeverityTag } from './parts';

const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];

/* Where a finding is in the guided journey. */
const STAGES = [
  { key: 'todo', label: 'To fix', icon: ListTodo, hint: 'Open findings with no plan yet' },
  { key: 'in_progress', label: 'In progress', icon: Hand, hint: 'Guided plans with steps still to apply' },
  { key: 'waiting_scan', label: 'Waiting for the scan', icon: Clock3, hint: 'Marked done; the next scan confirms it' },
  { key: 'fixed', label: 'Fixed · 30 days', icon: ShieldCheck, hint: 'Confirmed fixed by a scan' },
];

function stageOf(finding) {
  if (finding.status === 'RESOLVED') return 'fixed';
  if (!finding.plan) return 'todo';
  return finding.plan.status === 'MANUALLY_DONE' ? 'waiting_scan' : 'in_progress';
}

/**
 * The guided journey as the page's cards: to fix → in progress → waiting for
 * the scan → fixed. Each stage is a count of findings (not plans), and opens
 * the list on that stage.
 */
function Journey({ summary, active, onPick }) {
  if (!summary) return <StatStripSkeleton count={4} />;
  const value = { todo: summary.to_do, in_progress: summary.in_progress, waiting_scan: summary.waiting_scan, fixed: summary.fixed_30d };
  const sev = summary.by_severity ?? {};
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {STAGES.map((stage) => {
        const on = active === stage.key;
        return (
          <button
            key={stage.key}
            type="button"
            onClick={() => onPick(on ? '' : stage.key)}
            aria-pressed={on}
            className={cn(
              'group relative flex flex-col rounded-[var(--radius-panel)] border bg-surface p-4 text-left transition-[border-color,box-shadow] sm:p-5',
              on ? 'border-brand bg-info-soft/50' : 'border-line hover:border-line-strong',
            )}
          >
            <span className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-ink-2">
              {stage.label}
              <span className="grid size-7 shrink-0 place-items-center rounded-[7px] border border-line bg-surface">
                <stage.icon aria-hidden="true" className={cn('size-3.5', stage.key === 'fixed' ? 'text-low' : stage.key === 'todo' ? 'text-high' : 'text-brand')} />
              </span>
            </span>
            <span data-numeric="" className="mt-3 font-display text-[28px] leading-none font-semibold tracking-[-0.025em] text-ink">
              {formatNumber(value[stage.key] ?? 0)}
            </span>
            <span className="mt-2 text-[12px] text-ink-3">{stage.hint}</span>
            {stage.key === 'todo' && summary.open > 0 && (
              <span className="mt-3 flex flex-col gap-1.5">
                <span className="flex h-1.5 overflow-hidden rounded-full bg-track">
                  {SEVERITIES.map((s) =>
                    sev[s] ? <span key={s} className={TONE_BG[severityMeta(s).tone]} style={{ width: `${(sev[s] / summary.open) * 100}%` }} /> : null,
                  )}
                </span>
                <span className="text-[11.5px] text-ink-3">
                  {SEVERITIES.filter((s) => sev[s]).map((s, j) => (
                    <span key={s}>
                      {j > 0 && ' · '}
                      <b className="font-semibold text-ink-2">{sev[s]}</b> {s.toLowerCase()}
                    </span>
                  ))}{' '}
                  open in all
                </span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function FindingsTab({ params, set, summaryQuery }) {
  const navigate = useNavigate();
  const stage = params.get('stage') || '';
  const severity = params.get('severity') || '';
  const identityClass = ['HI', 'NHI'].includes(params.get('class')) ? params.get('class') : '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = 25;
  const [draft, setDraft] = useState(params.get('q') || '');
  const q = useDebouncedValue(draft.trim(), 250);
  useEffect(() => {
    if ((params.get('q') || '') !== q) set({ q, page: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const query = useQuery(
    (signal) =>
      fetchFindingsToFix(
        { status: stage === 'fixed' ? 'RESOLVED' : 'OPEN', stage: stage === 'fixed' ? '' : stage, severity, q, identityClass },
        { page, pageSize },
        signal,
      ),
    [stage, severity, q, page, identityClass],
  );
  useEffect(() => {
    if (query.data?.summary) summaryQuery.set(query.data.summary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data]);

  /* A fixed finding opens the plan that fixed it: before / after, and the undo. */
  const open = (f) => {
    const s = stageOf(f);
    const planId = s === 'in_progress' || s === 'waiting_scan' ? f.plan.plan_id : s === 'fixed' ? f.fix_plan?.plan_id : null;
    navigate(planId ? `/remediation/plans/${encodeURIComponent(planId)}` : `/remediation/findings/${encodeURIComponent(f.finding_id)}`);
  };

  const columns = [
    {
      key: 'finding',
      header: 'Finding',
      primary: true,
      width: '46%',
      cell: (f) => (
        <span className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className={cn('mt-1 h-9 w-1 shrink-0 rounded-full', TONE_BG[severityMeta(f.severity).tone])} />
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-semibold text-ink" title={f.title}>
              {f.title || f.rule_name}
            </span>
            <span className="block truncate text-[12px] text-ink-3">
              {f.identity_name} · {f.rule_id} {f.rule_name ? `· ${f.rule_name}` : ''}
            </span>
          </span>
        </span>
      ),
    },
    { key: 'severity', header: 'Severity', width: '12%', cell: (f) => <SeverityTag severity={f.severity} /> },
    {
      key: 'stage',
      header: 'Where it is',
      width: '22%',
      cell: (f) => {
        const s = stageOf(f);
        if (s === 'todo') return <span className="text-[12.5px] text-ink-3">No plan yet</span>;
        if (s === 'fixed' && f.fix_plan?.status === 'ROLLED_BACK')
          return (
            <span className="flex flex-col text-[12.5px]">
              <span className="flex items-center gap-1 font-medium text-medium"><RotateCcw aria-hidden="true" className="size-3.5" /> Fix undone</span>
              <span className="text-ink-3">Back in To fix after the next sync</span>
            </span>
          );
        if (s === 'fixed')
          return (
            <span className="flex flex-col text-[12.5px]">
              <span className="flex items-center gap-1 text-low"><CheckCircle2 aria-hidden="true" className="size-3.5" /> Fixed {formatRelative(f.resolved_at)}</span>
              {f.fix_plan && <span className="text-ink-3">{f.fix_plan.mode === 'ONE_CLICK' ? 'By One-click' : 'By hand, guided'}</span>}
            </span>
          );
        return <PlanStatusTag status={f.plan.status} />;
      },
    },
    {
      key: 'action',
      header: '',
      width: '20%',
      cell: (f) => {
        const s = stageOf(f);
        return (
          <span className="flex justify-end">
            <Button size="sm" variant={s === 'todo' ? 'primary' : 'secondary'} iconRight={ArrowRight} onClick={(e) => (e.stopPropagation(), open(f))}>
              {s === 'todo' ? 'Fix' : s === 'in_progress' ? 'Continue' : s === 'waiting_scan' ? 'View plan' : f.fix_plan ? 'Before / after' : 'View'}
            </Button>
          </span>
        );
      },
    },
  ];

  const filtered = Boolean(stage || severity || q || identityClass);
  return (
    <Panel flush className="overflow-hidden">
      <RecordBar
        trailing={
          <TableToolbar>
            <RefreshButton onRefresh={query.refetch} refreshing={query.isRefreshing} label="Refresh findings" />
          </TableToolbar>
        }
      >
        <SegmentedControl
          label="Which identities"
          value={identityClass}
          onChange={(value) => set({ class: value, page: '' })}
          options={[
            { value: '', label: 'All' },
            { value: 'HI', label: 'Human', title: 'Findings on people' },
            { value: 'NHI', label: 'Non-human', title: 'Findings on workloads, keys and services' },
          ]}
        />
        <SearchInput size="sm" value={draft} onChange={setDraft} placeholder="Search identity, rule or title…" className="w-full min-w-0 sm:w-72" aria-label="Search findings" />
        <Select
          size="sm"
          aria-label="Severity"
          className="w-40"
          value={severity}
          onChange={(e) => set({ severity: e.target.value, page: '' })}
          placeholder="Any severity"
          options={SEVERITIES.map((s) => ({ value: s, label: s }))}
        />
        <ResultCount shown={formatNumber(query.data?.findings.length ?? 0)} total={formatNumber(query.data?.total ?? 0)} unit="findings" filtered={filtered} loading={query.isLoading && !query.data} />
      </RecordBar>
      {query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <DataGrid
          caption="Findings to fix"
          columns={columns}
          rows={query.data?.findings ?? []}
          rowKey={(f) => f.finding_id}
          loading={query.isLoading && !query.data}
          refreshing={query.isRefreshing}
          onRowClick={open}
          emptyState={
            filtered ? (
              <EmptyState
                icon={SearchX}
                title="No finding matches"
                action={
                  <Button size="sm" variant="secondary" onClick={() => (setDraft(''), set({ stage: '', severity: '', q: '', page: '' }))}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState icon={ShieldCheck} tone="positive" title="Nothing to fix" description="No open finding right now. New ones appear after each posture scan." />
            )
          }
        />
      )}
      {(query.data?.total ?? 0) > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={query.data.total} unit="findings" pageSizes={[25]} onPageChange={(p) => set({ page: p === 1 ? '' : String(p) })} />
      )}
    </Panel>
  );
}

const PLAN_TABS = [
  { value: 'READY', label: 'To do' },
  { value: 'DRAFT', label: 'Needs input' },
  { value: 'MANUALLY_DONE', label: 'Waiting for the scan' },
  { value: 'RESOLVED', label: 'Fixed' },
  { value: '', label: 'All' },
];
const ONE_CLICK_TABS = [
  { value: 'READY', label: 'Ready to run' },
  { value: 'DRAFT', label: 'Needs input' },
  { value: 'PENDING_APPROVAL', label: 'Waiting for approval' },
  { value: 'EXECUTING', label: 'Running' },
  { value: 'VERIFIED', label: 'Fixed in AWS' },
  { value: 'FAILED', label: 'Failed' },
  { value: '', label: 'All' },
];

function PlansTab({ params, set, oneClick }) {
  const navigate = useNavigate();
  const status = params.has('status') ? params.get('status') : 'READY';
  const mode = oneClick && ['GUIDED', 'ONE_CLICK'].includes(params.get('mode')) ? params.get('mode') : oneClick ? '' : 'GUIDED';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = 20;
  const catalog = useQuery(() => fetchActions().catch(() => []), []);
  const query = useQuery((signal) => fetchPlans({ mode, status }, { page, pageSize }, signal), [mode, status, page]);
  const tabs = mode === 'ONE_CLICK' ? ONE_CLICK_TABS : PLAN_TABS;
  const columns = [
    {
      key: 'status',
      header: 'Status',
      width: '22%',
      cell: (p) => (
        <span className="flex flex-col items-start gap-1">
          <PlanStatusTag status={p.status} mode={p.mode} />
          {oneClick && <span className="text-[11.5px] text-ink-3">{MODE_LABEL[p.mode] ?? p.mode}</span>}
        </span>
      ),
    },
    {
      key: 'fix',
      header: 'Fix',
      primary: true,
      width: '30%',
      cell: (p) => <span className="block truncate text-[13px] font-medium text-ink">{p.actionType === 'manual_fix' ? 'Manual fix' : fixName(p.actionType, catalog.data)}</span>,
    },
    {
      key: 'target',
      header: 'Target',
      width: '20%',
      cell: (p) => (
        <span className="block min-w-0">
          <span className="block truncate font-mono text-[12px] text-ink-2" title={p.targetArn}>{targetLabel(p.targetArn)}</span>
          <span className="block text-[11.5px] text-ink-3">{p.accountId}</span>
        </span>
      ),
    },
    {
      key: 'made',
      header: 'Made',
      width: '28%',
      priority: 'wide',
      cell: (p) => (
        <span className="block min-w-0 text-[12.5px]">
          <span className="block truncate text-ink-2">{p.createdBy || 'unknown'}</span>
          <span className="block text-ink-3">{formatRelative(p.createdAt)}</span>
        </span>
      ),
    },
  ];
  return (
    <Panel flush className="overflow-hidden">
      <RecordBar
        trailing={
          <TableToolbar>
            <RefreshButton onRefresh={query.refetch} refreshing={query.isRefreshing} label="Refresh plans" />
          </TableToolbar>
        }
      >
        {oneClick && (
          <SegmentedControl
            label="How the plan fixes"
            options={[
              { value: '', label: 'All' },
              { value: 'ONE_CLICK', label: 'One-click' },
              { value: 'GUIDED', label: 'Guided' },
            ]}
            value={mode}
            onChange={(v) => set({ mode: v, status: null, page: '' })}
          />
        )}
        <SegmentedControl label="Plan status" options={tabs} value={tabs.some((t) => t.value === status) ? status : ''} onChange={(v) => set({ status: v === 'READY' ? null : v, page: '' })} />
        <ResultCount shown={formatNumber(query.data?.plans.length ?? 0)} total={formatNumber(query.data?.total ?? 0)} unit="plans" loading={query.isLoading && !query.data} />
      </RecordBar>
      {query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <DataGrid
          caption="Plans"
          columns={columns}
          rows={query.data?.plans ?? []}
          rowKey={(p) => p.id}
          loading={query.isLoading && !query.data}
          refreshing={query.isRefreshing}
          onRowClick={(p) => navigate(`/remediation/plans/${encodeURIComponent(p.id)}`)}
          emptyState={<EmptyState icon={ListTodo} title="No plan here" description="A plan is made when someone starts a fix from a finding. These numbers count plans, not findings." />}
        />
      )}
      {(query.data?.total ?? 0) > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={query.data.total} unit="plans" pageSizes={[20]} onPageChange={(p) => set({ page: p === 1 ? '' : String(p) })} />
      )}
    </Panel>
  );
}

/** Plans waiting for an approver. Approve or reject on the plan page, after seeing the change. */
function ApprovalsTab() {
  const navigate = useNavigate();
  const { can } = useAccess();
  const { user } = useAuth();
  const { notify } = useToast();
  const catalog = useQuery(() => fetchActions().catch(() => []), []);
  const query = useQuery((signal) => fetchPlans({ status: 'PENDING_APPROVAL' }, { page: 1, pageSize: 100 }, signal), []);
  const [picked, setPicked] = useState(() => new Set());
  const [dialog, setDialog] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const plans = query.data?.plans ?? [];
  const approver = can('remediation.approve');
  /* The requester cannot approve their own plan (the backend refuses it too). */
  const mayPick = (p) => approver && !isCreator(p, user);
  const pickable = plans.filter(mayPick);
  const chosen = plans.filter((p) => picked.has(p.id) && mayPick(p));
  const toggle = (id) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const approveAll = async () => {
    setBusy(true);
    const errors = [];
    await pool(chosen, 3, (p) => approvePlan(p.id, note.trim()), (i, r) => r.error && errors.push(r.error?.message || 'Not approved'));
    setBusy(false);
    setDialog(false);
    setNote('');
    setPicked(new Set());
    const done = chosen.length - errors.length;
    notify({
      variant: errors.length ? 'error' : 'success',
      title: `${done} approved`,
      description: errors.length ? groupErrors(errors).map((e) => `${e.count} × ${e.message}`).join(' ') : chosen.some((p) => p.batchId) ? 'Fixes in a batch start when the batch is started; the others start by themselves.' : 'The fixes start by themselves.',
    });
    query.refetch();
  };

  const columns = [
    approver && {
      key: 'pick',
      header: '',
      width: '6%',
      cell: (p) => (
        <span className="flex justify-center" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            className="size-4 accent-[var(--t-brand)]"
            aria-label={`Choose ${targetLabel(p.targetArn)}`}
            title={mayPick(p) ? undefined : 'You made this plan, so someone else must approve it.'}
            disabled={!mayPick(p)}
            checked={picked.has(p.id) && mayPick(p)}
            onChange={() => toggle(p.id)}
          />
        </span>
      ),
    },
    {
      key: 'fix',
      header: 'Fix',
      primary: true,
      width: approver ? '34%' : '40%',
      cell: (p) => {
        const ev = evidence(p);
        const fact = ev.facts.find((x) => x.tone === 'medium') ?? ev.facts[0];
        return (
          <span className="block min-w-0">
            <span className="block truncate text-[13px] font-semibold text-ink">{fixName(p.actionType, catalog.data)}</span>
            <span className="block truncate font-mono text-[11.5px] text-ink-3" title={p.targetArn}>
              {targetLabel(p.targetArn)} · {p.accountId}
            </span>
            {(fact || ev.counts) && <span className={cn('block truncate text-[11.5px]', fact?.tone === 'medium' ? 'text-medium' : 'text-ink-3')}>{fact?.text ?? ev.counts}</span>}
          </span>
        );
      },
    },
    { key: 'risk', header: 'Risk', width: '12%', cell: (p) => <Tag size="sm" tone={p.riskLevel === 'HIGH' || p.riskLevel === 'CRITICAL' ? 'high' : 'neutral'}>{p.riskLevel ? p.riskLevel.toLowerCase() : '-'}</Tag> },
    {
      key: 'by',
      header: 'Asked by',
      width: '28%',
      cell: (p) => (
        <span className="block min-w-0 text-[12.5px]">
          <span className="block truncate text-ink-2">{p.byEngine ? 'Automatic remediation' : p.createdBy || 'unknown'}</span>
          <span className="block text-ink-3">
            {formatRelative(p.updatedAt || p.createdAt)}
            {p.validUntil ? ` · expires ${formatRelative(p.validUntil)}` : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'go',
      header: '',
      width: '20%',
      cell: (p) => (
        <span className="flex justify-end">
          <Button size="sm" variant="secondary" iconRight={ArrowRight} onClick={(e) => (e.stopPropagation(), navigate(`/remediation/plans/${encodeURIComponent(p.id)}`))}>
            Review
          </Button>
        </span>
      ),
    },
  ].filter(Boolean);
  return (
    <Panel flush className="overflow-hidden">
      <RecordBar
        trailing={
          <TableToolbar>
            {approver && pickable.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => setPicked(chosen.length === pickable.length ? new Set() : new Set(pickable.map((p) => p.id)))}>
                {chosen.length === pickable.length ? 'Clear' : `Choose all ${pickable.length}`}
              </Button>
            )}
            {approver && (
              <Button size="sm" variant="primary" icon={ThumbsUp} disabled={!chosen.length} onClick={() => setDialog(true)}>
                Approve {chosen.length || ''}
              </Button>
            )}
            <RefreshButton onRefresh={query.refetch} refreshing={query.isRefreshing} label="Refresh approvals" />
          </TableToolbar>
        }
      >
        <p className="text-[12.5px] text-ink-3">
          {approver ? 'Open a plan to see the exact change, or tick several to approve together. You cannot approve your own plans.' : 'Approvers (operators and admins) decide these. You can follow them here.'}
        </p>
      </RecordBar>
      {query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <DataGrid
          caption="Plans waiting for approval"
          columns={columns}
          rows={plans}
          rowKey={(p) => p.id}
          loading={query.isLoading && !query.data}
          refreshing={query.isRefreshing}
          onRowClick={(p) => navigate(`/remediation/plans/${encodeURIComponent(p.id)}`)}
          emptyState={<EmptyState icon={Inbox} tone="positive" title="Nothing waits for approval" description="Risky One-click fixes, and any fix on a Critical finding, wait here for an approver." />}
        />
      )}
      <Modal
        open={dialog}
        onClose={() => !busy && setDialog(false)}
        icon={ThumbsUp}
        title={`Approve ${chosen.length} fix${chosen.length === 1 ? '' : 'es'}?`}
        description="Each one then changes AWS: by itself, or when its batch is started. To reject, open the plan."
        footer={
          <>
            <Button onClick={() => setDialog(false)} disabled={busy}>
              Back
            </Button>
            <Button variant="primary" loading={busy} onClick={approveAll}>
              Approve {chosen.length}
            </Button>
          </>
        }
      >
        <ul className="mb-3 flex max-h-48 flex-col gap-1 overflow-y-auto text-[12.5px]">
          {chosen.map((p) => {
            const warn = evidence(p).facts.find((x) => x.tone === 'medium');
            return (
              <li key={p.id} className="min-w-0">
                <span className="font-medium text-ink">{fixName(p.actionType, catalog.data)}</span> <span className="font-mono text-ink-3">{targetLabel(p.targetArn)}</span>
                {warn && <span className="block text-medium">{warn.text}</span>}
              </li>
            );
          })}
        </ul>
        <label className="text-[12.5px] text-ink-3" htmlFor="bulk-approve-note">
          Comment for all (optional)
        </label>
        <Textarea id="bulk-approve-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </Panel>
  );
}

export default function RemediationPage() {
  const [params, setParams] = useSearchParams();
  const { can } = useAccess();
  const oneClickState = useOneClick();
  const oneClickOn = oneClickState === true;
  const tabs = oneClickOn ? ['findings', 'plans', 'approvals', 'setup'] : ['findings', 'plans'];
  /* Until the switch is known, a link to a One-click tab waits instead of falling back to findings. */
  const waiting = oneClickState === undefined && ['approvals', 'setup'].includes(params.get('tab'));
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'findings';
  const approvals = useQuery((signal) => (oneClickOn ? fetchPlans({ status: 'PENDING_APPROVAL' }, { page: 1, pageSize: 1 }, signal) : Promise.resolve(null)), [oneClickOn]);
  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || v === undefined) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };
  /* The summary arrives with every findings page; kept here for the cards. */
  const [summary, setSummary] = useState(null);
  const firstSummary = useQuery((signal) => fetchFindingsToFix({}, { page: 1, pageSize: 1 }, signal), []);
  const shown = summary ?? firstSummary.data?.summary ?? null;
  const summaryQuery = useMemo(() => ({ set: setSummary }), []);

  /* Older links opened a plan with ?plan=<id>. */
  const legacyPlan = params.get('plan');
  if (legacyPlan) return <Navigate to={`/remediation/plans/${encodeURIComponent(legacyPlan)}`} replace />;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Remediation"
        lede={
          oneClickOn
            ? 'Fix what Posture found: One-click makes the change in AWS for you after you review it, Guided gives you the exact steps. The next scan confirms each fix.'
            : 'Fix what Posture found, by hand in AWS with exact steps. Mark a plan done when you have made the change; the next scan confirms it. Nothing is changed in AWS from here.'
        }
        tabs={
          <Tabs
            tabs={[
              { value: 'findings', label: 'Findings to fix', count: shown?.open },
              { value: 'plans', label: 'Plans' },
              ...(oneClickOn
                ? [
                    { value: 'approvals', label: 'Approvals', count: approvals.data?.total || undefined },
                    { value: 'setup', label: 'One-click setup' },
                  ]
                : []),
            ]}
            value={tab}
            onChange={(v) => setParams(v === 'findings' ? {} : { tab: v }, { replace: true })}
          />
        }
      />
      {waiting || tab === 'approvals' || tab === 'setup' ? null : firstSummary.isError && !shown ? (
        <ErrorState error={firstSummary.error} onRetry={firstSummary.refetch} />
      ) : (
        <Journey
          summary={shown}
          active={tab === 'findings' ? params.get('stage') || '' : ''}
          onPick={(stage) => setParams(stage ? { stage } : {}, { replace: true })}
        />
      )}
      {!waiting && tab === 'findings' && <FindingsTab params={params} set={set} summaryQuery={summaryQuery} />}
      {tab === 'plans' && <PlansTab params={params} set={set} oneClick={oneClickOn} />}
      {tab === 'approvals' && <ApprovalsTab />}
      {tab === 'setup' && <OneClickSetup canEdit={can('remediation.settings')} openAccount={params.get('account') || ''} onOpenAccount={(id) => set({ account: id || null })} />}
      <p className="text-[12px] text-ink-3">
        Start from a finding: <b className="font-medium text-ink-2">Fix</b> shows what is wrong and how to fix it, by{' '}
        {oneClickOn ? 'One-click or by the guided steps' : 'the guided steps'}. Findings also open from{' '}
        <Link to="/posture" className="font-medium text-brand hover:underline">
          Posture
        </Link>
        .
      </p>
    </div>
  );
}
