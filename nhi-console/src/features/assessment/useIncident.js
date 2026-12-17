import { fetchAttacks } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';

/*
 * The attacks behind this case's stories, and what is still open on them.
 * The header bar and the Overview both read it, so their numbers match.
 * `a` may be null while the analysis loads.
 */
export function useIncident(a) {
  const ids = new Set((a?.stories ?? []).map((s) => s.attack_id).filter(Boolean));
  const key = [...ids].join();
  const q = useQuery((signal) => (key ? fetchAttacks(signal) : Promise.resolve(null)), [key]);
  if (!a) return null;
  const attacks = (q.data?.attacks ?? []).filter((x) => ids.has(x.id));
  const breached = attacks.filter((x) => x.outcome === 'succeeded');
  const firstAt = attacks.length ? Math.min(...attacks.map((x) => Date.parse(x.first_at))) : Date.parse(a.stories.at(-1)?.first ?? a.ran_at);
  const lastList = attacks.map((x) => x.last_attacker_at).filter(Boolean);
  const lastAt = lastList.length ? Math.max(...lastList.map(Date.parse)) : Date.parse(a.stories[0]?.last ?? a.ran_at);
  return {
    loading: Boolean(key) && !q.data,
    attacks,
    breached,
    first: new Date(firstAt).toISOString(),
    last: new Date(lastAt).toISOString(),
    accounts: [...new Map(breached.flatMap((x) => x.accounts).map((x) => [x.id, x])).values()],
    open: attacks.flatMap((x) => x.exposures.map((e) => ({ ...e, severity: x.severity, title: x.title }))),
    done: attacks.reduce((s, x) => s + x.steps_done, 0),
    steps: attacks.reduce((s, x) => s + x.steps_total, 0),
  };
}

export const span = (ms) => {
  const h = Math.round(ms / 3600e3);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};
