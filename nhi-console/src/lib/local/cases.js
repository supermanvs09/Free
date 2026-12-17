/*
 * Compromise assessment cases. A case is one set of logs (usually one AWS
 * account, or one investigation) with the analysis of those logs: verdict,
 * attack stories, findings, identities, events and the files they came from.
 *
 * The analysis itself runs on the assessment server. Here the two demo cases
 * carry prepared results; every count on the page (events per day, top
 * identities, identity table, file table) is worked out from their events,
 * so the tabs always agree with each other. Upload and re-run are the
 * screens only: files are fingerprinted and listed, nothing is parsed.
 */
import { quietCase } from './caseQuiet';
import { breachCase } from './caseBreach';
import { NETWORKS } from './forensics';
import { SCOPES } from './seed';
import { save, slice } from './state';
import { DAY, NOW, iso, rng } from './util';

const SEV = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
export const VERDICTS = ['Compromised', 'Suspicious', 'Needs review', 'No evidence of compromise'];
const DEMOS = [
  { id: 'case_breach', build: breachCase },
  { id: 'case_prodcore', build: quietCase },
];
const STAGES = ['Loading detection rules', 'Scanning events', 'Checking identities and attack sequences', 'Verifying log integrity', 'Building attack stories', 'Saving results'];

const store = () =>
  slice('assessmentCases', () => ({
    created: [],
    hidden: [],
    uploads: {},
    runs: {},
    notes: {},
  }));
const built = new Map();

/* ── What an IP address is (enrichment the analysis server adds) ─────── */
const KNOWN_NETS = {
  '49.207.61.18': {
    kind: 'Office network',
    country: 'India',
    cc: 'IN',
    note: 'Bengaluru office egress',
  },
  '13.233.41.207': {
    kind: 'AWS NAT gateway',
    country: 'India',
    cc: 'IN',
    note: 'prod-core VPC egress (ap-south-1)',
  },
  '13.233.152.9': {
    kind: 'AWS EC2',
    country: 'India',
    cc: 'IN',
    note: 'Tally sync server (ap-south-1)',
  },
  '103.211.18.77': {
    kind: 'Broadband ISP',
    country: 'India',
    cc: 'IN',
    note: 'No reports; first use by any key in this case',
  },
};
export function ipInfo(ip) {
  if (!ip) return null;
  if (NETWORKS[ip]) return { ...NETWORKS[ip], hostile: true };
  if (KNOWN_NETS[ip]) return KNOWN_NETS[ip];
  if (ip.endsWith('.amazonaws.com') || ip === 'AWS Internal')
    return {
      kind: 'AWS service',
      note: 'Call made by an AWS service on your behalf',
    };
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
    return {
      kind: 'Private address',
      note: 'Inside a VPC (through a VPC endpoint)',
    };
  if (/^(3\.(6|7|108|109|110|111)|13\.(126|127|232|233|234|235)|15\.206|43\.204|52\.66|65\.0|65\.1)\./.test(ip))
    return {
      kind: 'AWS EC2',
      country: 'India',
      cc: 'IN',
      note: 'AWS ap-south-1 address range',
    };
  if (/^(20\.|40\.|52\.(1|2)\d\d\.)/.test(ip)) return { kind: 'Cloud provider', note: 'Azure address range' };
  return { kind: 'Internet', note: null };
}

/* ── Turning CloudTrail records into rows ──────────────────────────────── */
function actorOf(rec) {
  const u = rec.userIdentity ?? {};
  const acct = u.accountId ?? rec.recipientAccountId ?? '';
  switch (u.type) {
    case 'Root':
      return `${acct}:root`;
    case 'IAMUser':
      return u.arn ? u.arn.replace(/^arn:aws[a-z-]*:iam::/, '') : `${acct}:user/${u.userName}`;
    case 'AssumedRole': {
      const issuer = u.sessionContext?.sessionIssuer?.arn;
      if (issuer) return issuer.replace(/^arn:aws[a-z-]*:iam::/, '');
      return `${acct}:role/${/assumed-role\/([^/]+)/.exec(u.arn ?? '')?.[1] ?? 'unknown'}`;
    }
    case 'AWSService':
      return `service:${u.invokedBy}`;
    case 'AWSAccount':
      return `account:${u.accountId}`;
    case 'WebIdentityUser':
      return `web-identity:${u.userName}`;
    case 'SAMLUser':
      return `saml:${u.userName}`;
    default:
      return u.arn?.replace(/^arn:aws[a-z-]*:(iam|sts)::/, '') ?? 'unknown';
  }
}
const roleActor = (arn) => (arn ? arn.replace(/^arn:aws[a-z-]*:iam::/, '') : null);

