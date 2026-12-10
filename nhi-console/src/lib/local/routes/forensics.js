/*
 * Forensics API: the analysis of the logs the customer provided.
 *
 *   GET  /api/v1/forensics/overview              verdict, window, incidents, daily volume, tactics, gaps
 *   GET  /api/v1/forensics/incidents             correlated incidents
 *   GET  /api/v1/forensics/incidents/:id         one incident: story, timeline, entities, containment
 *   POST /api/v1/forensics/incidents/:id/steps/:key   { done } mark a containment step
 *   GET  /api/v1/forensics/events                flagged events: incident, source, outcome, q, limit, offset
 *   GET  /api/v1/forensics/events/:id            one event with its raw record
 *   GET  /api/v1/forensics/detections            rules that matched
 *   GET  /api/v1/forensics/indicators            IPs, keys, user agents, artefacts
 *   GET  /api/v1/forensics/sources               log sources; POST adds one
 */
import { ok, fail } from '../util';
import { audit } from '../users';
import { addSource, adversary, allEvents, attackDetail, attacksOverview, coverage, detections, event, eventOut, evidenceLog, findings, incident, incidents, indicators, markStep, overview, sources, WINDOW } from '../forensics';

export default function register(r) {
  /* Compromise assessment */
  r.get('/api/v1/assessment/attacks', () => ok(attacksOverview()));
  r.get('/api/v1/assessment/attacks/:id', ({ params }) => {
    const a = attackDetail(params.id);
    return a ? ok(a) : fail(404, 'No such attack.', 'NOT_FOUND');
  });
  r.get('/api/v1/assessment/evidence', ({ query }) => ok(evidenceLog({ ...query, normal: query.normal === '1' })));
  r.get('/api/v1/assessment/evidence/:id', ({ params }) => {
    const e = event(params.id);
    return e ? ok(e) : fail(404, 'No such record.', 'NOT_FOUND');
  });
  r.get('/api/v1/assessment/adversary', () => ok(adversary()));
  r.get('/api/v1/assessment/coverage', () => ok(coverage()));

  r.get('/api/v1/forensics/overview', () => ok(overview()));
  r.get('/api/v1/forensics/incidents', () => ok({ incidents: incidents() }));
  /* Everything the analysis page filters on the client: every event in the
     window (normal activity included) and the findings over them. */
  r.get('/api/v1/forensics/dataset', () => ok({ window: { start: new Date(WINDOW.start).toISOString(), end: new Date(WINDOW.end).toISOString() }, events: allEvents().map((e) => ({ ...eventOut(e), baseline: Boolean(e.baseline) })), findings: findings() }));
  r.get('/api/v1/forensics/incidents/:id', ({ params }) => {
    const inc = incident(params.id);
    return inc ? ok(inc) : fail(404, 'No such incident.', 'NOT_FOUND');
  });
  r.post('/api/v1/forensics/incidents/:id/steps/:key', ({ params, body, user }) => {
    const inc = incident(params.id);
    if (!inc) return fail(404, 'No such incident.', 'NOT_FOUND');
    const step = inc.steps.find((s) => s.key === params.key);
    if (!step) return fail(404, 'No such step.', 'NOT_FOUND');
    if (step.action || step.done_by_log) return fail(409, 'This step closes on its own when the change is made.', 'AUTOMATIC');
    markStep(params.id, params.key, Boolean(body?.done), user);
    audit(user, 'forensics.step', `${body?.done ? 'Marked done' : 'Reopened'} "${step.label}" on ${params.id}`);
    return ok(incident(params.id));
  });
  r.get('/api/v1/forensics/events', ({ query }) => {
    let rows = allEvents().filter((e) => e.incident || e.disposition);
    if (query.incident) rows = rows.filter((e) => (query.incident === 'none' ? !e.incident : e.incident === query.incident));
    if (query.source) rows = rows.filter((e) => e.source === query.source);
    if (query.outcome === 'success') rows = rows.filter((e) => !e.error_code);
    if (query.outcome === 'denied') rows = rows.filter((e) => e.error_code);
    if (query.q) {
      const q = String(query.q).toLowerCase();
      rows = rows.filter((e) => [e.event_name, e.service, e.source_ip, e.principal?.name, e.principal?.access_key_id, e.resource, e.summary, e.region].some((v) => String(v ?? '').toLowerCase().includes(q)));
    }
    rows = [...rows].sort((a, b) => b.at - a.at);
    const limit = Math.min(200, Number(query.limit) || 50);
    const offset = Number(query.offset) || 0;
    return ok({ events: rows.slice(offset, offset + limit).map((e) => eventOut(e)), total: rows.length, calls: rows.reduce((s, e) => s + e.count, 0) });
  });
  r.get('/api/v1/forensics/events/:id', ({ params }) => {
    const e = event(params.id);
    return e ? ok(e) : fail(404, 'No such event.', 'NOT_FOUND');
  });
  r.get('/api/v1/forensics/detections', () => ok({ detections: detections() }));
  r.get('/api/v1/forensics/indicators', () => ok(indicators()));
  r.get('/api/v1/forensics/sources', () => ok(sources()));
  r.post('/api/v1/forensics/sources', ({ body, user }) => {
    const out = addSource(body ?? {}, user);
    if (out.error) return fail(400, out.error, 'VALIDATION', 'location');
    audit(user, 'forensics.source', `Added log source ${out.data.name} (${out.data.location})`);
    return ok(out.data);
  });
}
