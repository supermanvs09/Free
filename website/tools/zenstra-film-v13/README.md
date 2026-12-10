# Zenstra Deep Govern · film v12

A 1:47 product film. The structure, pacing and motion follow a reference launch film the client supplied. The script, product screens and brand are Zenstra's own; no line, screen or logo was copied.

## Story (17 lines, `script.json`)

| Beat | Line | Picture |
|---|---|---|
| Hook | "Let's talk about agents." | Word list, a giant gradient "Agents." sweeps across, then agent orbs at work (Planning…, Reading…) |
| Everywhere | "They're in every workflow now…" | Halftone field of agent dots spreading from the centre, then 1 s glimpses: payments, a pull request, a support reply |
| Not people | "But an agent isn't an employee." | Scattered words assemble; "isn't" turns red |
| Skipped | "It never signed the security policy…" | Agents stream past a Security policy panel (Skipped ✕) and an Access review panel |
| Their way | "It just gets the job done. Its own way." | Dots orbit "Thinking…", collapse into a "Done." pill |
| Loose | "So it grabs any tool…" | Tools turn red on a path, borrowed identities, PII rows read, a red −$ counter |
| Question | "So what if every action had to earn its way through? It can." | Word-by-word type, a giant "It can.", whose full stop blooms into the product |
| Reveal | "Zenstra Deep Govern. Secure every agent. Verify every intent." | Logo on a soft sky stage, tagline, the ring of surfaces it governs |
| Product | discover, identity, hold, intent, record, cloud | AI agents and MCP servers tables (risk, unapproved); owner binding; grant gateway with a 15-minute grant; a payout held and approved; a hidden instruction blocked; the hash-chained decision record; the in-VPC flow |
| Close | "So your agents move fast, and your people stay in control." | Navy stage, slot word, check pill |
| End | "Zenstra Deep Govern. Secure every agent." | A light rises and becomes the mark; zenstra.ai, Deep Algorithms, SOC 2 Type II / ISO 27001 / 42001 / 27701 (silent) |

No burned-in captions (as in the reference); `captions.vtt` is still written.

## Build

```
VO=<voice dir> KOKORO=<kokoro dir> python3 voice.py --all       # narration -> timeline.json, vo.wav
SUB=2 OUT=<out> node render.mjs film                             # frames with 180-degree motion blur -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <voice dir>/vo.wav <mixkit 593.mp3> <mixkit sfx dir>   # -> zenstra-deep-govern-v12.mp4, -14 LUFS
```

`OUT=<out> node render.mjs stills 12.5 40` renders single frames for checking.
Music: Mixkit 593, started 24.9 s in so its first build lands on the Zenstra reveal. Effects: Mixkit 1489, 1490, 166, 2358, 2568, 2575.
