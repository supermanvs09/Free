import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { addAllowRule, fetchCaseSettings, removeAllowRule, saveAccounts } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Field, Input, Textarea } from '../../ui/Field';
import { Drawer } from '../../ui/Overlay';
import { useToast } from '../../ui/Toast';
import { n, short, ts, useCaseNav } from './caseKit';

/*
 * The case's own settings, from the case menu:
 *   Account names  shown instead of 12-digit IDs in the overview and reports.
 *   Allow-list     activity confirmed as expected; matching findings are set
 *                  aside (out of the verdict) on the next analysis.
 * Read from the backend; saved through the assessment service.
 */
const ACCOUNT = /^\d{12}$/;

export function CaseSettings({ open, onClose, caseName }) {
  const { caseId, refresh, rerun } = useCaseNav();
  const { notify } = useToast();
  const [rev, setRev] = useState(0);
  const q = useQuery((signal) => (open ? fetchCaseSettings(caseId, signal) : Promise.resolve(null)), [caseId, open, rev]);
  const reload = () => setRev((r) => r + 1);
  const changed = (title) => {
    notify({
      variant: 'success',
      title,
      description: 'Run the analysis again so the verdict and reports use it.',
      action: rerun ? { label: 'Re-run analysis', onSelect: rerun } : undefined,
    });
    reload();
    refresh();
  };
  return (
    <Drawer open={open} onClose={onClose} eyebrow="Case settings" title="Accounts and allow-list" subtitle={caseName} width="lg">
      {q.error ? (
        <p className="p-5 text-[13px] text-critical" role="alert">
          {q.error.message}
        </p>
      ) : !q.data ? (
        <div className="flex flex-col gap-3 p-5">
          <div className="h-24 animate-pulse rounded-md bg-surface-2" />
          <div className="h-40 animate-pulse rounded-md bg-surface-2" />
        </div>
      ) : (
        <div className="flex flex-col gap-8 p-5">
          <Accounts key={JSON.stringify(q.data.accounts)} list={q.data.accounts} onSaved={() => changed('Account names saved')} />
          <AllowList rules={q.data.allowlist} onChanged={changed} />
        </div>
      )}
    </Drawer>
  );
}

