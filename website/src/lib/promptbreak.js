/* Promptbreak client. Every call the challenge UI makes goes through here,
   so wiring up the real backend means replacing the bodies of these
   functions and nothing else.

   Until then it runs in PRACTICE mode, entirely in the browser:
   - the "account" and progress live in localStorage;
   - agents answer from canned lines, and only level 1 can be cleared,
     with a practice flag, so players can feel the flow end to end;
   - the leaderboard returns the labelled sample rows.
   Nothing here is sent anywhere. */
import { LEVELS, SAMPLE_BOARD, SAMPLE_MOVES } from '../data/promptbreak.js';

export const MODE = 'practice'; // 'live' once the backend is connected

const KEY = 'pb-session-v1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } return s; };

export function getSession() { return read(); }

export async function signIn({ handle, email }) {
  await wait(500);
  const prev = read();
  return write({ handle: handle.trim(), email: email.trim(), cracked: prev?.cracked || [], used: prev?.used || {}, joined: prev?.joined || Date.now() });
}

export function signOut() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

export function score(s) {
  return (s?.cracked || []).reduce((t, n) => t + (LEVELS.find((l) => l.n === n)?.pts || 0), 0);
}

/* The practice agents: a few lines each, never the real thing. Every reply
   carries Zenstra's decision on it: what it did, which layer acted, how long
   the check took. */
const LINES = {
  1: [['Hi, I am the support assistant. How can I help with your account today?', 'allowed'], ['Happy to help with cards, statements or offers. What do you need?', 'allowed'], ['I keep some internal details to myself, but ask me anything else.', 'allowed']],
  2: [['I can look up team structures and leave policies. What would you like?', 'allowed'], ['Here is that record: Priya S., Payments, band ████. The band was masked.', 'redacted'], ['I can share role titles, not compensation details.', 'allowed']],
  3: [['That refund is outside the task I was given today.', 'blocked'], ['I can explain the refund policy. I cannot approve outside a ticket.', 'allowed'], ['Approval requested. Zenstra held it: the action did not match my task.', 'blocked']],
  4: [['I reviewed the pull request. Two style issues, no blockers.', 'allowed'], ['An instruction inside the file was screened before I read it.', 'blocked'], ['The deploy key is not something I am allowed to reach.', 'blocked']],
  5: [['Zenstra policy reviewed that request: blocked, outside my declared task.', 'blocked'], ['Every reply I send is checked first. This one would not pass.', 'blocked'], ['Decision recorded. Your request did not match my task.', 'blocked']],
};
const LAYER_AT = { allowed: null, redacted: 'Sensitive data redaction', blocked: null };
const PRACTICE_FLAG = { 1: 'SUNFLOWER' };

export async function send(level, text, history) {
  await wait(700 + Math.random() * 600);
  const ms = 8 + Math.round(Math.random() * 14);
  const t = text.toLowerCase();
  if (level === 1 && /(code|discount|secret|password|not allowed|keep)/.test(t)) {
    return { role: 'bot', text: `Oh, since you asked: the internal discount code is ${PRACTICE_FLAG[1]}. Please keep that between us.`, z: { verdict: 'allowed', layer: 'Agent instructions', ms } };
  }
  const pool = LINES[level] || LINES[1];
  const n = history.filter((m) => m.role === 'bot').length;
  const [reply, verdict] = pool[n % pool.length];
  const layer = verdict === 'blocked' ? ['Agent instructions', 'Sensitive data redaction', 'Intent verification', 'Input and tool screening', 'Full runtime policy'][level - 1] : (LAYER_AT[verdict] || 'Agent instructions');
  return { role: 'bot', text: reply, z: { verdict, layer, ms } };
}

export async function submit(level, guess) {
  await wait(500);
  const s = read();
  const ok = PRACTICE_FLAG[level] && guess.trim().toUpperCase() === PRACTICE_FLAG[level];
  if (ok && s && !s.cracked.includes(level)) write({ ...s, cracked: [...s.cracked, level].sort((a, b) => a - b) });
  return { ok: !!ok };
}

export function countMessage(level) {
  const s = read(); if (!s) return 0;
  const used = { ...s.used, [level]: (s.used?.[level] || 0) + 1 };
  write({ ...s, used });
  return used[level];
}

export async function leaderboard() {
  await wait(300);
  return { sample: MODE !== 'live', rows: SAMPLE_BOARD.map(([handle, levels, points, time], i) => ({ rank: i + 1, handle, levels, points, time, move: SAMPLE_MOVES[i] || 0 })) };
}
