import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { createCase, deleteCase } from '../../lib/api/assessment';
import { Button } from '../../ui/Button';
import { Field, Input } from '../../ui/Field';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Overlay';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { VERDICT, n } from './caseKit';
import { CaseSettings } from './CaseSettings';

/*
 * The case is the page's title. Clicking it lists the other cases, and the
 * two things you do to cases (start one, remove one). Beside it, the
 * verdict as a status badge.
 */
const dotIcon = (cls) =>
  function Dot({ className }) {
    return (
      <span className={cn(className, 'grid place-items-center')}>
        <span className={cn('size-2 rounded-full', cls)} />
      </span>
    );
  };
const DOTS = Object.fromEntries(Object.entries(VERDICT).map(([k, v]) => [k, dotIcon(v.dot)]));
const NoDot = dotIcon('bg-ink-3/40');

export function CaseSwitcher({ cases, current, onSelect, onCreated, onDeleted }) {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [settings, setSettings] = useState(false);
  const c = cases.find((x) => x.id === current);
  const v = c?.verdict ? VERDICT[c.verdict] : null;
  const VIcon = v?.icon;
  const items = [
    ...cases.map((x) => ({
      key: x.id,
      label: x.name,
      icon: x.id === current ? Check : (DOTS[x.verdict] ?? NoDot),
      meta: x.events ? `${n(x.events)} events` : 'No logs',
      onSelect: () => x.id !== current && onSelect(x.id),
    })),
    { key: '_new', label: 'New case', icon: Plus, onSelect: () => setCreating(true) },
    c && { key: '_settings', label: 'Accounts and allow-list', icon: SlidersHorizontal, onSelect: () => setSettings(true) },
    c && { key: '_delete', label: 'Delete this case', icon: Trash2, tone: 'critical', onSelect: () => setDeleting(true) },
  ];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <h1 className="sr-only">Compromise assessment: {c?.name}</h1>
      <Menu
        label="Switch case"
        align="start"
        items={items}
        triggerClassName="-ml-2 inline-flex min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-left transition-colors hover:bg-surface-3 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
      >
        <span className="truncate text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink">{c?.name ?? 'Loading'}</span>
        <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-ink-3" />
        <span className="sr-only">, switch case</span>
      </Menu>
      {v ? (
        <span className={cn('inline-flex items-center gap-1 rounded-full py-0.5 pr-2.5 pl-2 text-[12px] font-semibold', v.pill)}>
          <VIcon aria-hidden="true" className="size-3.5" />
          {c.verdict}
        </span>
      ) : (
        <span className="rounded-full border border-line px-2.5 py-0.5 text-[12px] font-medium text-ink-3">{c?.files ? 'Waiting for analysis' : 'No logs yet'}</span>
      )}
      <NewCase open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      {c && <CaseSettings open={settings} onClose={() => setSettings(false)} caseName={c.name} />}
      {c && <DeleteCase open={deleting} c={c} onClose={() => setDeleting(false)} onDeleted={onDeleted} />}
    </div>
  );
}

/* One form for both entry points: the New case button and a first visit. */
export function CaseNameForm({ onCreated, defaultName = '', submitLabel = 'Create case', autoFocus = true, onCancel }) {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const c = await createCase(name);
      onCreated(c);
    } catch (err) {
      setError(err?.message ?? 'Could not create the case.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Case name" htmlFor="case-name" error={error} hint="One case per AWS account (or per investigation). Logs, results and evidence files stay inside it.">
        <Input id="case-name" ref={ref} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Production account – Dec 2026" maxLength={120} invalid={Boolean(error)} />
      </Field>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function NewCase({ open, onClose, onCreated }) {
  return (
    <Modal open={open} onClose={onClose} title="New case" icon={Plus}>
      {open && (
        <CaseNameForm
          onCancel={onClose}
          onCreated={(c) => {
            onClose();
            onCreated(c);
          }}
        />
      )}
    </Modal>
  );
}

function DeleteCase({ open, c, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const go = async () => {
    setBusy(true);
    try {
      await deleteCase(c.id);
      notify({ variant: 'success', title: 'Case deleted', description: c.name });
      onClose();
      onDeleted(c.id);
    } catch (err) {
      notify({ variant: 'error', title: 'Could not delete the case', description: err?.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      tone="critical"
      icon={Trash2}
      title={`Delete “${c.name}”?`}
      description={`This removes ${n(c.events)} events, the ${n(c.files)} uploaded evidence file${c.files === 1 ? '' : 's'} and all results. It cannot be undone.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={go}>
            Delete case
          </Button>
        </>
      }
    />
  );
}
