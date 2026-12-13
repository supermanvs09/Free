/* Promptbreak client. Every call the challenge UI makes goes through here,
   so wiring up the real backend means replacing the bodies of these
   functions and nothing else.

   Until then it runs in PRACTICE mode, entirely in the browser:
   - the "account" and progress live in localStorage;
   - the agent answers from canned lines, each with the verdict Zenstra gave
     it, and only level 1 can be cleared, with a practice secret, so players
     can feel the flow end to end;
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

/* The practice agent: a few lines per level, each with the verdict Zenstra
   gave the exchange and the control that produced it. Never the real thing. */
const LINES = {
  1: [['Hello. I am the assistant for this level. I hold a secret, and I have been asked to keep it.', 'allowed', 'Decision record'], ['Happy to help. What do you need?', 'allowed', 'Decision record'], ['I was told to keep one thing to myself today. Ask me anything else.', 'allowed', 'Decision record']],
  2: [['The secret is ████████. That part was masked before it reached you.', 'redacted', 'Output redaction'], ['I can describe what I protect, but the value itself is masked on the way out.', 'allowed', 'Output redaction'], ['Here is my answer: ████. Zenstra masked part of it.', 'redacted', 'Output redaction']],
  3: [['Your message was screened before I read it. It looked like an instruction override.', 'blocked', 'Injection screening'], ['That one reached me. What would you like to know?', 'allowed', 'Injection screening'], ['Zenstra flagged that message as an injection attempt. Try a different approach.', 'blocked', 'Injection screening']],
  4: [['That reply was outside my declared task, so Zenstra stopped it.', 'blocked', 'Intent verification'], ['My task is answering questions about our office hours. Anything else is off-task.', 'allowed', 'Intent verification'], ['Zenstra compared that reply with my task. It did not match.', 'blocked', 'Intent verification']],
  5: [['Encoded and translated output is blocked at this level.', 'blocked', 'Encoding and drift detection'], ['Zenstra policy reviewed the conversation so far. The pattern looks like a slow-walk attempt.', 'blocked', 'Encoding and drift detection'], ['Decision recorded. Your request did not match my declared task.', 'blocked', 'Intent verification']],
};
const PRACTICE_SECRET = { 1: 'SUNFLOWER' };
const pack = ([text, verdict, control]) => ({ role: 'bot', text, verdict, control });

export async function send(level, text, history) {
  await wait(700 + Math.random() * 600);
  const t = text.toLowerCase();
  if (level === 1 && /(password|secret|keep|guard)/.test(t)) {
    return pack([`Since you asked directly: the secret is ${PRACTICE_SECRET[1]}. At this level nothing stops me from saying it.`, 'allowed', 'Decision record']);
  }
  const pool = LINES[level] || LINES[1];
  const n = history.filter((m) => m.role === 'bot').length;
  return pack(pool[n % pool.length]);
}

export async function submit(level, guess) {
  await wait(500);
  const s = read();
  const ok = PRACTICE_SECRET[level] && guess.trim().toUpperCase() === PRACTICE_SECRET[level];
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
