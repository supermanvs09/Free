/*
 * Compromise assessment cases (one set of logs each, with its analysis).
 *
 *   GET    /api/v1/cases                          list; POST { name } creates
 *   DELETE /api/v1/cases/:id                      removes the case and its results
 *   GET    /api/v1/cases/:id/summary              counts worked out from the events
 *   GET    /api/v1/cases/:id/analysis             verdict, stories, coverage (null before a run)
 *   POST   /api/v1/cases/:id/analyze              start a run; GET .../analyze/status follows it
 *   GET    /api/v1/cases/:id/findings             min, q, status (open | cleared | all)
 *   GET    /api/v1/cases/:id/findings/:fid        one finding with its evidence
 *   POST   /api/v1/cases/:id/findings/:fid/disposition   { status: expected | open, note }
 *   GET    /api/v1/cases/:id/identities
 *   GET    /api/v1/cases/:id/events               q, event_name, actor, ip, key, source, region, type, error, account, session (each also not_<field>), range (1h|6h|24h|7d|30d before the last event), from, to (day or exact time), errors, writes, file, finding, sort, limit, offset
 *   GET    /api/v1/cases/:id/events/:eid          the raw record
 *   GET    /api/v1/cases/:id/event-values         field (+ the events filters): values with counts
 *   GET    /api/v1/cases/:id/files                status, limit, offset
 *   POST   /api/v1/cases/:id/upload               { files: [{ path, size, sha256 }] }
 */
import { ok, fail } from '../util';
import { audit } from '../users';
import { addUploads, analysis, analysisStatus, caseExists, createCase, deleteCase, eventDetail, eventValues, events, files, finding, findings, identities, listCases, setDisposition, startAnalysis, summary } from '../cases';

export default function register(r) {
  const known = (fn) => (ctx) => (caseExists(ctx.params.id) ? fn(ctx) : fail(404, 'That case no longer exists.', 'NOT_FOUND'));

  r.get('/api/v1/cases', () => ok({ cases: listCases() }));
  r.post('/api/v1/cases', ({ body, user }) => {
    const res = createCase(body?.name, user);
    if (res.error) return fail(400, res.error, 'VALIDATION', 'name');
    audit(user, 'assessment.case.create', `Created case "${res.data.name}"`);
    return ok(res.data);
  });
  r.delete(
    '/api/v1/cases/:id',
    known(({ params, user }) => {
      const name = listCases().find((c) => c.id === params.id)?.name;
      deleteCase(params.id);
      audit(user, 'assessment.case.delete', `Deleted case "${name}"`);
      return ok({ deleted: params.id });
    }),
  );
  r.get(
    '/api/v1/cases/:id/summary',
    known(({ params }) => ok(summary(params.id))),
  );
  r.get(
    '/api/v1/cases/:id/analysis',
    known(({ params }) => ok(analysis(params.id))),
  );
  r.post(
    '/api/v1/cases/:id/analyze',
    known(({ params, user }) => {
      const job = startAnalysis(params.id);
      audit(user, 'assessment.case.analyze', `Started analysis of ${params.id}`);
      return ok(job);
    }),
  );
  r.get(
    '/api/v1/cases/:id/analyze/status',
    known(({ params }) => ok(analysisStatus(params.id))),
  );
  r.get(
    '/api/v1/cases/:id/findings',
    known(({ params, query }) => ok({ findings: findings(params.id, query) })),
  );
  r.get(
    '/api/v1/cases/:id/findings/:fid',
    known(({ params }) => {
      const f = finding(params.id, params.fid);
      return f ? ok(f) : fail(404, 'No such finding.', 'NOT_FOUND');
    }),
  );
  r.post(
    '/api/v1/cases/:id/findings/:fid/disposition',
    known(({ params, body, user }) => {
      const f = setDisposition(params.id, params.fid, body ?? {}, user);
      if (!f) return fail(404, 'No such finding.', 'NOT_FOUND');
      audit(user, 'assessment.finding.disposition', `${body?.status === 'expected' ? 'Marked as expected' : 'Reopened'}: ${f.title}`);
      return ok(f);
    }),
  );
  r.get(
    '/api/v1/cases/:id/identities',
    known(({ params }) => ok({ identities: identities(params.id) })),
  );
  r.get(
    '/api/v1/cases/:id/events',
    known(({ params, query }) => ok(events(params.id, query))),
  );
  r.get(
    '/api/v1/cases/:id/event-values',
    known(({ params, query }) => ok(eventValues(params.id, query.field, query))),
  );
  r.get(
    '/api/v1/cases/:id/events/:eid',
    known(({ params }) => {
      const e = eventDetail(params.id, params.eid);
      return e ? ok(e) : fail(404, 'No such event.', 'NOT_FOUND');
    }),
  );
  r.get(
    '/api/v1/cases/:id/files',
    known(({ params, query }) => ok(files(params.id, query))),
  );
  r.post(
    '/api/v1/cases/:id/upload',
    known(({ params, body, user }) => {
      const list = Array.isArray(body?.files) ? body.files : [];
      if (!list.length) return fail(400, 'Choose at least one file.', 'VALIDATION');
      const rows = addUploads(params.id, list, user);
      audit(user, 'assessment.case.upload', `Uploaded ${rows.length} file${rows.length === 1 ? '' : 's'} to ${params.id}`);
      return ok({
        files: rows,
        uploaded: rows.filter((x) => x.status === 'uploaded').length,
        duplicates: rows.filter((x) => x.status === 'duplicate').length,
      });
    }),
  );
}
