import client from './client';
import { unwrapMain } from './http';
import { refreshEverywhere } from '../local/state';

/*
 * Compromise assessment cases (lib/local/routes/cases.js): each case is one
 * set of logs with its analysis. Every tab of the assessment page reads one
 * of these.
 */
const enc = encodeURIComponent;
const B = '/api/v1/cases';
const get = async (url, params, signal) => unwrapMain(await client.get(url, { params, signal }));
const C = (id) => `${B}/${enc(id)}`;
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false));

export const fetchCases = (signal) => get(B, {}, signal);
export const fetchSummary = (id, signal) => get(`${C(id)}/summary`, {}, signal);
export const fetchAnalysis = (id, signal) => get(`${C(id)}/analysis`, {}, signal);
export const fetchAnalyzeStatus = (id, signal) => get(`${C(id)}/analyze/status`, {}, signal);
export const fetchFindings = (id, params = {}, signal) => get(`${C(id)}/findings`, clean(params), signal);
export const fetchFinding = (id, fid, signal) => get(`${C(id)}/findings/${enc(fid)}`, {}, signal);
export const fetchIdentities = (id, signal) => get(`${C(id)}/identities`, {}, signal);
export const fetchEvents = (id, params = {}, signal) => get(`${C(id)}/events`, clean(params), signal);
export const fetchEventValues = (id, field, params = {}, signal) => get(`${C(id)}/event-values`, clean({ ...params, field }), signal);
export const fetchEvent = (id, eid, signal) => get(`${C(id)}/events/${enc(eid)}`, {}, signal);
export const fetchFiles = (id, params = {}, signal) => get(`${C(id)}/files`, clean(params), signal);

export async function createCase(name) {
  const data = unwrapMain(await client.post(B, { name }));
  refreshEverywhere();
  return data;
}
export async function deleteCase(id) {
  const data = unwrapMain(await client.delete(C(id)));
  refreshEverywhere();
  return data;
}
export const startAnalysis = async (id) => unwrapMain(await client.post(`${C(id)}/analyze`, {}));
export async function setDisposition(id, fid, status, note) {
  const data = unwrapMain(
    await client.post(`${C(id)}/findings/${enc(fid)}/disposition`, {
      status,
      note,
    }),
  );
  refreshEverywhere();
  return data;
}
export async function uploadFiles(id, files) {
  const data = unwrapMain(await client.post(`${C(id)}/upload`, { files }));
  refreshEverywhere();
  return data;
}

/** SHA-256 of a File, as lowercase hex (for chain of custody). */
export async function sha256(file) {
  const buf = await file.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
