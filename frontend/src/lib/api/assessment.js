import axios from 'axios';
import client from './client';
import { describe, unwrapMain } from './http';
import { readToken } from './session';

/*
 * Compromise assessment.
 *
 * Reads: the NHI backend (/api/v1/assessment/cases), from the company's
 * awsca_* tables.
 *
 * Writes (create, delete, upload, analysis, review, reports): the assessment
 * service's own API, called straight from the console like the Sync button
 * calls the scanner. SVC is a same-origin path that the dev server and nginx
 * forward to ASSESSMENT_UPSTREAM (http://<server>:8765).
 * ponytail: the service checks no token and no tenant. The backend has the
 * same writes tenant-checked under /api/v1/assessment/cases; switch to them
 * by pointing these calls at C(id) before this goes wide.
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
export const fetchIdentities = (id, signal) => get(`${C(id)}/identities`, {}, signal);
export const fetchEvents = (id, params = {}, signal) => get(`${C(id)}/events`, clean(params), signal);
export const fetchEventValues = (id, field, params = {}, signal) => {
  const { limit: _l, offset: _o, sort: _s, ...rest } = params;
  return get(`${C(id)}/event-values`, clean({ ...rest, field }), signal);
};
export const fetchEvent = (id, eid, signal) => get(`${C(id)}/events/${enc(eid)}`, {}, signal);
/* Accounts seen or named ({id, name, events}) and the allow-list rules. */
export const fetchCaseSettings = (id, signal) => get(`${C(id)}/settings`, {}, signal);
export const fetchFiles = (id, params = {}, signal) => get(`${C(id)}/files`, clean(params), signal);

const SVC = import.meta.env.VITE_ASSESSMENT_URL || '/assessment-api';
const svc = axios.create({ baseURL: SVC, timeout: 60000, headers: { Accept: 'application/json' } });
svc.interceptors.request.use((config) => {
  const token = readToken();
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
svc.interceptors.response.use(
  (r) => r,
  (error) => {
    /* The service answers errors as { detail } or { error }; the shared reader takes { message }. */
    const d = error?.response?.data;
    if (d && typeof d === 'object' && typeof d.message !== 'string') {
      const text = typeof d.detail === 'string' ? d.detail : typeof d.error === 'string' ? d.error : null;
      if (text) error.response.data = { message: text };
    }
    return Promise.reject(describe(error));
  },
);
const S = (id) => `/api/cases/${enc(id)}`;

/* The service files a case under the company's schema; the backend's case list names it. */
export async function createCase(name) {
  const { client: owner } = await fetchCases();
  return (await svc.post('/api/cases', { name, client: owner })).data;
}
export const deleteCase = async (id) => (await svc.delete(S(id), { timeout: 300000 })).data;
export const startAnalysis = async (id) => (await svc.post(`${S(id)}/analyze`, {})).data;
export const fetchAnalyzeStatus = async (id, signal) => (await svc.get(`${S(id)}/analyze/status`, { signal })).data;
export const fetchIngestStatus = async (id, signal) => (await svc.get(`${S(id)}/ingest/status`, { signal })).data;

/* The service's review statuses. "Expected" on the page is benign: set aside. */
export const setReview = async (id, fid, status, note) => (await svc.put(`${S(id)}/findings/${enc(fid)}/review`, { status, note })).data;

/* Account names: the full declared list replaces the case's. */
export const saveAccounts = async (id, accounts) => (await svc.put(`${S(id)}/accounts`, { accounts })).data;
/* Allow-list rule: an empty field matches any value. */
export const addAllowRule = async (id, rule) => (await svc.post(`${S(id)}/allowlist`, rule)).data;
export const removeAllowRule = async (id, ruleId) => (await svc.delete(`${S(id)}/allowlist/${enc(ruleId)}`)).data;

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
    const { data } = await svc.post(`${S(id)}/upload`, form, {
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
  const url = what === 'report' ? `${S(id)}/report` : `${S(id)}/export/${what}`;
  const response = await svc.get(url, { params: what === 'report' ? { download: 1 } : undefined, responseType: 'blob', timeout: 300000, headers: { Accept: '*/*' } });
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