function Accounts({ list, onSaved }) {
  const { caseId } = useCaseNav();
  const { notify } = useToast();
  const [rows, setRows] = useState(list);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rows.map((r) => [r.id, r.name.trim()])) !== JSON.stringify(list.map((r) => [r.id, r.name]));
  const idError = newId && !ACCOUNT.test(newId) ? 'An AWS account ID is 12 digits.' : rows.some((r) => r.id === newId) ? 'Already in the list.' : null;
  const add = () => {
    if (!ACCOUNT.test(newId) || idError) return;
    setRows((r) => [...r, { id: newId, name: newName.trim(), events: 0 }]);
    setNewId('');
    setNewName('');
  };
  const save = async () => {
    setBusy(true);
    try {
      await saveAccounts(
        caseId,
        rows.filter((r) => r.name.trim()).map((r) => ({ id: r.id, name: r.name.trim() })),
      );
      onSaved();
    } catch (err) {
      notify({ variant: 'error', title: 'Could not save the names', description: err?.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="acct-h" className="flex flex-col gap-3">
      <div>
        <h3 id="acct-h" className="text-[14px] font-semibold text-ink">
          Account names
        </h3>
        <p className="mt-0.5 text-[12.5px] text-ink-3">Name your AWS accounts so the overview, findings and reports say “Production” instead of a 12-digit ID. Accounts not named here are shown as their ID.</p>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rows.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
              <div className="w-[150px] shrink-0">
                <div className="font-mono text-[12.5px] text-ink">{r.id}</div>
                <div className="text-[11.5px] text-ink-3">{r.events ? `${n(r.events)} events` : 'No events in the logs'}</div>
              </div>
              <Input
                aria-label={`Name for account ${r.id}`}
                className="min-w-[160px] flex-1"
                value={r.name}
                maxLength={80}
                placeholder="e.g. Production"
                onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              {!r.events && (
                <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Remove account ${r.id}`} onClick={() => setRows((all) => all.filter((_, j) => j !== i))} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-ink-3">No accounts in the logs yet. You can still add the ones you own.</p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <Field htmlFor="acct-new" label="Add an account you own" error={idError} className="w-[180px]">
          <Input id="acct-new" inputMode="numeric" value={newId} maxLength={12} placeholder="123456789012" onChange={(e) => setNewId(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && add()} />
        </Field>
        <Field htmlFor="acct-new-name" label="Name" className="min-w-[160px] flex-1">
          <Input id="acct-new-name" value={newName} maxLength={80} placeholder="e.g. Staging" onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        </Field>
        <Button size="sm" variant="secondary" icon={Plus} className="mt-[23px]" disabled={!ACCOUNT.test(newId) || Boolean(idError)} onClick={add}>
          Add
        </Button>
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="primary" loading={busy} disabled={!dirty} onClick={save}>
          Save names
        </Button>
      </div>
    </section>
  );
}

function AllowList({ rules, onChanged }) {
  const { caseId } = useCaseNav();
  const { notify } = useToast();
  const [form, setForm] = useState({ rule_id: '', actor: '', ip: '', note: '' });
  const [busy, setBusy] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const what = form.rule_id.trim() || form.actor.trim() || form.ip.trim();
  const ready = what && form.note.trim();
  const add = async () => {
    if (!ready) return;
    setBusy('add');
    try {
      await addAllowRule(caseId, { rule_id: form.rule_id.trim(), actor: form.actor.trim(), ip: form.ip.trim(), note: form.note.trim() });
      setForm({ rule_id: '', actor: '', ip: '', note: '' });
      onChanged('Allow-list rule added');
    } catch (err) {
      notify({ variant: 'error', title: 'Could not add the rule', description: err?.message });
    } finally {
      setBusy(null);
    }
  };
  const remove = async (r) => {
    setBusy(r.id);
    try {
      await removeAllowRule(caseId, r.id);
      onChanged('Allow-list rule removed');
    } catch (err) {
      notify({ variant: 'error', title: 'Could not remove the rule', description: err?.message });
    } finally {
      setBusy(null);
    }
  };
  const any = <span className="text-ink-3">any</span>;
  return (
    <section aria-labelledby="allow-h" className="flex flex-col gap-3">
      <div>
        <h3 id="allow-h" className="text-[14px] font-semibold text-ink">
          Allow-list
        </h3>
        <p className="mt-0.5 text-[12.5px] text-ink-3">
          Activity you have confirmed is expected, such as a vulnerability scanner or a deployment pipeline. Findings that match a rule are set aside (kept, but not counted in the verdict) the next time the analysis runs. An empty field matches anything.
        </p>
      </div>
      {rules.length ? (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rules.map((r) => (
            <li key={r.id} className="flex items-start gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1 text-[12.5px]">
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-ink-2">
                  <span>
                    Rule <span className="font-mono text-ink">{r.rule_id || any}</span>
                  </span>
                  <span className="min-w-0 truncate">
                    Identity <span className="font-mono text-ink" title={r.actor}>{r.actor ? short(r.actor) : any}</span>
                  </span>
                  <span>
                    IP <span className="font-mono text-ink">{r.ip || any}</span>
                  </span>
                </div>
                <p className="mt-0.5 text-ink-3">
                  {r.note}
                  {r.created ? ` · added ${ts(r.created)} UTC` : ''}
                </p>
              </div>
              <Button size="sm" variant="ghost" icon={Trash2} loading={busy === r.id} aria-label={`Remove rule: ${r.note}`} onClick={() => remove(r)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-ink-3">No rules yet. You can also add one from a finding with “Mark as expected”.</p>
      )}
      <div className="flex flex-col gap-2.5 rounded-md border border-line bg-surface-2/50 p-3">
        <p className="text-[12.5px] font-medium text-ink">Add a rule</p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Field htmlFor="al-rule" label="Rule ID">
            <Input id="al-rule" value={form.rule_id} maxLength={120} placeholder="Any rule" onChange={set('rule_id')} />
          </Field>
          <Field htmlFor="al-actor" label="Identity (ARN)">
            <Input id="al-actor" value={form.actor} maxLength={400} placeholder="Any identity" onChange={set('actor')} />
          </Field>
          <Field htmlFor="al-ip" label="Source IP">
            <Input id="al-ip" value={form.ip} maxLength={64} placeholder="Any IP" onChange={set('ip')} />
          </Field>
        </div>
        <Field htmlFor="al-note" label="Why is this expected?" required hint={what ? null : 'Fill at least one of rule, identity or IP.'}>
          <Textarea id="al-note" rows={2} value={form.note} maxLength={4000} placeholder="e.g. Nessus scanner run by the security team every night." onChange={set('note')} />
        </Field>
        <div className="flex justify-end">
          <Button size="sm" variant="primary" icon={Plus} loading={busy === 'add'} disabled={!ready} onClick={add}>
            Add rule
          </Button>
        </div>
      </div>
    </section>
  );
}
