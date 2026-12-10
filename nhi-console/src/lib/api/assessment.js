import client from './client';
import { unwrapMain } from './http';
import { refreshEverywhere } from '../local/state';

/*
 * Compromise assessment (lib/local/routes/forensics.js): the attacks found
 * in the logs the customer provided, told step by step with their evidence.
 */
const enc = encodeURIComponent;
const B = '/api/v1/assessment';
const get = async (url, params, signal) => unwrapMain(await client.get(url, { params, signal }));

export const fetchAttacks = (signal) => get(`${B}/attacks`, {}, signal);
export const fetchAttack = (id, signal) => get(`${B}/attacks/${enc(id)}`, {}, signal);
export const fetchEvidence = (filters = {}, signal) => {
  const params = { limit: filters.limit ?? 100 };
  for (const k of ['attack', 'source', 'result', 'q']) if (filters[k]) params[k] = filters[k];
  if (filters.normal) params.normal = '1';
  return get(`${B}/evidence`, params, signal);
};
export const fetchRecord = (id, signal) => get(`${B}/evidence/${enc(id)}`, {}, signal);
export const fetchAdversary = (signal) => get(`${B}/adversary`, {}, signal);
export const fetchCoverage = (signal) => get(`${B}/coverage`, {}, signal);

export async function setStepDone(attackId, key, done) {
  const data = unwrapMain(await client.post(`/api/v1/forensics/incidents/${enc(attackId)}/steps/${enc(key)}`, { done }));
  refreshEverywhere();
  return data;
}
export async function connectLogs(type, location) {
  const data = unwrapMain(await client.post('/api/v1/forensics/sources', { type, location }));
  refreshEverywhere();
  return data;
}
