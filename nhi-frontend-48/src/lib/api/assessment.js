import client from './client';
import { unwrapMain } from './http';

/*
 * Compromise assessment.
 *
 * Reads: the NHI backend (/api/v1/assessment/cases), from the company's
 * awsca_* tables.
 *
 * Writes (create, delete, upload, analysis, review, settings, reports): the
 * NHI backend as well, which checks the caller's company and then calls the
 * assessment service on the private network.
 */
const enc = encodeURIComponent;
const B = '/api/v1/assessment/cases';
const C = (id) => `${B}/${enc(id)}`;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false));
const get = async (url, params, signal) => unwrapMain(await client.get(url, { params, signal }));

/* Whether the company has the product (nhi_global.tenants.aws_compromise). */
export const fetchAssessmentEnabled = async (signal) => Boolean((await get('/api/v1/assessment/enabled', {}, signal))?.enabled);
export const fetchCases = (signal) => get(B, {}, signal);
export const fetchSummary = (id, signal) => get(`${C(id)}/summary`, {}, signal);
export const fetchAnalysis = async (id, signal) => (await get(`${C(id)}/analysis`, {}, signal)) ?? null;
export const fetchFindings = (id, params = {}, signal) => get(`${C(id)}/findings`, clean(params), signal);
export const fetchFinding = (id, fid, signal) => get(`${C(id)}/findings/${enc(fid)}`, {}, signal);
/* The backend answers a bare list; the page reads { identities }. */
export const fetchIdentities = async (id, signal) => {
  const d = await get(`${C(id)}/identities`, {}, signal);
  return { identities: Array.isArray(d) ? d : (d?.identities ?? []) };
};
export const fetchEvents = (id, params = {}, signal) => get(`${C(id)}/events`, clean(params), signal);
export const fetchEventValues = (id, field, params = {}, signal) => {
  const { limit: _l, offset: _o, sort: _s, ...rest } = params;
  return get(`${C(id)}/event-values`, clean({ ...rest, field }), signal);
};
export const fetchEvent = (id, eid, signal) => get(`${C(id)}/events/${enc(eid)}`, {}, signal);
/* Accounts seen or named ({id, name, events}) and the allow-list rules. */
export const fetchCaseSettings = (id, signal) => get(`${C(id)}/settings`, {}, signal);
export const fetchFiles = (id, params = {}, signal) => get(`${C(id)}/files`, clean(params), signal);

/*
 * Writes go through the NHI backend too (/api/v1/assessment/cases/...): it
 * checks the login and that the case belongs to the caller's company, then
 * calls the assessment service on the private network. The service itself has
 * no login, so the browser never reaches it directly.
 */
const post = async (url, body, config) => unwrapMain(await client.post(url, body, config));
const put = async (url, body, config) => unwrapMain(await client.put(url, body, config));
const del = async (url, config) => unwrapMain(await client.delete(url, config));

/* The backend files the case under the caller's company; the browser does not choose it. */
export const createCase = (name) => post(B, { name }, { timeout: 60000 });
export const deleteCase = (id) => del(C(id), { timeout: 300000 });
export const startAnalysis = (id) => post(`${C(id)}/analyze`, {}, { timeout: 60000 });
export const fetchAnalyzeStatus = (id, signal) => get(`${C(id)}/analyze/status`, {}, signal);
export const fetchIngestStatus = (id, signal) => get(`${C(id)}/ingest/status`, {}, signal);

/* The service's review statuses. "Expected" on the page is benign: set aside. */
export const setReview = (id, fid, status, note) => put(`${C(id)}/findings/${enc(fid)}/review`, { status, note });

/* Account names: the full declared list replaces the case's. */
export const saveAccounts = (id, accounts) => put(`${C(id)}/accounts`, { accounts });
/* Allow-list rule: an empty field matches any value. */
export const addAllowRule = (id, rule) => post(`${C(id)}/allowlist`, rule);
export const removeAllowRule = (id, ruleId) => del(`${C(id)}/allowlist/${enc(ruleId)}`);

/**
 * Sends the files in batches (one request per ~200 MB or 100 files), each
 * as multipart files + paths, and reports bytes sent. The service answers a
 * batch once its events are stored.
 */
const BATCH_BYTES = 200 * 1024 * 1024;
const BATCH_FILES = 100;
export async function uploadFiles(id, list, onProgress) {
  const total = list.reduce((s, x) => s + x.file.size, 0);
  const batches = [];
  let cur = [];
  let size = 0;
  for (const x of list) {
    if (cur.length && (size + x.file.size > BATCH_BYTES || cur.length >= BATCH_FILES)) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(x);
    size += x.file.size;
  }
  if (cur.length) batches.push(cur);
  const results = [];
  let sent = 0;
  for (const batch of batches) {
    const form = new FormData();
    for (const x of batch) form.append('files', x.file, x.file.name);
    form.append('paths', JSON.stringify(batch.map((x) => x.path)));
    const before = sent;
    const data = await post(`${C(id)}/upload`, form, {
      /* Not the client's JSON default: axios would turn the form into JSON. The browser adds the boundary. */
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 0,
      onUploadProgress: (e) => onProgress?.({ sent: before + (e.loaded ?? 0), total }),
    });
    sent = before + batch.reduce((s, x) => s + x.file.size, 0);
    onProgress?.({ sent, total });
    results.push(...(data?.results ?? []));
  }
  return { results };
}

const EXPORTS = new Set(['case.xlsx', 'findings.csv', 'findings.json']);
/** Downloads a file the service builds (report.html, case.xlsx, findings.csv). */
export async function downloadCaseFile(id, what) {
  if (what !== 'report' && !EXPORTS.has(what)) throw new Error('Unknown export.');
  const url = what === 'report' ? `${C(id)}/report` : `${C(id)}/export/${what}`;
  const response = await client.get(url, { params: what === 'report' ? { download: 1 } : undefined, responseType: 'blob', timeout: 300000, headers: { Accept: '*/*' } });
  const match = /filename="?([^";]+)"?/i.exec(response.headers?.['content-disposition'] ?? '');
  const filename = match?.[1] || (what === 'report' ? `${id}-report.html` : `${id}-${what}`);
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  return filename;
}
