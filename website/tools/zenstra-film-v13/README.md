# Zenstra Deep Govern · film v13

A 1:47 product film. The structure, pacing and motion follow a reference launch film the client supplied. The script, product screens and brand are Zenstra's own; no line, screen or logo was copied.

## Story (17 lines, `script.json`)

| Beat | Line | Picture |
|---|---|---|
| Ident | (silent) | Deep Algorithms presents |
| Hook | "Let's talk about agents." | Word list, "Agents." holds while its colour turns, a cut to a giant "nts.", then a crowd of agent orbs |
| Everywhere | "They're in every workflow now…" | Halftone field of agent dots spreading from the centre, then 1 s glimpses: payments, a pull request, a support reply |
| Not people | "But an agent isn't an employee." | Words land in a tight cluster, then cut to one small sentence; "isn't" red, underlined |
| Skipped | "It never signed the security policy…" | Agents stream past a Security policy panel (Skipped ✕) and an Access review panel |
| Their way | "It just gets the job done. Its own way." | Dots orbit "Thinking…", collapse into a "Done." pill |
| Loose | "So it grabs any tool…" | Tools turn red on a path, borrowed identities, PII rows read, a red −$ counter |
| Question | "So what if every action had to earn its way through? It can." | Word-by-word type, a giant cropped "It can.", then a cut to the brand |
| Reveal | "Zenstra Deep Govern. Secure every agent. Verify every intent." | Logo on a soft sky stage, tagline, the ring of surfaces it governs |
| Product | discover, identity, hold, intent, record, cloud | AI agents, MCP servers and tools tables in one glass frame (risk, unapproved); owner binding; grant gateway with a 15-minute grant; Claude at work: a payout held and approved by its owner, a hidden instruction blocked; the hash-chained decision record; the in-VPC flow |
| Close | "So your agents move fast, and your people stay in control." | Warm dark stage, slot word, check pill |
| End | "Zenstra Deep Govern. Secure every agent." | A light rises and becomes the mark; no footer |

No burned-in captions (as in the reference); `captions.vtt` is still written.

## Build

```
VO=<voice dir> KOKORO=<kokoro dir> python3 voice.py --all       # narration -> timeline.json, vo.wav
SUB=2 OUT=<out> node render.mjs film                             # frames with 180-degree motion blur -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <voice dir>/vo.wav <bed.mp3> <sfx dir>     # -> zenstra-deep-govern-v13.mp4, -14 LUFS
```

`OUT=<out> node render.mjs stills 12.5 40` renders single frames for checking.
Music: Mixkit "Minimal Emotion", offset so a bar downbeat lands on the reveal. Effects: Kenney (CC0) and Mixkit, short and dry, none on the ending.
Type: Inter, Geist, and Newsreader (SIL OFL, `fonts/NEWSREADER-OFL.txt`) for the chat prose.

## Grammar (from the reference at 25 fps)

Holds are still; shots change on one-frame hard cuts, and what arrives is already in frame on the cut frame, then settles in 5-7 frames. No crossfades, blur dissolves or camera creep between shots. Background is the reference's cream, #F0EBE6, with warm neutrals.