function toRow(rec, k) {
  const u = rec.userIdentity ?? {};
  return {
    k,
    id: rec.eventID,
    t: Date.parse(rec.eventTime),
    name: rec.eventName,
    src: (rec.eventSource ?? '').replace(/\.amazonaws\.com$/, ''),
    region: rec.awsRegion,
    acct: rec.recipientAccountId ?? u.accountId,
    actor: actorOf(rec),
    atype: u.type ?? 'Unknown',
    session: u.type === 'AssumedRole' ? (u.arn ?? '').split('/').slice(2).join('/') || null : null,
    ip: rec.sourceIPAddress ?? null,
    ua: rec.userAgent ?? '',
    key: u.accessKeyId ?? null,
    err: rec.errorCode ?? null,
    write: rec.readOnly === false,
    cat: rec.eventCategory ?? 'Management',
    rec,
  };
}

/* ── One case, built once ──────────────────────────────────────────────── */
function caseOf(id) {
  if (built.has(id)) return built.get(id);
  const demo = DEMOS.find((d) => d.id === id);
  let c;
  if (demo) {
    if (store().hidden.includes(id)) return null;
    const raw = demo.build();
    const rows = raw.events.map(toRow);
    const byRec = new Map(rows.map((x) => [x.rec, x]));
    const findings = raw.findings.map((f) => {
      const ev = f.evidence.map((rec) => byRec.get(rec)).filter(Boolean);
      return {
        ...f,
        actor: ev[0] ? ev[0].actor : f.actor,
        ev,
        evidence: undefined,
        evidence_total: f.evidence_total ?? ev.length,
      };
    });
    c = {
      ...raw,
      demo: true,
      rows,
      findings,
      events: undefined,
      fileOf: fileLocator(raw, rows),
    };
  } else {
    const meta = store().created.find((x) => x.id === id);
    if (!meta) return null;
    c = {
      id,
      name: meta.name,
      created_at: meta.created_at,
      demo: false,
      rows: [],
      findings: [],
      stories: [],
      files: [],
      coverage: { blind_spots: [] },
      ran_at: null,
      fileOf: () => null,
    };
  }
  c.rows.sort((a, b) => a.t - b.t);
  c.index = new Map(c.rows.map((x) => [x.id, x]));
  built.set(id, c);
  return c;
}

/* Which file each event came from. */
function fileLocator(raw, rows) {
  const trail = raw.files.filter((f) => f.kind === 'trail' && f.status === 'parsed');
  if (trail.length) {
    const byKey = new Map();
    for (const f of trail) {
      const m = /CloudTrail\/([a-z0-9-]+)\/(\d{4})\/(\d{2})\/(\d{2})\/\d+_CloudTrail_[a-z0-9-]+_\d{8}T(\d{2})/.exec(f.rel_path);
      if (m) byKey.set(`${f.account}|${m[1]}|${m[2]}-${m[3]}-${m[4]}T${m[5]}|${f.format.includes('data') ? 'd' : 'm'}`, f.rel_path);
    }
    return (row) => byKey.get(`${row.acct}|${row.region}|${row.rec.eventTime.slice(0, 13)}|${row.cat === 'Data' ? 'd' : 'm'}`) ?? null;
  }
  const only = raw.files.find((f) => f.status === 'parsed');
  void rows;
  return () => only?.rel_path ?? null;
}

const uploads = (id) => store().uploads[id] ?? [];
const notes = (id) => store().notes[id] ?? {};
const runOf = (c) => store().runs[c.id] ?? null;

function sourcesOf(c) {
  const parsed = c.files.filter((f) => f.status === 'parsed');
  const n = (kind) => parsed.filter((f) => f.kind === kind).reduce((s, f) => s + f.new_events, 0);
  return {
    trail: n('trail'),
    event_history: n('event-history'),
    export: n('export'),
  };
}

function isCleared(c, f) {
  const d = notes(c.id)[f.id];
  if (d) return d.status === 'expected';
  return Boolean(f.cleared);
}

function analysed(c) {
  return Boolean(c.ran_at) && c.rows.length > 0;
}

