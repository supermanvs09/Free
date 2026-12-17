import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createCase, deleteCase } from '../../lib/api/cases';
import { Button } from '../../ui/Button';
import { Field, Input, Select } from '../../ui/Field';
import { Modal } from '../../ui/Overlay';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { VERDICT, n } from './caseKit';

/*
 * The case box, top left: which case is open, its verdict and size, and the
 * two things you do to cases (start one, remove one).
 */
export function CaseBox({ cases, current, onSelect, onCreated, onDeleted }) {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const c = cases.find((x) => x.id === current);
  const v = c?.verdict ? VERDICT[c.verdict] : null;
  return (
    <div className="w-full rounded-[10px] border border-line bg-surface-2/60 p-2.5 sm:w-[300px]">
      <label htmlFor="case-select" className="text-[10.5px] font-semibold tracking-[0.06em] text-ink-3 uppercase">
        Case
      </label>
      <Select id="case-select" size="sm" className="mt-1" value={current ?? ''} onChange={(e) => onSelect(e.target.value)} options={cases.map((x) => ({ value: x.id, label: x.name }))} />
      <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[11.5px]">
        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', v?.dot ?? 'bg-ink-3/50')} />
        <span className="truncate font-medium text-ink-2">{c?.verdict ?? (c?.files ? 'Waiting for analysis' : 'No logs yet')}</span>
        <span className="shrink-0 text-ink-3">· {n(c?.events ?? 0)} events</span>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <Button size="sm" variant="secondary" icon={Plus} onClick={() => setCreating(true)}>
          New case
        </Button>
        <Button size="sm" variant="ghost" icon={Trash2} disabled={!c} onClick={() => setDeleting(true)}>
          Delete
        </Button>
      </div>
      <NewCase open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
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
