import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, ClipboardCopy, Hand, Info, Lock, Settings2, Wand2 } from 'lucide-react';
import { createPlan, fetchFindingFix, fetchFindingPlans } from '../../lib/api/remediation';
import { useQuery } from '../../lib/hooks';
import { useAccess } from '../../app/useAccess';
import { formatRelative } from '../../lib/format';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Field, Input, Select, Textarea } from '../../ui/Field';
import { Panel, PanelHeader, SectionLabel } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { FactRow, PlanStatusTag, RiskTag, SeverityTag, StepList } from './parts';
import { useOneClick } from './useOneClick';
import { FixSimilar } from './BulkFix';
import { Journey } from './OneClickPlan';
import { PlanError, TargetArnForm } from './NeedsInput';
import { mergeParams, planErrorOf } from './oneClick';
import { loadUserParams, saveUserParams } from './userParams';

const OIDC_RULES = new Set(['STS-01', 'STS-04', 'EKS-04']);
const ARN = /^arn:aws:iam::\d{12}:\S+$/;
const lines = (text) =>
  String(text ?? '')
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

/* What a fix needs from the person before a plan can be made (guide §5). */
function inputKind(fix, ruleId) {
  if (!fix || fix.manual) return null;
  if (fix.action_type === 'rewrite_trust') return OIDC_RULES.has(ruleId) ? 'oidc' : 'trust';
  if (fix.action_type === 'update_key_policy') return 'key';
  return null;
}

function ParamsForm({ kind, accountId, value, onChange, errors }) {
  const [more, setMore] = useState(false);
  if (kind === 'oidc') {
    return (
      <div className="flex flex-col gap-3">
        <Field label="OIDC subject the workload uses" htmlFor="p-sub" error={errors.oidc_sub} hint="For example repo:my-org/my-repo:ref:refs/heads/main">
          <Input id="p-sub" value={value.oidc_sub ?? ''} onChange={(e) => onChange({ ...value, oidc_sub: e.target.value })} />
        </Field>
        <Field label="Audience" htmlFor="p-aud" hint="Usually sts.amazonaws.com">
          <Input id="p-aud" value={value.oidc_aud ?? 'sts.amazonaws.com'} onChange={(e) => onChange({ ...value, oidc_aud: e.target.value })} />
        </Field>
      </div>
    );
  }
  if (kind === 'key') {
    return (
      <Field label="Principals to remove from the key policy" htmlFor="p-rm" error={errors.remove_principals} hint="One ARN per line">
        <Textarea id="p-rm" rows={3} className="font-mono text-[12px]" value={value.remove_principals ?? ''} onChange={(e) => onChange({ ...value, remove_principals: e.target.value })} />
      </Field>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Who may assume the role"
        htmlFor="p-keep"
        error={errors.keep_principals}
        hint={`One ARN per line. Your own account is filled in: arn:aws:iam::${accountId || '<account>'}:root`}
      >
        <Textarea id="p-keep" rows={3} className="font-mono text-[12px]" value={value.keep_principals ?? ''} onChange={(e) => onChange({ ...value, keep_principals: e.target.value })} />
      </Field>
      <button type="button" className="self-start text-[12.5px] font-medium text-brand hover:underline" onClick={() => setMore((m) => !m)}>
        {more ? 'Fewer options' : 'Add an ExternalId or AWS Organization'}
      </button>
      {more && (
        <>
          <Field label="ExternalId (optional)" htmlFor="p-ext" hint="Alone it does not fix a role any account can assume">
            <Input id="p-ext" value={value.external_id ?? ''} onChange={(e) => onChange({ ...value, external_id: e.target.value })} />
          </Field>
          <Field label="AWS Organization id (optional)" htmlFor="p-org" error={errors.org_id}>
            <Input id="p-org" placeholder="o-xxxxxxxxxx" value={value.org_id ?? ''} onChange={(e) => onChange({ ...value, org_id: e.target.value })} />
          </Field>
        </>
      )}
    </div>
  );
}

/* Turn the form into `params`, or field errors. */
function toParams(kind, value) {
  const errors = {};
  const params = {};
  if (kind === 'trust') {
    const keep = lines(value.keep_principals);
    const bad = keep.find((a) => !ARN.test(a));
    if (bad) errors.keep_principals = `Not an IAM ARN: ${bad}`;
    if (keep.length) params.keep_principals = keep;
    if (value.external_id?.trim()) params.external_id = value.external_id.trim();
    if (value.org_id?.trim()) {
      if (!/^o-[a-z0-9]{10,32}$/.test(value.org_id.trim())) errors.org_id = 'An Organization id looks like o-a1b2c3d4e5';
      else params.org_id = value.org_id.trim();
    }
    if (!keep.length && !params.org_id) errors.keep_principals = 'Name at least one principal (or an Organization).';
  } else if (kind === 'oidc') {
    if (!value.oidc_sub?.trim()) errors.oidc_sub = 'The subject is needed.';
    else params.oidc_sub = value.oidc_sub.trim();
    params.oidc_aud = (value.oidc_aud ?? 'sts.amazonaws.com').trim() || 'sts.amazonaws.com';
  } else if (kind === 'key') {
    const rm = lines(value.remove_principals);
    const bad = rm.find((a) => !ARN.test(a));
    if (!rm.length) errors.remove_principals = 'Name at least one principal.';
    else if (bad) errors.remove_principals = `Not an IAM ARN: ${bad}`;
    else params.remove_principals = rm;
  }
  return { params, errors };
}

function ModeOption({ icon: Icon, title, text, selected, disabled, reason, badge, onSelect }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full gap-3 rounded-[var(--radius-control)] border p-3 text-left transition-colors',
        selected ? 'border-brand bg-info-soft/60 ring-2 ring-brand/15' : 'border-line hover:border-line-strong',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', selected ? 'bg-brand text-white' : 'bg-surface-3 text-ink-3')}>
        {disabled ? <Lock aria-hidden="true" className="size-4" /> : <Icon aria-hidden="true" className="size-4" />}
      </span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-ink">
          {title}
          {badge && !disabled && <Tag size="sm" tone="brand">{badge}</Tag>}
        </span>
        <span className="block text-[12px] leading-relaxed text-ink-3">{disabled ? reason : text}</span>
      </span>
    </button>
  );
}