/* ── Case list ─────────────────────────────────────────────────────────── */
export function listCases() {
  const out = [];
  for (const d of DEMOS) {
    const c = caseOf(d.id);
    if (c) out.push(caseMeta(c));
  }
  for (const m of store().created) {
    const c = caseOf(m.id);
    if (c) out.push(caseMeta(c));
  }
  return out.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

function caseMeta(c) {
  return {
    id: c.id,
    name: c.name,
    created_at: c.created_at,
    events: c.rows.length,
    files: c.files.length + uploads(c.id).length,
    verdict: analysed(c) ? verdictOf(c).verdict : null,
    demo: c.demo,
  };
}

export function createCase(name, user) {
  const n = String(name ?? '').trim();
  if (!n) return { error: 'Give the case a name.' };
  if (n.length > 120) return { error: 'Keep the name under 120 characters.' };
  if (listCases().some((x) => x.name.toLowerCase() === n.toLowerCase())) return { error: 'A case with this name already exists.' };
  const id = `case_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
  store().created.push({
    id,
    name: n,
    created_at: iso(Date.now()),
    by: user?.full_name ?? null,
  });
  save();
  return { data: caseMeta(caseOf(id)) };
}

export function deleteCase(id) {
  const s = store();
  if (DEMOS.some((d) => d.id === id)) {
    if (!s.hidden.includes(id)) s.hidden.push(id);
  } else s.created = s.created.filter((x) => x.id !== id);
  delete s.uploads[id];
  delete s.notes[id];
  delete s.runs[id];
  built.delete(id);
  save();
  return true;
}

export const caseExists = (id) => Boolean(caseOf(id));

/* ── Summary: everything here is counted from the events ───────────────── */
const top = (rows, key, n = 12) => {
  const m = new Map();
  for (const r of rows) {
    const v = typeof key === 'function' ? key(r) : r[key];
    if (v == null || v === '') continue;
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([v, n2]) => ({ v, n: n2 }));
};
const dayOf = (t) => iso(t).slice(0, 10);

export function summary(id) {
  const c = caseOf(id);
  const rows = c.rows;
  const daily = [];
  const gap = [];
  if (rows.length) {
    const first = Math.floor(rows[0].t / DAY) * DAY;
    const last = Math.floor(rows.at(-1).t / DAY) * DAY;
    const counts = new Map();
    for (const r of rows) {
      const d = dayOf(r.t);
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    for (let t = first; t <= last; t += DAY) {
      const d = dayOf(t);
      const n = counts.get(d) ?? 0;
      daily.push({ day: d, n });
      if (!n) gap.push(d);
    }
  }
  const files = [...c.files, ...uploads(id)];
  const accountName = (v) => SCOPES.find((s) => s.id === v)?.name ?? null;
  return {
    events: rows.length,
    errors: rows.filter((r) => r.err).length,
    first: rows[0] ? iso(rows[0].t) : null,
    last: rows.at(-1) ? iso(rows.at(-1).t) : null,
    days_total: daily.length,
    gap_days: gap,
    distinct_actors: new Set(rows.map((r) => r.actor)).size,
    identity_types: top(rows, 'atype'),
    accounts: top(rows, 'acct', 20).map((x) => ({
      ...x,
      name: accountName(x.v),
    })),
    regions: top(rows, 'region', 20),
    by_source: sourcesOf(c),
    digests: files.filter((f) => f.kind === 'digest').length,
    daily,
    top_actors: top(rows, 'actor'),
    top_event_sources: top(rows, 'src'),
    top_ips: top(rows, 'ip').map((x) => ({ ...x, net: ipInfo(x.v) })),
    top_errors: top(rows, 'err'),
    files: Object.entries(files.reduce((m, f) => ((m[f.status] = (m[f.status] ?? 0) + 1), m), {})).map(([status, n]) => ({ status, n })),
  };
}

/* ── Analysis: verdict, stories, coverage ──────────────────────────────── */
function verdictOf(c) {
  const open = c.findings.filter((f) => !isCleared(c, f));
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of open) counts[f.severity] += 1;
  const hardHigh = open.some((f) => f.severity === 'high' && f.confidence === 'Confirmed' && !f.attempted);
  const verdict = counts.critical || hardHigh ? 'Compromised' : counts.high ? 'Suspicious' : counts.medium || counts.low ? 'Needs review' : 'No evidence of compromise';
  return { verdict, counts, cleared: c.findings.length - open.length };
}

function storyOut(c, s) {
  const fs = s.findings.map((fid) => c.findings.find((f) => f.id === fid)).filter(Boolean);
  const ev = fs.flatMap((f) => f.ev);
  const t = ev.map((r) => r.t);
  const ORDER = ['Initial access', 'Execution', 'Persistence', 'Privilege escalation', 'Defense evasion', 'Credential access', 'Discovery', 'Lateral movement', 'Collection', 'Command and control', 'Exfiltration', 'Impact'];
  return {
    id: s.id,
    attack_id: s.attack_id ?? null,
    title: s.title,
    severity: s.severity,
    label: s.label,
    first: t.length ? iso(Math.min(...t)) : null,
    last: t.length ? iso(Math.max(...t)) : null,
    ips: [...new Set(ev.map((r) => r.ip).filter((ip) => ip && !ip.endsWith('.amazonaws.com')))].map((ip) => ({ ip, net: ipInfo(ip) })),
    actors: [...new Set(fs.map((f) => f.actor))],
    tactics: [...new Set(fs.map((f) => f.tactic))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)),
    steps: fs
      .map((f) => ({
        finding_id: f.id,
        time: f.ev[0] ? iso(f.ev[0].t) : null,
        severity: f.severity,
        title: f.title,
        summary: f.summary,
        attempted: Boolean(f.attempted),
        events: f.ev.length,
      }))
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time)),
  };
}

function coverageOf(c) {
  const s = summary(c.id);
  const notes2 = [];
  const files = [...c.files, ...uploads(c.id)];
  const digests = files.filter((f) => f.kind === 'digest');
  const trailFiles = c.files.filter((f) => f.kind === 'trail' && f.status === 'parsed');
  if (s.days_total < 85)
    notes2.push({
      level: 'warn',
      text: `Logs cover ${s.days_total} days. A full review needs about 90.`,
    });
  if (s.gap_days.length)
    notes2.push({
      level: 'warn',
      text: `${s.gap_days.length} day${s.gap_days.length === 1 ? '' : 's'} without any events.`,
    });
  if (!s.regions.some((x) => x.v === 'us-east-1'))
    notes2.push({
      level: 'warn',
      text: 'No us-east-1 events: IAM, STS and console sign-ins are logged there.',
    });
  if (!trailFiles.length)
    notes2.push({
      level: 'warn',
      text: 'Only Event history or exports: management events only, no data events, no integrity proof.',
    });
  const cats = c.rows.reduce((m, r) => ((m[r.cat] = (m[r.cat] ?? 0) + 1), m), {});
  if (trailFiles.length && !cats.Data)
    notes2.push({
      level: 'warn',
      text: 'The trail has no data events: S3 object access and Lambda invocations are not visible.',
    });
  const missing = (c.coverage.blind_spots ?? []).filter((b) => /not provided/.test(b));
  if (missing.length)
    notes2.push({
      level: 'warn',
      text: `Log types missing in ${missing.length} account${missing.length === 1 ? '' : 's'}: ${missing.map((b) => b.split(':')[0]).join(', ')}. Details under What these logs cannot show.`,
    });
  const verified = digests.length ? trailFiles.length : 0;
  const integrity = digests.length
    ? {
        digests: digests.length,
        status: 'Verified',
        verified,
        modified: 0,
        listed_missing: 0,
        unlisted: 0,
        chain_ok: digests.length,
        chain_broken: 0,
        signatures: 'valid',
      }
    : { digests: 0, status: 'Not provable' };
  const bad = s.days_total < 14 || !c.rows.length;
  return {
    level: bad ? 'poor' : notes2.length ? 'partial' : 'good',
    notes: notes2,
    integrity,
    categories: cats,
    sources: s.by_source,
    blind_spots: (c.coverage.blind_spots ?? []).filter((b) => !/not provided/.test(b)).concat((c.coverage.blind_spots ?? []).filter((b) => /not provided/.test(b))),
  };
}

export function analysis(id) {
  const c = caseOf(id);
  if (!analysed(c)) return null;
  const v = verdictOf(c);
  const run = runOf(c);
  const ranAt = run?.ran_at ?? c.ran_at;
  const lastUpload = uploads(id).reduce((m, f) => Math.max(m, Date.parse(f.uploaded_at)), 0);
  const stories = c.stories.map((s) => storyOut(c, s));
  /* Each reason points at what it came from: a story (its top finding opens)
     or a single finding. */
  const reasons = [];
  const refs = [];
  for (const s of stories) {
    const top = s.steps.find((x) => x.severity === s.severity) ?? s.steps[0];
    reasons.push(`${s.title} (${s.label.toLowerCase()}, ${s.severity})`);
    refs.push({ story: s.id, finding: top?.finding_id ?? null });
  }
  const inStory = new Set(c.stories.flatMap((s) => s.findings));
  for (const f of c.findings)
    if (!inStory.has(f.id) && !isCleared(c, f) && SEV[f.severity] >= 2) {
      reasons.push(`${f.title}: ${short(f.actor)} (${f.confidence.toLowerCase()}, ${f.severity})`);
      refs.push({ story: null, finding: f.id });
    }
  return {
    verdict: v.verdict,
    reasons: reasons.slice(0, 6),
    reason_refs: refs.slice(0, 6),
    more_reasons: Math.max(0, reasons.length - 6),
    counts: v.counts,
    cleared: v.cleared,
    ran_at: ranAt,
    events_analyzed: c.rows.length,
    rules: c.rules,
    seconds: run?.seconds ?? c.seconds,
    stale: lastUpload > Date.parse(ranAt),
    outdated: run ? false : Boolean(c.outdated),
    stories,
    coverage: coverageOf(c),
    identities: (() => { const ids = identities(id); return { total: ids.length, non_human: ids.filter((x) => x.nature === 'non-human').length }; })(),
  };
}
const short = (actor) => actor.replace(/^\d{12}:/, '');

/* ── Findings ──────────────────────────────────────────────────────────── */
function findingRow(c, f) {
  const t = f.ev.map((r) => r.t);
  const d = notes(c.id)[f.id];
  return {
    id: f.id,
    severity: f.severity,
    title: f.title,
    summary: f.summary,
    actor: f.actor,
    target: f.target,
    count: f.evidence_total,
    first: t.length ? iso(Math.min(...t)) : null,
    last: t.length ? iso(Math.max(...t)) : null,
    confidence: f.confidence,
    tactic: f.tactic,
    technique: f.technique,
    attempted: Boolean(f.attempted),
    attack_id: f.attack_id ?? null,
    cleared: isCleared(c, f) ? (d ? { note: d.note, by: d.by, at: d.at } : f.cleared) : null,
  };
}

export function findings(id, { min = 'low', q = '', status = 'open' } = {}) {
  const c = caseOf(id);
  if (!analysed(c)) return [];
  const floor = SEV[min] ?? 0;
  const needle = String(q).trim().toLowerCase();
  return c.findings
    .map((f) => findingRow(c, f))
    .filter((f) => (status === 'cleared' ? f.cleared : status === 'all' ? true : !f.cleared))
    .filter((f) => SEV[f.severity] >= floor)
    .filter((f) => !needle || `${f.title} ${f.summary} ${f.actor} ${f.target}`.toLowerCase().includes(needle))
    .sort((a, b) => SEV[b.severity] - SEV[a.severity] || Date.parse(a.first) - Date.parse(b.first));
}

export function finding(id, fid) {
  const c = caseOf(id);
  const f = c?.findings.find((x) => x.id === fid);
  if (!f) return null;
  const ids = identityMap(c);
  const ev = f.ev;
  return {
    ...findingRow(c, f),
    origin: ids.get(f.actor)?.origin ?? f.actor,
    ips: [...new Set(ev.map((r) => r.ip).filter(Boolean))].slice(0, 12).map((ip) => ({ ip, net: ipInfo(ip) })),
    keys: [...new Set(ev.map((r) => r.key).filter(Boolean))].slice(0, 12),
    description: f.description,
    remediation: f.remediation,
    cli: f.cli ?? null,
    plan: f.plan ?? null,
    details: f.details ?? {},
    credential_chain: f.chain ?? null,
    evidence_events: ev.slice(0, 200).map(evRow),
    evidence_total: f.evidence_total,
    source: 'Built-in detection',
  };
}

export function setDisposition(id, fid, { status, note }, user) {
  const c = caseOf(id);
  const f = c?.findings.find((x) => x.id === fid);
  if (!f) return null;
  const s = store();
  s.notes[id] ??= {};
  s.notes[id][fid] = {
    status: status === 'expected' ? 'expected' : 'open',
    note: String(note ?? '').slice(0, 400),
    by: user?.full_name ?? 'You',
    at: iso(Date.now()),
  };
  save();
  return finding(id, fid);
}

/* ── Identities ────────────────────────────────────────────────────────── */
const KIND_BY_ORIGIN = [
  [/^service:ecs-tasks/, 'ecs-task role'],
  [/^service:lambda/, 'lambda role'],
  [/^service:glue/, 'glue job role'],
  [/^service:ec2/, 'ec2 role'],
  [/^service:codebuild/, 'codebuild role'],
  [/^web-identity:/, 'eks pod role (IRSA)'],
  [/^account:/, 'cross-account role'],
  [/:user\//, 'role (assumed by a user)'],
];

function identityMap(c) {
  if (c._ids) return c._ids;
  const m = new Map();
  const callers = new Map();
  for (const r of c.rows) {
    if (/^AssumeRole/.test(r.name) && !r.err) {
      const target = roleActor(r.rec.requestParameters?.roleArn);
      if (target) {
        const k = callers.get(target) ?? new Map();
        k.set(r.actor, (k.get(r.actor) ?? 0) + 1);
        callers.set(target, k);
      }
    }
    let x = m.get(r.actor);
    if (!x) {
      x = {
        actor: r.actor,
        atype: r.atype,
        events: 0,
        errors: 0,
        ips: new Set(),
        keys: new Set(),
        console: 0,
        sso: false,
        linked: false,
      };
      m.set(r.actor, x);
    }
    x.events += 1;
    if (r.err) x.errors += 1;
    if (r.ip) x.ips.add(r.ip);
    if (r.key) x.keys.add(r.key);
    if (/^Mozilla\//.test(r.ua) || r.rec.sessionCredentialFromConsole || r.name === 'ConsoleLogin') x.console += 1;
    if (r.actor.includes('/AWSReservedSSO_')) x.sso = true;
    if (r.actor.includes(':role/aws-service-role/')) x.linked = true;
  }
  for (const x of m.values()) {
    const from = callers.get(x.actor);
    const origin = from ? [...from.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
    let kind;
    if (x.atype === 'IAMUser') kind = !x.console ? 'iam-user (access keys)' : x.keys.size ? 'iam-user (keys + console)' : 'iam-user (console)';
    else if (x.atype === 'Root') kind = 'root';
    else if (x.atype === 'AWSService' || x.linked) kind = 'aws-service';
    else if (x.atype === 'AWSAccount') kind = 'other AWS account';
    else if (x.atype === 'WebIdentityUser') kind = 'web identity (Kubernetes)';
    else if (x.sso) kind = 'sso role (person)';
    else kind = KIND_BY_ORIGIN.find(([re]) => origin && re.test(origin))?.[1] ?? 'role';
    x.kind = kind;
    /* A person's own IAM user (first.last) is human even when only the CLI shows. */
    const person = x.atype === 'IAMUser' && /:user\/[a-z]+\.[a-z]+$/.test(x.actor);
    x.nature = x.console * 2 > x.events || x.sso || person || x.atype === 'Root' ? 'human' : 'non-human';
    x.origin = x.atype === 'AssumedRole' && !x.linked ? (origin ?? '(origin not in logs)') : x.actor;
  }
  c._ids = m;
  return m;
}

export function identities(id) {
  const c = caseOf(id);
  const m = identityMap(c);
  const open = c.findings.filter((f) => !isCleared(c, f));
  return [...m.values()]
    .map((x) => {
      const fs = open.filter((f) => f.actor === x.actor);
      const max = fs.reduce((best, f) => (SEV[f.severity] > SEV[best ?? 'info'] ? f.severity : best), null);
      return {
        actor: x.actor,
        kind: x.kind,
        nature: x.nature,
        events: x.events,
        errors: x.errors,
        ips: x.ips.size,
        keys: x.keys.size,
        findings: fs.length,
        max_severity: max,
        origin: x.origin,
      };
    })
    .sort((a, b) => SEV[b.max_severity ?? 'info'] - SEV[a.max_severity ?? 'info'] || b.findings - a.findings || b.events - a.events);
}

/* ── Events ────────────────────────────────────────────────────────────── */
function evRow(r) {
  return {
    event_id: r.id,
    event_time: iso(r.t),
    actor: r.actor,
    session_name: r.session,
    event_name: r.name,
    event_source: r.src,
    source_ip: r.ip,
    aws_region: r.region,
    error_code: r.err,
    account: r.acct,
    write: r.write,
    access_key: r.key,
  };
}

/* Fields the Events filter understands: URL key → row value. Each can be
   matched (`region=eu-west-1`) or excluded (`not_region=eu-west-1`). */
const EV_FIELDS = {
  actor: (r) => r.actor,
  ip: (r) => r.ip,
  key: (r) => r.key,
  source: (r) => r.src,
  region: (r) => r.region,
  type: (r) => r.atype,
  error: (r) => r.err,
  account: (r) => r.acct,
  event_name: (r) => r.name,
  session: (r) => r.session,
};
const RANGES = {
  '1h': 3600e3,
  '6h': 6 * 3600e3,
  '24h': DAY,
  '7d': 7 * DAY,
  '30d': 30 * DAY,
};
const EV_SORT = {
  time: (r) => r.t,
  actor: (r) => r.actor,
  event: (r) => r.name,
  service: (r) => r.src,
  region: (r) => r.region ?? '',
  error: (r) => r.err ?? '',
  ip: (r) => r.ip ?? '',
};

/* A bound may be a day (2026-12-01) or an exact time (2026-12-01T09:24:00Z). */
function bound(v, end) {
  const s = String(v);
  if (s.includes('T')) return Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`) + (end ? 1 : 0);
  return Date.parse(`${s}T00:00:00Z`) + (end ? DAY : 0);
}

