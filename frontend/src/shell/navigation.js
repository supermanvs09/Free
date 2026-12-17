import {
  Activity,
  FileText,
  BellRing,
  Dna,
  Waypoints,
  FileWarning,
  Fingerprint,
  Gauge,
  // History, - reinstate with the Scans nav item
  Plug,
  ScanSearch,
  ScrollText,
  UsersRound,
  ShieldCheck,
  Wrench,
} from 'lucide-react';

/**
 * Information architecture: two short lists, no folders. Overview is every
 * screen that reads the estate: Dashboard, what exists (Discovery: its
 * identities and credentials as tabs), what it could do (Access graph), how
 * exposed (Posture, Alerts, Remediation), what it did (NHI Genome, Activity),
 * then Credential exposure when a code source is on. Settings is the one place that changes how
 * the estate is collected. Users & roles and the audit log live in the
 * profile menu, not here.
 *
 * `match` lists the paths an item stands for when it is more than its own
 * (Discovery is /identities and /credentials).
 */
export const NAV_GROUPS = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { to: '/overview', label: 'Dashboard', icon: Gauge, end: true },
      { to: '/people', label: 'Discovery', icon: Fingerprint, match: ['/identities', '/credentials', '/people', '/discovery'] },
      /* Separate from the genome on purpose: the genome is what an identity
         has done, the graph what it could do. */
      { to: '/access-graph', label: 'Access graph', icon: Waypoints },
      { to: '/posture', label: 'Posture', icon: ShieldCheck },
      /* `badge`: the number of new alerts, shown on the item and on the collapsed rail. */
      { to: '/alerts', label: 'Alerts', icon: BellRing, badge: 'alerts' },
      { to: '/remediation', label: 'Remediation', icon: Wrench },
      { to: '/genome', label: 'NHI Genome', icon: Dna },
      { to: '/activity', label: 'Activity', icon: Activity },
      { to: '/reports', label: 'Reports', icon: FileText },
      /* Shown once a code source is switched on (`feature: 'exposure'`). */
      { to: '/exposure', label: 'Credential exposure', icon: FileWarning, permission: 'exposure.view', feature: 'exposure' },
      /* For companies with the product (nhi_global.tenants.aws_compromise). */
      { to: '/assessment', label: 'Compromise assessment', icon: ScanSearch, feature: 'assessment' },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [{ to: '/integrations', label: 'Integrations', icon: Plug }],
  },
];

/* Reached from the profile menu, not the rail; listed for search and breadcrumbs. */
export const PROFILE_ITEMS = [
  { to: '/settings/users', label: 'Users & roles', icon: UsersRound, permission: 'users.manage' },
  { to: '/audit-log', label: 'Audit log', icon: ScrollText },
];

/** Whether item stands for the screen at pathname. */
export function isActiveItem(item, pathname) {
  const paths = item.match ?? [item.to];
  return paths.some((p) => pathname === p || (!item.end && pathname.startsWith(`${p}/`)));
}

/**
 * The navigation a role can use: items it lacks the permission for, items
 * whose feature the workspace has not switched on, and groups left empty,
 * removed. `features` is `{ exposure, assessment }` (booleans).
 */
export function navGroupsFor(can, role, features = {}) {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => (!item.permission || can(item.permission)) && (!item.feature || features[item.feature]))
      .map((item) => ({ ...item, label: item.roleLabels?.[role] ?? item.label })),
  })).filter((group) => group.items.length > 0);
}

export const ALL_NAV_ITEMS = [
  ...NAV_GROUPS.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label || 'Overview' }))),
  ...PROFILE_ITEMS.map((item) => ({ ...item, group: 'Settings' })),
];

/**
 * Breadcrumb trail per route. A console is a place people get lost in, so
 * every screen states where it sits. Kept as data rather than derived from the
 * path so the labels match the navigation exactly.
 */
export const BREADCRUMBS = {
  '/overview': ['Overview', 'Dashboard'],
  '/alerts': ['Overview', 'Alerts'],
  '/posture': ['Overview', 'Posture'],
  '/remediation': ['Overview', 'Remediation'],
  '/identities': ['Overview', 'Discovery', 'Non-human'],
  '/credentials': ['Overview', 'Discovery', 'Credentials'],
  '/people': ['Overview', 'Discovery', 'Human'],
  '/exposure': ['Overview', 'Credential exposure'],
  '/assessment': ['Overview', 'Compromise assessment'],
  '/exposure/dismissed': ['Overview', 'Credential exposure', 'Marked safe'],
  '/access-graph': ['Overview', 'Access graph'],
  '/genome': ['Overview', 'NHI Genome'],
  '/activity': ['Overview', 'Activity'],
  '/reports': ['Overview', 'Reports'],
  '/integrations': ['Settings', 'Integrations'],
  '/settings/users': ['Settings', 'Users & roles'],
  '/audit-log': ['Settings', 'Audit log'],
};

/**
 * Breadcrumbs for routes with a parameter. Matched by prefix after the exact
 * table misses, so a record screen still says where it sits.
 */
export const BREADCRUMB_PREFIXES = [
  { prefix: '/posture/', trail: ['Overview', 'Posture', 'Identity'] },
  { prefix: '/scans/', trail: ['Overview', 'Dashboard', 'Scan changes'] },
  { prefix: '/identities/', trail: ['Overview', 'Discovery', 'Identity'] },
  { prefix: '/access-graph/', trail: ['Overview', 'Access graph', 'Identity'] },
  { prefix: '/genome/', trail: ['Overview', 'NHI Genome', 'Identity'] },
  { prefix: '/remediation/findings/', trail: ['Overview', 'Remediation', 'Finding'] },
  { prefix: '/remediation/plans/', trail: ['Overview', 'Remediation', 'Plan'] },
];
