import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAwsIntegration } from '../lib/api/integrations';
import { fetchAssessmentEnabled } from '../lib/api/assessment';
import { useAuth } from './AuthContext';

const WorkspaceContext = createContext(null);

/**
 * What this workspace has switched on, from GET /api/v1/integrations/aws:
 *
 *   hasConnectedAccount  an AWS account has connected at least once. Until
 *                        then the console shows only the Integrations setup.
 *   exposureEnabled      a credential-exposure source is on (CodeCommit on an
 *                        account, GitHub or Bitbucket for the company).
 *   assessmentEnabled    the company has the Compromise Assessment page.
 *   platforms            { codecommit, github, bitbucket }: which of them.
 *                        Until then the exposed-credential pages are hidden.
 *   status               loading | ready | error
 *
 * Fails open: if the check itself cannot be made, the console opens as usual
 * rather than locking everyone out of a workspace that is already set up.
 * `refresh()` re-reads it (the Integrations page calls it after a change).
 */
export function WorkspaceProvider({ children }) {
  const { token } = useAuth();
  // `forToken` ties the answer to the session it was loaded for, so a new
  // sign-in never sees the previous session's workspace while its own loads.
  const [state, setState] = useState({ forToken: null, status: 'loading', data: null, error: null, assessment: false });
  const controller = useRef(null);
  /* Once this session has seen a connected account, the console stays open
     even if the last account is then removed. Before, removing it from
     Manage connections swapped the whole console for the full-screen
     first-connection setup, with no way back to anything else. The
     first-run gate is for a workspace that has never been connected. */
  const seenConnected = useRef({ token: null, value: false });

  const load = useCallback(async (forToken) => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    /* Its own call: /integrations/aws fails for a company without AWS
       collector settings, which a compromise-only client may not have. */
    const assessment = fetchAssessmentEnabled(c.signal).catch(() => false);
    try {
      const data = await fetchAwsIntegration(c.signal);
      const on = await assessment;
      if (!c.signal.aborted) setState({ forToken, status: 'ready', data, error: null, assessment: on });
    } catch (error) {
      if (c.signal.aborted || error?.code === 'CANCELLED') return;
      const on = await assessment;
      setState((prev) => ({ forToken, status: 'error', data: prev.forToken === forToken ? prev.data : null, error, assessment: on }));
    }
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    load(token);
    return () => controller.current?.abort();
  }, [token, load]);

  const value = useMemo(() => {
    const current = token && state.forToken === token;
    const status = !token ? 'idle' : current ? state.status : 'loading';
    const d = current ? state.data : null;
    const failedOpen = status === 'error' && !d;
    if (seenConnected.current.token !== token) seenConnected.current = { token, value: false };
    if (d?.hasConnectedAccount) seenConnected.current.value = true;
    return {
      status,
      error: current ? state.error : null,
      integration: d,
      hasConnectedAccount: failedOpen ? true : Boolean(d?.hasConnectedAccount) || seenConnected.current.value,
      exposureEnabled: Boolean(d?.exposureEnabled),
      assessmentEnabled: Boolean(current && state.assessment),
      platforms: d?.platforms ?? { codecommit: false, github: false, bitbucket: false },
      canManage: Boolean(d?.canManage),
      domain: d?.domain || '',
      refresh: () => load(token),
      /** Apply a response the caller already has, without another request. */
      apply: (next) => setState((prev) => ({ forToken: token, status: 'ready', data: next, error: null, assessment: prev.assessment })),
    };
  }, [state, token, load]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used inside a WorkspaceProvider');
  return context;
}