function filterRows(c, q) {
  let rows = c.rows;
  const has = (k) => q[k] != null && q[k] !== '';
  for (const [k, get] of Object.entries(EV_FIELDS)) {
    if (has(k)) rows = rows.filter((r) => get(r) === q[k]);
    if (has(`not_${k}`)) rows = rows.filter((r) => get(r) !== q[`not_${k}`]);
  }
  /* A preset range counts back from the last event in the logs, not from
     now: uploaded logs can be months old. */
  if (has('range') && RANGES[q.range] && c.rows.length) {
    const t = c.rows[c.rows.length - 1].t - RANGES[q.range];
    rows = rows.filter((r) => r.t >= t);
  }
  if (has('from')) {
    const t = bound(q.from, false);
    rows = rows.filter((r) => r.t >= t);
  }
  if (has('to')) {
    const t = bound(q.to, true);
    rows = rows.filter((r) => r.t < t);
  }
  if (q.errors === '1') rows = rows.filter((r) => r.err);
  if (q.writes === '1') rows = rows.filter((r) => r.write);
  if (has('file')) rows = rows.filter((r) => c.fileOf(r) === q.file);
  if (has('finding')) {
    const f = c.findings.find((x) => x.id === q.finding);
    const set = new Set(f?.ev.map((r) => r.id) ?? []);
    rows = rows.filter((r) => set.has(r.id));
  }
  if (has('q')) {
    const n = String(q.q).toLowerCase();
    rows = rows.filter(
      (r) => r.name.toLowerCase().includes(n) || r.actor.toLowerCase().includes(n) || (r.ip ?? '').toLowerCase().includes(n) || (r.key ?? '').toLowerCase().includes(n) || r.ua.toLowerCase().includes(n) || (r.session ?? '').toLowerCase().includes(n),
    );
  }
  return rows;
}

