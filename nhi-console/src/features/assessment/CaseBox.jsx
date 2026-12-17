import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, FolderSearch, Plus, Trash2 } from 'lucide-react';
import { createCase, deleteCase } from '../../lib/api/cases';
import { Button } from '../../ui/Button';
import { Field, Input } from '../../ui/Field';
import { Modal } from '../../ui/Overlay';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { VERDICT, n } from './caseKit';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, Popover, PopoverContent, PopoverTrigger } from './kit';

/*
 * The case switcher, top left: a combobox of every case with its verdict and
 * size, and the two things you do to cases (start one, remove one).
 */
export const caseInitials = (name = '') =>
  name
    .split(/[\s–-]+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';
export const TILE = {
  Compromised: 'bg-sev-critical text-white',
  Suspicious: 'bg-sev-high text-white',
  'Needs review': 'bg-aws-link text-white',
  'No evidence of compromise': 'bg-aws-success text-white',
};

export function CaseBox({ cases, current, onSelect, onCreated, onDeleted, variant = 'bar', collapsed = false }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const c = cases.find((x) => x.id === current);
  const v = c?.verdict ? VERDICT[c.verdict] : null;
  const sub = c ? `${c.verdict ?? (c.files ? 'Waiting for analysis' : 'No logs yet')} · ${n(c.events ?? 0)} events` : '';
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          {variant === 'rail' ? (
            <button
              type="button"
              aria-label={`Switch case. Current: ${c?.name ?? 'none'}`}
              className={cn('group flex w-full min-w-0 items-center gap-2.5 rounded-lg text-left hover:bg-surface-2 data-[state=open]:bg-surface-2', collapsed ? 'justify-center p-1' : 'p-1.5')}
            >
              <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center rounded-lg text-[11px] font-semibold tracking-wide', TILE[c?.verdict] ?? 'bg-ink text-ink-inverse')}>
                {caseInitials(c?.name)}
              </span>
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-ink" title={c?.name}>
                      {c?.name ?? 'Choose a case'}
                    </span>
                    <span className="block truncate text-[11px] text-ink-3">{sub}</span>
                  </span>
                  <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              aria-label="Switch case"
              className="group inline-flex h-8 max-w-full min-w-0 items-center gap-2 rounded-md border border-line bg-surface pr-2 pl-2.5 text-left text-[12.5px] shadow-xs hover:bg-surface-2 sm:max-w-[420px]"
            >
              <FolderSearch aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
              <span className="min-w-0 truncate font-medium text-ink">{c?.name ?? 'Choose a case'}</span>
              <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', v?.dot ?? 'bg-ink-3/40')} />
              <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
            </button>
          )}
        </PopoverTrigger>
        <PopoverContent side={collapsed ? 'right' : 'bottom'} className="w-[340px] p-0">
          <Command>
            <CommandInput placeholder="Find a case…" />
            <CommandList>
              <CommandEmpty>No case with that name.</CommandEmpty>
              <CommandGroup heading="Cases">
                {cases.map((x) => {
                  const xv = x.verdict ? VERDICT[x.verdict] : null;
                  return (
                    <CommandItem
                      key={x.id}
                      value={`${x.name} ${x.id}`}
                      onSelect={() => {
                        setOpen(false);
                        onSelect(x.id);
                      }}
                    >
                      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', xv?.dot ?? 'bg-ink-3/40')} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-ink">{x.name}</span>
                        <span className="block truncate text-[11px] text-ink-3">
                          {x.verdict ?? (x.files ? 'Waiting for analysis' : 'No logs yet')} · {n(x.events ?? 0)} events
                        </span>
                      </span>
                      {x.id === current && <Check aria-hidden="true" className="text-ink" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup>
                <CommandItem
                  value="__new"
                  onSelect={() => {
                    setOpen(false);
                    setCreating(true);
                  }}
                >
                  <Plus aria-hidden="true" className="text-ink-3" /> New case
                </CommandItem>
                {c && (
                  <CommandItem
                    value="__delete"
                    onSelect={() => {
                      setOpen(false);
                      setDeleting(true);
                    }}
                    className="text-sev-critical-ink"
                  >
                    <Trash2 aria-hidden="true" /> Delete “{c.name}”
                  </CommandItem>
                )}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <NewCase open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
      {c && <DeleteCase open={deleting} c={c} onClose={() => setDeleting(false)} onDeleted={onDeleted} />}
    </>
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
