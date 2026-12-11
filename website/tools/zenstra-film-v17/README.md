# Zenstra Deep Govern · film v15

A 1:47 product film. The structure, pacing and motion follow a reference launch film the client supplied. The script, product screens and brand are Zenstra's own; no line, screen or logo was copied.

## Story (17 lines, `script.json`)

| Beat | Line | Picture |
|---|---|---|
| Ident | (silent) | Deep Algorithms presents |
| Hook | "Let's talk about agents." | Word list, "Agents." holds while its colour turns, a cut to a giant "nts.", then a crowd of agent orbs |
| Everywhere | "They're in every workflow now…" | Halftone field of agent dots spreading from the centre, then 1 s glimpses: payments, a pull request, a support reply |
| Not people | "But an agent isn't an employee." | Words land in a tight cluster, then cut to one small sentence; "isn't" red, underlined |
| Skipped | "It never signed the security policy…" | Agents stream past a Security policy panel (Skipped ✕) and an Access review panel |
| Their way | "It just gets the job done. Its own way." | A wide ring of agents, big and small, filled and hollow, the nearest out of focus, around the small white robot "Thinking…"; they collapse into a "Done." pill |
| Loose | "So it grabs any tool…" | Tools turn red on a path, borrowed identities, five fanned dashed data cards that unlock as agents drift through, a red −$ counter |
| Question | "But what if there was a way to make sure every agent plays by your rules?" | Three word-by-word phrases on hard cuts; "your rules?" fills with the brand gradient |
| Answer | "Well… there is." | Giant cropped "Well…", cut to the small sentence |
| Reveal | "Zenstra Deep Govern. Governance for the agents your business runs on." | Logo on a soft sky stage, then the line on an inset Zenstra-blue card; a cut to the card full-bleed with a frosted ring of the surfaces it governs |
| Product | discover, identity, hold, intent, record, cloud | AI agents, MCP servers and tools in one glass frame; owner binding and a 15-minute grant; Claude at work. The payout cuts to a glass approval card, a closer cut to the buttons, Dana's cursor approves. The hidden instruction cuts to the invoice, a scan finds the hidden line, a closer cut; the export is struck through on its own card. The record: an Insight card, the agent sessions table with the apps each session touched, one session opened and a closer look while an auditor exports it; the in-VPC flow |
| Close | "So your agents and your people both get the work done. Turns out, control is what lets AI move fast." | Warm dark stage: slot word, a "done" chip, a giant cropped "Turns out,", then the last line built word by word |
| End | "Zenstra Deep Govern. Secure every agent. Verify every intent." | A light rises and becomes the mark, the tagline under it. The tagline appears only here. |

No burned-in captions (as in the reference); `captions.vtt` is still written.

## Build

```
VO=<voice dir> KOKORO=<kokoro dir> python3 voice.py --all       # narration -> timeline.json, vo.wav
OUT=<out> node render.mjs film                                   # one sample per frame (SUB=2 blends two frames over every cut: don't) -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <voice dir>/vo.wav <bed.mp3> <sfx dir>     # -> zenstra-deep-govern-v15.mp4, -14 LUFS
```

`OUT=<out> node render.mjs stills 12.5 40` renders single frames for checking.
Music: Mixkit "A New Life" (Mixkit free licence), chosen by measured closeness to the reference's band balance and pulse; looped one 16-bar phrase to fit, never gated, low-passed under the question and opened on the reveal. Effects: a few soft Kenney (CC0) and Mixkit UI sounds, at most one per role per 0.25 s.
Character: a small white robot (SVG in film.html) stands for the agent: the thinking ring, the approval request, the Insight card.
Type: Inter, Geist, and Newsreader (SIL OFL, `fonts/NEWSREADER-OFL.txt`) for the chat prose.

## Grammar (from the reference at 25 fps)

Holds are still; shots change on one-frame hard cuts, and what arrives is already in frame on the cut frame, then settles in 5-7 frames. No crossfades, blur dissolves or camera creep between shots. Background is the reference's cream, #F0EBE6, with warm neutrals.