export function events(id, q = {}) {
  const c = caseOf(id);
  let rows = filterRows(c, q);
  const total = rows.length;
  const limit = Math.min(500, Number(q.limit) || 100);
  const offset = Math.max(0, Number(q.offset) || 0);
  /* Rows are kept oldest first; the default view is newest first. */
  const sortKey = String(q.sort ?? '-time');
  const desc = sortKey.startsWith('-');
  const get = EV_SORT[sortKey.replace(/^-/, '')] ?? EV_SORT.time;
  if (get !== EV_SORT.time) {
    rows = [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return x < y ? -1 : x > y ? 1 : a.t - b.t;
    });
  }
  const page = [];
  if (desc) for (let i = total - 1 - offset; i >= 0 && page.length < limit; i -= 1) page.push(evRow(rows[i]));
  else for (let i = offset; i < total && page.length < limit; i += 1) page.push(evRow(rows[i]));
  return {
    rows: page,
    total,
    offset,
    limit,
    all: c.rows.length,
    first: c.rows[0] ? iso(c.rows[0].t) : null,
    last: c.rows.length ? iso(c.rows[c.rows.length - 1].t) : null,
  };
}

/* Values a filter field takes in this case, most common first, for the
   filter bar's suggestions. Counted within the other active filters. */
export function eventValues(id, field, q = {}) {
  const c = caseOf(id);
  const get = EV_FIELDS[field];
  if (!get) return { field, values: [] };
  const rest = { ...q };
  delete rest[field];
  delete rest[`not_${field}`];
  delete rest.limit;
  delete rest.offset;
  const counts = new Map();
  for (const r of filterRows(c, rest)) {
    const v = get(r);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const values = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 200)
    .map(([value, count]) => ({ value, count }));
  return { field, values };
}