/** One-click plan statuses the finding page resumes: every step from Plan to Verified. */
const RESUME_STATUSES = ['DRAFT', 'WAITING_EXTERNAL', 'READY', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'EXECUTING', 'EXECUTED', 'VERIFIED', 'RESOLVED'];

export default function FindingFixPage() {
  const { findingId } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { can } = useAccess();
  const fixQuery = useQuery((signal) => fetchFindingFix(findingId, signal), [findingId]);
  const plansQuery = useQuery((signal) => fetchFindingPlans(findingId, signal).catch(() => []), [findingId]);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [modeChoice, setModeChoice] = useState(null);
  const [actionType, setActionType] = useState(() => loadUserParams(findingId).actionType);
  const [settings, setSettings] = useState({ granularity: false, prune: false, newName: '', hop: '', session: '' });
  const [settingsError, setSettingsError] = useState('');
  const [planErr, setPlanErr] = useState(null);
  const [noOneClick, setNoOneClick] = useState('');
  const oneClickOn = useOneClick() === true;

  const d = fixQuery.data;
  const fix = d?.fix ?? null;
  const kind = inputKind(fix, d?.rule_id);
  const formValue = form ?? (kind === 'trust' ? { keep_principals: d?.account_id ? `arn:aws:iam::${d.account_id}:root` : '' } : {});
  const openPlan = useMemo(
    () => (plansQuery.data ?? []).find((p) => p.mode === 'GUIDED' && ['READY', 'DRAFT', 'WAITING_EXTERNAL'].includes(p.status)),
    [plansQuery.data],
  );
  const donePlan = useMemo(() => (plansQuery.data ?? []).find((p) => p.mode === 'GUIDED' && p.status === 'MANUALLY_DONE'), [plansQuery.data]);
  /* The finding's newest One-click plan, when it is still going or has run: reopening the
     finding shows where that fix is instead of offering a new one. A newer failed, cancelled,
     rolled back or replaced plan means the finding can be fixed again. */
  const lastOneClick = useMemo(
    () => (plansQuery.data ?? []).filter((p) => p.mode === 'ONE_CLICK').sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))[0],
    [plansQuery.data],
  );

  if (fixQuery.isError && !d) return <ErrorState error={fixQuery.error} onRetry={fixQuery.refetch} />;
  if (!d || plansQuery.data === undefined) {
    return (
      <Panel>
        <DetailSkeleton rows={8} />
      </Panel>
    );
  }

  const guided = d.modes?.guided ?? {};
  const oneClick = d.modes?.one_click ?? {};
  const canWrite = can('remediation.plan');
  const mode = oneClickOn && !noOneClick ? (modeChoice ?? (oneClick.available ? 'ONE_CLICK' : 'GUIDED')) : 'GUIDED';
  const pending = oneClick.pending_plan;
  const resume =
    (pending && ((plansQuery.data ?? []).find((p) => p.id === pending.plan_id) ?? { id: pending.plan_id, status: pending.status, requiredApprovals: oneClick.approval_required ? 1 : 0, createdBy: pending.created_by, byEngine: pending.by_engine })) ||
    (lastOneClick && RESUME_STATUSES.includes(lastOneClick.status) ? lastOneClick : null);
  /* The account is not set up for One-click: an admin can do it from here. */
  const setupFix = oneClickOn && !oneClick.available && fix && !fix.manual && /account|role|set up|enabled|allowed/i.test(oneClick.reason || '') && d.account_id;

  const fixes = fix ? [fix.action_type, ...(d.other_fixes ?? []).map((o) => o.action_type)] : [];
  /* Fact 1: always send the fix on screen, the default one too. */
  const chosen = fixes.includes(actionType) ? actionType : (fix?.action_type ?? '');

  /* §7: settings for the first plan, sent in its params (a ready plan starts at once). */
  const settingsParams = () => {
    const p = {};
    if (['scope_policy', 'replace_managed_policy'].includes(chosen)) {
      if (settings.granularity) p.granularity = 'action';
      if (settings.prune) p.prune_unused = true;
    }
    if (chosen === 'replace_managed_policy' && settings.newName.trim()) p.new_policy_name = settings.newName.trim();
    if (chosen === 'enforce_imds' && settings.hop.trim()) {
      const n = Number(settings.hop);
      if (!Number.isInteger(n) || n < 1 || n > 64) return { error: 'The hop limit is a whole number from 1 to 64.' };
      p.hop_limit = n;
    }
    if (chosen === 'set_session_duration' && settings.session.trim()) {
      const n = Number(settings.session);
      if (!Number.isInteger(n) || n < 3600 || n > 43200) return { error: 'The maximum session is 3600 to 43200 seconds.' };
      p.new_max_session = n;
    }
    return { params: p };
  };

  /* The first One-click plan: a new start, so the values typed for an earlier plan are dropped. */
  const fixForMe = async (params) => {
    if (!params) {
      const r = settingsParams();
      setSettingsError(r.error ?? '');
      if (r.error) return;
      params = r.params;
    }
    setBusy(true);
    setPlanErr(null);
    saveUserParams(findingId, chosen, params);
    try {
      const { plan, existing, message } = await createPlan({ findingIds: [findingId], mode: 'ONE_CLICK', actionType: chosen, params });
      const s = plan.status;
      notify(
        existing
          ? { variant: 'info', title: 'A fix is already in progress', description: message }
          : s === 'DRAFT'
            ? { variant: 'info', title: 'One more step', description: 'The fix needs something from you before it can run.' }
            : s === 'PENDING_APPROVAL'
              ? { variant: 'success', title: 'Sent for approval', description: 'It runs by itself once someone approves it.' }
              : ['APPROVED', 'SCHEDULED', 'EXECUTING'].includes(s)
                ? { variant: 'success', title: 'Fix in progress', description: 'No approval is needed: it is running in AWS.' }
                : s === 'WAITING_EXTERNAL'
                  ? { variant: 'info', title: 'Confirm the External ID', description: 'Give it to whoever assumes the role, then confirm.' }
                  : { variant: 'info', title: 'Plan ready', description: 'It was not sent on its own: send it from the plan.' },
      );
      navigate(`/remediation/plans/${encodeURIComponent(plan.id)}`);
    } catch (error) {
      setBusy(false);
      const e = { ...planErrorOf(error), message: error?.message, params };
      if (e.kind === 'wrong-fix') {
        setActionType('');
        fixQuery.refetch();
      }
      if (e.kind === 'guided') {
        setNoOneClick(error?.message || 'No automatic fix is defined for this rule.');
        setModeChoice('GUIDED');
      }
      setPlanErr(e);
    }
  };

  const start = async () => {
    if (mode === 'ONE_CLICK') return fixForMe();
    setPlanErr(null);
    const { params, errors: errs } = kind ? toParams(kind, formValue) : { params: {}, errors: {} };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const { plan } = await createPlan({ findingIds: [findingId], mode: 'GUIDED', params });
      notify(
        plan.status === 'DRAFT'
          ? { variant: 'error', title: 'Plan made, but it needs input', description: plan.statusReason || 'Check the plan page.' }
          : { variant: 'success', title: 'Guided plan ready', description: 'Follow the steps, then mark it done.' },
      );
      navigate(`/remediation/plans/${encodeURIComponent(plan.id)}`);
    } catch (error) {
      setBusy(false);
      if (error?.field) setErrors({ [error.field]: error.message });
      notify({ variant: 'error', title: 'Could not start the fix', description: error?.message });
    }
  };

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(d.summary_text || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard refused */
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={d.title || d.rule_name}
        lede={
          <span className="flex flex-wrap items-center gap-1.5">
            <SeverityTag severity={d.severity} />
            <Tag size="sm">{d.status === 'OPEN' ? 'Open' : String(d.status).toLowerCase()}</Tag>
            {fix?.manual && <Tag size="sm" tone="brand">Manual fix</Tag>}
          </span>
        }
        actions={
          <Button variant="secondary" as={Link} to="/remediation" icon={ArrowLeft}>
            Remediation
          </Button>
        }
      />

      <Panel>
        <FactRow
          items={[
            { label: 'Rule', value: `${d.rule_id} · ${d.rule_name}` },
            { label: 'Identity', value: `${d.identity_name}${d.identity_type ? ` (${String(d.identity_type).replace(/_/g, ' ').toLowerCase()})` : ''}` },
            d.account_id && { label: 'AWS account', value: d.account_id, copy: d.account_id },
            d.resource && { label: 'Resource', value: d.resource, copy: d.resource },
          ]}
        />
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel>
            <PanelHeader title="What is wrong" icon={AlertTriangle} />
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{d.description}</p>
            {d.why_it_matters && d.why_it_matters.trim() !== '-' && (
              <p className="mt-3 rounded-[var(--radius-control)] border border-high/25 bg-high-soft px-3.5 py-2.5 text-[13px] text-ink-2">
                <b className="font-semibold text-ink">Why it matters: </b>
                {d.why_it_matters}
              </p>
            )}
            {d.how_to_fix && (
              <>
                <SectionLabel className="mt-4">How to fix</SectionLabel>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink">{d.how_to_fix}</p>
              </>
            )}
          </Panel>

          {fix ? (
            <Panel prominence="lead">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <SectionLabel>The fix</SectionLabel>
                  <h2 className="mt-1 text-[17px] font-bold text-ink">{fix.title}</h2>
                  <p className="mt-1 max-w-2xl text-[13px] text-ink-2">{fix.description}</p>
                </div>
                <span className="flex flex-wrap gap-1.5">
                  <RiskTag risk={fix.risk_level} />
                  {!fix.manual && <Tag size="sm">{fix.reversible ? 'Can be undone' : 'Cannot be undone'}</Tag>}
                </span>
              </div>
              {fix.manual && (
                <p className="mt-3 flex gap-2 rounded-[var(--radius-control)] bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-ink-2">
                  <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
                  No automatic fix exists for this rule. Follow the steps by hand.
                </p>
              )}
              <div className="mt-5">
                <SectionLabel className="mb-3">Steps {fix.manual ? '' : mode === 'ONE_CLICK' ? '(if you do it by hand)' : '(preview: the plan adds the exact file to paste)'}</SectionLabel>
                <StepList steps={fix.steps} />
              </div>
            </Panel>
          ) : (
            <Panel>
              <p className="text-[13px] text-ink-2">{guided.reason || 'No fix is recorded for this rule yet.'}</p>
            </Panel>
          )}
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-20">
          <Panel prominence="lead">
            <PanelHeader
              title="Fix it"
              subtitle={mode === 'ONE_CLICK' ? 'The platform makes the change in AWS for you, after you review it.' : 'You apply the steps in AWS, then mark the plan done.'}
            />
            {resume ? (
              <div className="mt-4 flex flex-col gap-3">
                <p className="text-[13px] text-ink-2">
                  {['VERIFIED', 'RESOLVED'].includes(resume.status)
                    ? 'Fixed with One-click and verified.'
                    : resume.status === 'EXECUTED'
                      ? 'Changed in AWS with One-click; it is being verified.'
                      : `A fix is already in progress${resume.byEngine ? ', made by automatic remediation' : resume.createdBy ? `, made by ${resume.createdBy}` : ''}.`}
                </p>
                <PlanStatusTag status={resume.status} mode="ONE_CLICK" />
                <Journey plan={resume} compact />
                <Button variant="primary" iconRight={ArrowRight} as={Link} to={`/remediation/plans/${encodeURIComponent(resume.id)}`}>
                  Open the fix
                </Button>
              </div>
            ) : openPlan ? (
              <div className="mt-4 flex flex-col gap-3">
                <p className="text-[13px] text-ink-2">
                  A guided plan already exists, made by {openPlan.createdBy || 'someone'} {formatRelative(openPlan.createdAt)}.
                </p>
                <PlanStatusTag status={openPlan.status} />
                <Button variant="primary" iconRight={ArrowRight} as={Link} to={`/remediation/plans/${encodeURIComponent(openPlan.id)}`}>
                  Continue the plan
                </Button>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                <div role="radiogroup" aria-label="How to fix" className="flex flex-col gap-2">
                  {oneClickOn && (
                    <ModeOption
                      icon={Wand2}
                      title="One-click: fix it for me"
                      text={oneClick.flow}
                      badge={oneClick.approval_required ? 'Approval needed' : 'Runs right away'}
                      selected={mode === 'ONE_CLICK'}
                      disabled={!oneClick.available || Boolean(noOneClick)}
                      reason={noOneClick || oneClick.reason || 'Not available for this finding.'}
                      onSelect={() => setModeChoice('ONE_CLICK')}
                    />
                  )}
                  <ModeOption icon={Hand} title="Guided: do it yourself in AWS" text={guided.flow} selected={mode === 'GUIDED'} disabled={!guided.available} reason={guided.reason} onSelect={() => setModeChoice('GUIDED')} />
                </div>
                {setupFix && can('remediation.settings') && (
                  <Button variant="secondary" size="sm" icon={Settings2} as={Link} to={`/remediation?tab=setup&account=${encodeURIComponent(d.account_id)}`}>
                    Set up One-click for {d.account_id}
                  </Button>
                )}
                {mode === 'ONE_CLICK' && (d.other_fixes?.length ?? 0) > 0 && (
                  <Field label="Which fix" htmlFor="oc-action" hint="Other fixes the platform can apply for this rule.">
                    <Select
                      id="oc-action"
                      value={chosen}
                      onChange={(e) => setActionType(e.target.value === fix?.action_type ? '' : e.target.value)}
                      options={[{ value: fix.action_type, label: `${fix.title} (recommended)` }, ...d.other_fixes.map((o) => ({ value: o.action_type, label: o.title }))]}
                    />
                  </Field>
                )}
                {donePlan && (
                  <p className="rounded-[var(--radius-control)] bg-surface-2 px-3 py-2 text-[12.5px] text-ink-2">
                    Marked done {formatRelative(donePlan.updatedAt)}; the next scan confirms it.{' '}
                    <Link className="font-medium text-brand hover:underline" to={`/remediation/plans/${encodeURIComponent(donePlan.id)}`}>
                      See the plan
                    </Link>
                  </p>
                )}
                {mode === 'GUIDED' && guided.available && kind && (
                  <div className="border-t border-line pt-3">
                    <SectionLabel className="mb-2">The fix needs your input</SectionLabel>
                    <ParamsForm kind={kind} accountId={d.account_id} value={formValue} onChange={setForm} errors={errors} />
                  </div>
                )}
                {mode === 'ONE_CLICK' && oneClick.available && ['scope_policy', 'replace_managed_policy', 'enforce_imds', 'set_session_duration'].includes(chosen) && (
                  <details className="text-[12.5px]">
                    <summary className="cursor-pointer font-medium text-brand">Advanced</summary>
                    <div className="mt-2 flex flex-col gap-2">
                      {['scope_policy', 'replace_managed_policy'].includes(chosen) && (
                        <>
                          <label className="flex items-start gap-2">
                            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" checked={settings.granularity} onChange={(e) => setSettings({ ...settings, granularity: e.target.checked })} />
                            Measure use per action, not per service
                          </label>
                          <label className="flex items-start gap-2">
                            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" checked={settings.prune} onChange={(e) => setSettings({ ...settings, prune: e.target.checked })} />
                            Also remove named actions that were not used
                          </label>
                        </>
                      )}
                      {chosen === 'replace_managed_policy' && (
                        <Field label="Name of the new policy" htmlFor="oc-newname" hint="Empty: ISPM-<role>-scoped">
                          <Input id="oc-newname" value={settings.newName} onChange={(e) => setSettings({ ...settings, newName: e.target.value })} />
                        </Field>
                      )}
                      {chosen === 'enforce_imds' && (
                        <Field label="Hop limit" htmlFor="oc-hop" hint="Use 2 for EKS or Kubernetes nodes. Empty: keep the default.">
                          <Input id="oc-hop" type="number" min={1} max={64} value={settings.hop} onChange={(e) => setSettings({ ...settings, hop: e.target.value })} />
                        </Field>
                      )}
                      {chosen === 'set_session_duration' && (
                        <Field label="Maximum session, in seconds" htmlFor="oc-session" hint="3600 to 43200. Empty: the default.">
                          <Input id="oc-session" type="number" min={3600} max={43200} value={settings.session} onChange={(e) => setSettings({ ...settings, session: e.target.value })} />
                        </Field>
                      )}
                    </div>
                  </details>
                )}
                {settingsError && <p className="text-[12.5px] font-medium text-critical">{settingsError}</p>}
                {planErr?.kind === 'target' && (
                  <div className="rounded-[var(--radius-control)] border border-medium/30 bg-medium-soft px-3 py-2.5">
                    <p className="mb-2 text-[12.5px] text-ink-2">{planErr.message}</p>
                    <TargetArnForm initial={d.resource} busy={busy} onSend={(arn) => fixForMe(mergeParams(planErr.params, { target_arn: arn }))} />
                  </div>
                )}
                {planErr && planErr.kind !== 'target' && (
                  <PlanError error={planErr} accountId={d.account_id} canSetup={can('remediation.settings')} busy={busy} onRetry={() => fixForMe(planErr.params)} />
                )}
                {(mode === 'ONE_CLICK' ? oneClick.available : guided.available) && (
                  <Button
                    variant="primary"
                    size="lg"
                    icon={mode === 'ONE_CLICK' ? Wand2 : undefined}
                    iconRight={mode === 'ONE_CLICK' ? undefined : ArrowRight}
                    loading={busy}
                    onClick={start}
                    locked={canWrite ? undefined : 'Analysts, operators and admins can start a fix. Your role can read only.'}
                  >
                    {mode === 'ONE_CLICK' ? 'Fix it for me' : 'Start guided fix'}
                  </Button>
                )}
                {mode === 'ONE_CLICK' && oneClick.available && (
                  <p className="text-[12px] text-ink-3">Nothing changes in AWS yet: you see the exact change first, then run it.</p>
                )}
              </div>
            )}
          </Panel>
          {oneClickOn && oneClick.available && canWrite && d.rule_id && <FixSimilar ruleId={d.rule_id} ruleName={d.rule_name} actionType={chosen} />}
          {d.summary_text && (
            <Button variant="ghost" icon={ClipboardCopy} onClick={copyAll}>
              {copied ? 'Copied for a ticket' : 'Copy all, for a ticket'}
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
