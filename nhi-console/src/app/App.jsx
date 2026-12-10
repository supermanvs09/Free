import { lazy, Suspense } from 'react';
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { homeFor } from '../lib/roles';
import { ThemeProvider } from './ThemeContext';
import { WorkspaceProvider } from './WorkspaceContext';
import { ConnectionGate } from './ConnectionGate';
import { SyncProvider } from '../features/sync/SyncContext';
import { RequireAuth } from './RequireAuth';
import { RequireFeature } from './RequireFeature';
import { ToastProvider } from '../ui/Toast';
import { RequirePermission } from './RequirePermission';
import { RouteFallback } from '../shell/RouteFallback';
import LoginPage from '../features/auth/LoginPage';

/* Routes are split per screen. The charting and graph libraries only ship
   with the screens that draw them, so first paint after sign-in stays small. */
const OverviewPage = lazy(() => import('../features/overview/OverviewPage'));
const AlertsPage = lazy(() => import('../features/alerts/AlertsPage'));
const AlertDetailPage = lazy(() => import('../features/alerts/AlertDetailPage'));
const CredentialGenomePage = lazy(() => import('../features/genome/CredentialGenome'));
const PosturePage = lazy(() => import('../features/posture/PosturePage'));
const PostureIdentityPage = lazy(() => import('../features/posture/PostureIdentityPage'));
const ScanChangesPage = lazy(() => import('../features/changes/ScanChangesPage'));
const IdentityPage = lazy(() => import('../features/identities/IdentityPage'));
const IdentitiesPage = lazy(() => import('../features/identities/IdentitiesPage'));
const CredentialsPage = lazy(() => import('../features/credentials/CredentialsPage'));
const FindingsPage = lazy(() => import('../features/exposure/FindingsPage'));
const DismissedPage = lazy(() => import('../features/exposure/DismissedPage'));
const ActivityPage = lazy(() => import('../features/activity/ActivityPage'));
const AccessGraphPage = lazy(() => import('../features/access/AccessGraphPage'));
const AccessDetailPage = lazy(() => import('../features/access/AccessDetailPage'));
const GenomePage = lazy(() => import('../features/genome/GenomePage'));
const AssessmentPage = lazy(() => import('../features/assessment/AssessmentPage'));
const AttackPage = lazy(() => import('../features/assessment/AttackPage'));
const GenomeDetailPage = lazy(() => import('../features/genome/GenomeDetailPage'));
const IntegrationsPage = lazy(() => import('../features/integrations/IntegrationsPage'));
const UsersPage = lazy(() => import('../features/admin/UsersPage'));
const AuditLogPage = lazy(() => import('../features/admin/AuditLogPage'));
const RemediationPage = lazy(() => import('../features/remediation/RemediationPage'));
const FindingFixPage = lazy(() => import('../features/remediation/FindingFixPage'));
const PlanPage = lazy(() => import('../features/remediation/PlanPage'));
const NotFoundPage = lazy(() => import('../features/NotFoundPage'));