export function eventDetail(id, eid) {
  const c = caseOf(id);
  const r = c?.index.get(eid);
  if (!r) return null;
  const file = c.fileOf(r);
  const f = c.files.find((x) => x.rel_path === file);
  const label = f?.kind === 'trail' ? 'Trail' : f?.kind === 'event-history' ? 'Event history' : 'Export';
  const inFindings = c.findings
    .filter((x) => x.ev.some((e) => e.id === eid))
    .map((x) => ({
      id: x.id,
      title: x.title,
      severity: x.severity,
      cleared: isCleared(c, x),
    }));
  return {
    event: r.rec,
    actor: r.actor,
    session_name: r.session,
    sources: label,
    partial: false,
    file,
    findings: inFindings,
    net: ipInfo(r.ip),
  };
}

/* ── Files ─────────────────────────────────────────────────────────────── */
export function files(id, { status = '', limit = 200, offset = 0 } = {}) {
  const c = caseOf(id);
  const all = [...c.files, ...uploads(id)].map((f, i) => ({ id: i + 1, ...f }));
  const counts = all.reduce((m, f) => ((m[f.status] = (m[f.status] ?? 0) + 1), m), {});
  const rows = status ? all.filter((f) => f.status === status) : all;
  return {
    rows: rows.slice(Number(offset) || 0, (Number(offset) || 0) + (Number(limit) || 200)),
    total: rows.length,
    counts,
  };
}

