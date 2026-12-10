import client from './client';
import { unwrapMain } from './http';
import { refreshEverywhere } from '../local/state';

/*
 * Forensics (lib/local/routes/forensics.js): the analysis of the logs the
 * customer provided, correlated into incidents.
 */
const enc = encodeURIComponent;
const B = '/api/v1/forensics';
const get = async (url, params, signal) => unwrapMain(await client.get(url, { params, signal }));

export const fetchForensicsOverview = (signal) => get(`${B}/overview`, {}, signal);
export const fetchForensicIncident = (id, signal) => get(`${B}/incidents/${enc(id)}`, {}, signal);
export const fetchForensicEvents = (filters = {}, signal) => {
  const params = { limit: filters.limit ?? 50, offset: filters.offset ?? 0 };
  for (const k of ['incident', 'source', 'outcome', 'q']) if (filters[k]) params[k] = filters[k];
  return get(`${B}/events`, params, signal);
};
export const fetchForensicEvent = (id, signal) => get(`${B}/events/${enc(id)}`, {}, signal);
export const fetchForensicDetections = async (signal) => (await get(`${B}/detections`, {}, signal))?.detections ?? [];
export const fetchForensicIndicators = (signal) => get(`${B}/indicators`, {}, signal);
export const fetchForensicSources = (signal) => get(`${B}/sources`, {}, signal);

export async function markForensicStep(incidentId, key, done) {
  const data = unwrapMain(await client.post(`${B}/incidents/${enc(incidentId)}/steps/${enc(key)}`, { done }));
  refreshEverywhere();
  return data;
}
export async function addForensicSource(type, location) {
  const data = unwrapMain(await client.post(`${B}/sources`, { type, location }));
  refreshEverywhere();
  return data;
}

/* Display vocabulary shared by the forensics screens. */
export const SOURCE_LABEL = {
  cloudtrail: 'CloudTrail',
  'cloudtrail-data': 'CloudTrail data event',
  's3-access': 'S3 access log',
  'vpc-flow': 'VPC Flow Logs',
  'code-scan': 'Code scan',
  'credential-report': 'Credential report',
  bedrock: 'Bedrock invocation log',
};
export const VERDICT = {
  confirmed: { label: 'Confirmed compromise', tone: 'critical' },
  attempted: { label: 'Attempted, contained by permissions', tone: 'medium' },
  review: { label: 'Needs review', tone: 'brand' },
};
export const STATUS = {
  open: { label: 'Open', tone: 'critical' },
  review: { label: 'Under review', tone: 'brand' },
  contained: { label: 'Contained', tone: 'medium' },
  closed: { label: 'Closed', tone: 'low' },
};
export const SEVERITY = {
  critical: { label: 'Critical', tone: 'critical' },
  high: { label: 'High', tone: 'high' },
  medium: { label: 'Medium', tone: 'medium' },
  low: { label: 'Low', tone: 'low' },
};

/** Every event in the window (normal activity included) and the findings over them. */
export const fetchForensicsDataset = (signal) => get(`${B}/dataset`, {}, signal);