function Screen({ children }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

/* Packaged as a single page (npm run build:artifact) the address bar is not
   the console's to change, so screens are kept in memory instead. */
const MEMORY = import.meta.env.VITE_ROUTER === 'memory';
function Router({ children }) {
  return MEMORY ? <MemoryRouter initialEntries={['/']}>{children}</MemoryRouter> : <BrowserRouter>{children}</BrowserRouter>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <Router>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                element={
                  <RequireAuth>
                    <WorkspaceProvider>
                      <SyncProvider>
                        <ConnectionGate />
                      </SyncProvider>
                    </WorkspaceProvider>
                  </RequireAuth>
                }
              >
                <Route index element={<HomeRedirect />} />
                <Route path="/overview" element={<Screen><OverviewPage /></Screen>} />
                <Route path="/alerts" element={<Screen><AlertsPage /></Screen>} />
                <Route path="/alerts/identities/:id" element={<Screen><AlertDetailPage /></Screen>} />
                <Route path="/posture" element={<Screen><PosturePage /></Screen>} />
                {/* Posture detail is the Posture tab of the identity page;
                    old links still land on it. */}
                <Route path="/posture/:id" element={<Screen><PostureIdentityPage /></Screen>} />
                <Route path="/scans/:scanId/changes" element={<Screen><ScanChangesPage /></Screen>} />
                {/* Discovery is Identities and Credentials as two tabs. */}
                <Route path="/discovery" element={<Navigate to="/identities" replace />} />
                <Route path="/identities" element={<Screen><IdentitiesPage /></Screen>} />
                <Route path="/identities/:id" element={<Screen><IdentityPage /></Screen>} />
                <Route path="/credentials" element={<Screen><CredentialsPage /></Screen>} />
                <Route
                  path="/exposure"
                  element={
                    <Screen>
                      <RequirePermission permission="exposure.view" screen="Exposed credentials" title="Exposed credentials are not part of your role">
                        <RequireFeature feature="exposure" screen="Exposed credentials">
                          <FindingsPage />
                        </RequireFeature>
                      </RequirePermission>
                    </Screen>
                  }
                />
                <Route
                  path="/exposure/dismissed"
                  element={
                    <Screen>
                      <RequirePermission permission="exposure.view" screen="Accepted" title="Exposed credentials are not part of your role">
                        <RequireFeature feature="exposure" screen="Accepted">
                          <DismissedPage />
                        </RequireFeature>
                      </RequirePermission>
                    </Screen>
                  }
                />
                <Route path="/activity" element={<Screen><ActivityPage /></Screen>} />
                <Route path="/remediation" element={<Screen><RemediationPage /></Screen>} />
                <Route path="/remediation/findings/:findingId" element={<Screen><FindingFixPage /></Screen>} />
                <Route path="/remediation/plans/:planId" element={<Screen><PlanPage /></Screen>} />
                <Route path="/access-graph" element={<Screen><AccessGraphPage /></Screen>} />
                <Route path="/access-graph/:id" element={<Screen><AccessDetailPage /></Screen>} />
                <Route path="/assessment" element={<Screen><AssessmentPage /></Screen>} />
                <Route path="/assessment/attacks/:id" element={<Screen><AttackPage /></Screen>} />
                {/* Earlier links. */}
                <Route path="/assessment/incidents/:id" element={<OldIncidentLink />} />
                <Route path="/forensics" element={<Navigate to="/assessment" replace />} />
                <Route path="/forensics/incidents/:id" element={<OldIncidentLink />} />
                <Route path="/genome" element={<Screen><GenomePage /></Screen>} />
                <Route path="/genome/credentials/:id" element={<Screen><CredentialGenomePage /></Screen>} />
                <Route path="/genome/:id" element={<Screen><GenomeDetailPage /></Screen>} />
                <Route path="/integrations" element={<Screen><IntegrationsPage /></Screen>} />
                <Route
                  path="/settings/users"
                  element={
                    <Screen>
                      <RequirePermission permission="users.manage" screen="Users & roles" title="Managing users is for admins">
                        <UsersPage />
                      </RequirePermission>
                    </Screen>
                  }
                />
                <Route path="/audit-log" element={<Screen><AuditLogPage /></Screen>} />
                <Route path="*" element={<Screen><NotFoundPage /></Screen>} />
              </Route>
            </Routes>
          </AuthProvider>
        </Router>
      </ToastProvider>
    </ThemeProvider>
  );
}

/* The signed-in role's landing screen; see `homeFor`. */
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homeFor(user?.role)} replace />;
}

/* Earlier incident links (/forensics/incidents/FX-1042, /assessment/incidents/CA-1042) → the attack. */
function OldIncidentLink() {
  const { id } = useParams();
  return <Navigate to={`/assessment/attacks/${String(id).replace(/^FX-/, 'CA-')}`} replace />;
}