/* ── Upload (screen only: files are fingerprinted and listed) ──────────── */
function kindOf(path) {
  const name = path.split('/').pop();
  if (/_CloudTrail-Digest_/.test(name)) return ['digest', 'CloudTrail digest file'];
  if (/_CloudTrail_/.test(name)) return ['trail', 'CloudTrail trail file'];
  if (/\.(zip|tar|tgz|tar\.gz)$/i.test(name)) return ['archive', 'Archive'];
  if (/\.csv$/i.test(name)) return ['event-history', 'Event history CSV'];
  if (/\.json(\.gz)?$/i.test(name)) return ['export', 'JSON'];
  return ['unknown', 'Not recognised'];
}

export function addUploads(id, list, user) {
  const c = caseOf(id);
  const s = store();
  const known = new Set([...c.files, ...uploads(id)].map((f) => f.sha256));
  const results = [];
  const now = iso(Date.now());
  s.uploads[id] ??= [];
  for (const f of list ?? []) {
    const [kind, format] = kindOf(String(f.path ?? f.name ?? 'file'));
    const dup = f.sha256 && known.has(f.sha256);
    const row = {
      rel_path: String(f.path ?? f.name ?? 'file').slice(0, 400),
      kind,
      format,
      status: dup ? 'duplicate' : 'uploaded',
      account: null,
      region: null,
      sha256: f.sha256 ?? null,
      records: null,
      new_events: 0,
      size: Number(f.size) || 0,
      uploaded_at: now,
      uploaded_by: user?.full_name ?? null,
      note: dup ? 'Same SHA-256 as a file already in the case' : 'Waiting for the assessment server to read it',
    };
    known.add(f.sha256);
    s.uploads[id].push(row);
    results.push(row);
  }
  save();
  return results;
}

