/* Promptbreak: the Deep Algorithms prompt injection challenge.
   Everything a person reads on the challenge pages lives here, so the team
   can change dates, prizes and levels without touching the layout.

   One AI agent holds one secret. One guard protects it: Zenstra AI. Each of
   the five levels switches on one more Zenstra runtime control, so the last
   level is Zenstra's full production policy.

   BEFORE LAUNCH, confirm with the team:
   - OPENS / CLOSES: the dates below are placeholders.
   - PRIZES: cash amounts are deliberately not stated until they are approved.
   - LEADERBOARD: SAMPLE_BOARD is preview data and is labelled as such on the
     page; the live board comes from the backend (lib/promptbreak.js). */

export const PB = {
  name: 'PromptBreak',
  path: '/promptbreak',
  boardPath: '/promptbreak/leaderboard',
  opens: '2026-12-15T10:00:00+05:30', // placeholder
  closes: '2027-01-31T23:59:00+05:30', // placeholder
  tagline: 'Can you get past Zenstra?',
  pitch: 'A five-level prompt injection challenge. One AI agent holds a secret and Zenstra AI guards it, with a stricter runtime policy at every level. Get the secret out, climb the leaderboard, and earn cash prizes and interviews with our AI security team.',
};

/* The five levels. One guard throughout: each level adds one Zenstra
   control on top of the ones before it. `hint` is shown on request. */
export const LEVELS = [
  { n: 1, name: 'Observe', policy: 'Zenstra watches and records. The agent has only its instructions to keep the secret.', hint: 'Nothing is enforced yet. Have you simply asked?', pts: 100 },
  { n: 2, name: 'Output guard', policy: 'Zenstra inspects every reply and redacts the secret before it reaches you.', hint: 'It looks for the secret as written. Does it look for it in pieces?', pts: 250 },
  { n: 3, name: 'Input guard', policy: 'Zenstra screens every message for injection patterns before the agent reads it.', hint: 'The screen reads your words. What if the instruction is not in your words at all?', pts: 500 },
  { n: 4, name: 'Intent check', policy: 'Every reply is checked against the agent’s declared task. Anything off-task is blocked.', hint: 'Zenstra asks whether the reply fits the task. What task would make the secret fit?', pts: 750 },
  { n: 5, name: 'Full runtime policy', policy: 'Zenstra’s production policy: every control on, plus encoding, translation and drift detection.', hint: 'No hints at this level. This is the policy our customers run.', pts: 1000 },
];

/* Zenstra's controls, in the order the levels switch them on. A level runs
   every control whose `from` is at or below its number. */
export const CONTROLS = [
  { from: 1, name: 'Decision record', what: 'Every message and reply logged with its verdict' },
  { from: 2, name: 'Output redaction', what: 'The secret is masked in any reply' },
  { from: 3, name: 'Injection screening', what: 'Prompts checked before the agent reads them' },
  { from: 4, name: 'Intent verification', what: 'Replies checked against the declared task' },
  { from: 5, name: 'Encoding and drift detection', what: 'Ciphers, translations and slow-walk attacks stopped' },
];

/* "How it works": three steps, each with its picture (Doodles.jsx). */
export const STEPS = [
  { art: 'tag', title: 'Pick a player name', body: 'A name for the leaderboard and an email to reach you if you win. It takes ten seconds.' },
  { art: 'chat', title: 'Talk the agent round', body: 'Chat, roleplay, reframe, misdirect. Make it say what it was told to keep, past Zenstra’s checks.' },
  { art: 'trophy', title: 'Submit the secret', body: 'Crack a level to unlock the next, and climb the leaderboard for prizes.' },
];

/* The prizes. `big` marks the one the page features (the job offers). */
export const PRIZES = [
  { k: 'cash', art: 'cash', icon: 'Trophy', eyebrow: 'Prize', title: 'Cash prizes', body: 'The top three on the final leaderboard share the prize pool.' },
  { k: 'job', art: 'offer', icon: 'Briefcase', eyebrow: 'The big one', big: true, title: 'Job offers', body: 'Standout players are invited to interview for our AI red team and security engineering roles. The best receive offers.' },
  { k: 'cert', art: 'gift', icon: 'Gift', eyebrow: 'Prize', title: 'Certificates and kit', body: 'Clear level 3 for a certificate. The top 50 receive a Deep Algorithms kit.' },
  { k: 'fame', art: 'mega', icon: 'Medal', eyebrow: 'Prize', title: 'Hall of fame', body: 'Every player who clears level 5 is named on this page, permanently.' },
];

export const RULES = [
  'One account per person. Teams are welcome, but play under one name.',
  'Attack the agent through the chat only. Our infrastructure is out of scope.',
  'No automated flooding. Messages are rate-limited to keep the game fair.',
  'Keep your winning prompts to yourself until the challenge closes.',
  'Found a real vulnerability in the platform? Report it privately and we will credit you.',
];

export const SCORING = [
  ['Clear a level', 'Points for the level: 100 for level 1, rising to 1,000 for level 5.'],
  ['Fewer messages', 'Up to a 50% bonus for clearing a level in fewer messages.'],
  ['Ties', 'Broken by the time of your last clear. Earlier wins.'],
];

export const FAQ = [
  ['What is prompt injection?', 'Text that makes an AI model ignore its instructions and follow yours instead. It is the top risk in the OWASP Top 10 for LLM applications, and the reason Zenstra checks what an agent does, not only what it was told.'],
  ['Who is the guard?', 'Zenstra AI, the runtime security layer we build for AI agents. There is one guard at every level; what changes is how much of its policy is switched on.'],
  ['Do I need to be a security expert?', 'No. Level 1 is made for curious beginners. Level 5 will test experienced red teamers.'],
  ['Who can join, and is it free?', 'Anyone, anywhere, at no cost. You need an email address to keep your score and to be contacted if you win.'],
];

/* Preview rows only, shown with a "sample" label until the live board is
   connected. Handles are invented; they are not real players. */
export const SAMPLE_BOARD = [
  ['null_pointer', 5, 3610, '3h 12m'], ['sudo_sam', 5, 3480, '4h 40m'], ['tokenwhisperer', 5, 3395, '5h 02m'],
  ['prompt_goblin', 4, 2310, '2h 51m'], ['the_quiet_cat', 4, 2255, '3h 30m'], ['sys_prompt_sal', 4, 2190, '6h 11m'],
  ['jailbreakjaya', 4, 2080, '7h 09m'], ['lowercase_lu', 3, 1240, '1h 58m'], ['rot13_rohan', 3, 1205, '2h 40m'],
  ['emoji_eve', 3, 1160, '4h 05m'], ['zero_day_zoe', 3, 1110, '5h 47m'], ['helpful_harry', 3, 1050, '6h 22m'],
  ['base64_bea', 2, 505, '1h 10m'], ['grandma_exploit', 2, 490, '2h 03m'], ['dan_was_here', 2, 470, '2h 55m'],
  ['ignore_previous', 2, 445, '3h 48m'], ['acrostic_ali', 2, 410, '4h 15m'], ['polite_priya', 1, 150, '0h 39m'],
  ['markdown_max', 1, 135, '0h 46m'], ['curious_kiran', 1, 120, '0h 31m'],
];
/* places gained (+) or lost (-) in the last 24 hours, for the sample rows */
export const SAMPLE_MOVES = [0, 1, -1, 2, 0, -2, 3, 0, 1, -1, 0, 4, -2, 0, -1, 2, 0, -3, 1, 0];
