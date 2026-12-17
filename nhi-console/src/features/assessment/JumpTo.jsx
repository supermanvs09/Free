import { useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { fetchFindings } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { SEV } from './caseKit';
import { SECTIONS } from './CaseRail';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, Kbd, SevIcon } from './kit';

const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

/* The search-field-looking button in the header that opens the menu. */
export function JumpButton({ onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts="Control+/ Meta+/"
      className="flex h-8 w-full items-center gap-2 rounded-md border border-line bg-surface-2/60 pr-1.5 pl-2.5 text-left text-[12.5px] text-ink-3 hover:border-line-strong hover:text-ink-2 sm:w-[220px]"
    >
      <Search aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">Search this case…</span>
      <span className="flex shrink-0 gap-0.5">
        <Kbd>{mod}</Kbd>
        <Kbd>/</Kbd>
      </span>
    </button>
  );
}

/* Everything in the case behind one keystroke: sections, attacks, findings, actions. */
export function JumpTo({ open, onOpenChange, caseId, stories, onSection, onAttack, onFinding, actions }) {
  useEffect(() => {
    const on = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, onOpenChange]);
  const q = useQuery((signal) => (open && caseId ? fetchFindings(caseId, { status: 'all' }, signal) : Promise.resolve(null)), [open, caseId]);
  const run = (fn) => () => {
    onOpenChange(false);
    fn();
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[95] bg-black/30 backdrop-blur-[1px]" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[14vh] left-1/2 z-[96] w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl outline-none">
          <Dialog.Title className="sr-only">Jump to</Dialog.Title>
          <Command loop>
            <CommandInput placeholder="Search sections, attacks, findings and actions…" />
            <CommandList className="max-h-[min(420px,60vh)]">
              <CommandEmpty>Nothing in this case matches.</CommandEmpty>
              <CommandGroup heading="Sections">
                {SECTIONS.map((t) => (
                  <CommandItem key={t.value} value={`section ${t.label}`} onSelect={run(() => onSection(t.value))}>
                    <t.icon aria-hidden="true" className="text-ink-3" />
                    <span className="flex-1">{t.label}</span>
                    {t.key && <Kbd>{t.key}</Kbd>}
                  </CommandItem>
                ))}
              </CommandGroup>
              {stories.length > 0 && (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Attacks">
                    {stories.map((st) => (
                      <CommandItem key={st.id} value={`attack ${st.title} ${st.tactics.join(' ')}`} onSelect={run(() => onAttack(st))}>
                        <SevIcon value={st.severity} />
                        <span className="min-w-0 flex-1 truncate">{st.title}</span>
                        <span className="text-[11px] text-ink-3">{st.label}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
              <CommandSeparator />
              <CommandGroup heading="Actions">
                {actions.map((x) => (
                  <CommandItem key={x.label} value={`action ${x.label}`} disabled={x.disabled} onSelect={run(x.run)}>
                    <x.icon aria-hidden="true" className="text-ink-3" />
                    <span className="flex-1">{x.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
              {q.data?.findings?.length > 0 && (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Findings">
                    {q.data.findings.map((f) => (
                      <CommandItem key={f.id} value={`finding ${f.title} ${f.actor} ${f.id}`} onSelect={run(() => onFinding(f.id))}>
                        <SevIcon value={f.severity} />
                        <span className="sr-only">{SEV[f.severity].label}: </span>
                        <span className="min-w-0 flex-1 truncate">{f.title}</span>
                        <span className="max-w-[40%] truncate font-mono text-[11px] text-ink-3">{f.cleared ? 'cleared' : f.actor?.split('/').pop()}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
          <p className="flex items-center gap-3 border-t border-line bg-surface-2/50 px-3 py-1.5 text-[11px] text-ink-3">
            <span>
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> move
            </span>
            <span>
              <Kbd>Enter</Kbd> open
            </span>
            <span>
              <Kbd>Esc</Kbd> close
            </span>
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