/* ── Analysis runs (screen only) ───────────────────────────────────────── */
const jobs = new Map();
export function startAnalysis(id) {
  const c = caseOf(id);
  const running = jobs.get(id);
  if (running?.state === 'running') return running;
  const total = c.rows.length;
  const job = {
    state: 'running',
    stage_no: 1,
    stage: STAGES[0],
    pct: 1,
    done: 0,
    total,
    started: Date.now(),
  };
  jobs.set(id, job);
  if (!total) {
    Object.assign(job, {
      state: 'error',
      error: 'No events in this case yet. Uploaded files are read by the assessment server, which is not connected here.',
    });
    return job;
  }
  const r = rng(Date.now() % 100000);
  const DUR = [300, 1500, 700, 400, 400, 250];
  let k = 0;
  const step = () => {
    if (k >= STAGES.length) {
      const seconds = Math.round(((Date.now() - job.started) / 1000) * 10) / 10;
      store().runs[id] = { ran_at: iso(Date.now()), seconds };
      save();
      const v = verdictOf(c);
      Object.assign(job, {
        state: 'done',
        pct: 100,
        verdict: v.verdict,
        counts: v.counts,
        elapsed: seconds,
        total,
      });
      return;
    }
    Object.assign(job, { stage_no: k + 1, stage: STAGES[k] });
    const ticks = k === 1 ? 10 : 1;
    let tick = 0;
    const each = () => {
      tick += 1;
      if (k === 1) job.done = Math.min(total, Math.round((total * tick) / ticks));
      job.pct = Math.min(99, Math.round(((k + tick / ticks) / STAGES.length) * 100));
      if (tick < ticks) setTimeout(each, DUR[k] / ticks + r.int(0, 40));
      else {
        k += 1;
        setTimeout(step, 60);
      }
    };
    setTimeout(each, DUR[k] / ticks);
  };
  step();
  return job;
}

export function analysisStatus(id) {
  return jobs.get(id) ?? { state: 'idle' };
}

export const NOW_MS = NOW;
