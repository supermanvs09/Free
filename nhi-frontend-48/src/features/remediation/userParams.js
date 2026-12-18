/**
 * What the user typed for a finding's One-click fix, across rounds (Fact 3:
 * the backend does not remember it, and plan.params holds values the backend
 * worked out itself, so it is never copied back). { actionType, params }.
 * ponytail: this tab only; a plan reopened in another tab or browser starts
 * from nothing and asks again. Server-side storage if that bites.
 */
const key = (findingId) => `dna.oc-params.${findingId}`;

export function loadUserParams(findingId) {
  try {
    const v = JSON.parse(sessionStorage.getItem(key(findingId)) || 'null');
    return v && typeof v === 'object' ? { actionType: String(v.actionType || ''), params: v.params && typeof v.params === 'object' ? v.params : {} } : { actionType: '', params: {} };
  } catch {
    return { actionType: '', params: {} };
  }
}

export function saveUserParams(findingId, actionType, params) {
  try {
    sessionStorage.setItem(key(findingId), JSON.stringify({ actionType, params }));
  } catch {
    /* storage blocked: the values last for this page only */
  }
}
