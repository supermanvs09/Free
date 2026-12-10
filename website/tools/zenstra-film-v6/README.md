# Zenstra Deep Govern · film v6

A 2:07 product film for Zenstra Deep Govern, in the grammar of Auth0's *Secure production-ready AI agents with Auth0*, with Zenstra's own product, wording and colours.

What changed from v5 (2:02), after review feedback:
- **Brand-true mark.** The star uses the logo's own blues (#0D62A3 → #1790D8, sky highlight) everywhere: ident, the hero object, the phone, the record card and the end card. The white/ice star is gone.
- **Zenstra navy theme.** The stage is the console's navy, lit by the mark's two blues. The royal blue and violet are gone.
- **Solid cards with big type,** like the reference: dark, opaque, 30px radius, few rows, 20px+ labels.
- **Full dashboards, half blurred.** Each console moment (agent profile, investigation, detections) shows the whole 1440px screen flat. Everything is out of focus except the area the narrator is talking about, which stays sharp and is ringed.
- **No people at the end.** The close is motion graphics: the star sends out the four pillars, then becomes the end card.
- **Captions** at 44px on a dark box.

Timing and pauses: `voice.py` GAP (identity, record and intent have room for their dashboard moments).

## How it maps to the reference

| Reference (Auth0) | This film (Zenstra) | Time |
|---|---|---|
| Brand ident | Star assembles; ZENSTRA AI · DEEP GOVERN | 0:00 |
| Stock montage: agents act, identity hits a wall | Agents act (three completed actions); built for people (login, MFA, manager sign-off, skipped by an agent); standing keys; the insider (red grade) | 0:03 |
| "To get AI right…" + 4 pillar cards | "To put AI to work, you have to govern every action it takes" + Agent Identity, Scoped Grants, Human Approval, Intent Checks | 0:30 |
| User Authentication (prompt bar, chain, Token Vault panel, portrait) | **Agent Identity**: the owner's request, the agent, the star, the agent inventory (47), the accountable owner, then the agent's console profile, full screen, half blurred | 0:41 |
| Token Vault (shield, light cones, app rack, wireframe sphere) | **Scoped Grants**: the long-lived key struck out; light from the star to Salesforce, Slack, Stripe inside the vault bubble; a task grant that expires | 0:53 |
| Async Authorization (phone, approve) | **Human Approval**: a ₹18 lakh payout paused (amber), approved on the owner's phone (green) | 1:08 |
| "Full audit trail" | **Decision Record** #48213, then the investigation screen, half blurred | 1:18 |
| FGA for RAG (folder, shield, documents with locks) | **Intent Checks**: identity and credentials valid; the task's allowed calls; a hidden instruction in an invoice blocked at the star, then the detections screen, half blurred | 1:25 |
| Auth for MCP (clients, particles, MCP server, shield orbiting the sphere) | **Deep Govern for MCP**: the star circles the vault, then takes the gate; scattered calls become authenticated lanes; a changed server held | 1:38 |
| People + keyword stack, card shrink, end card | No people: the star sends out the four pillars (Identity, Scoped access, Human approval, Intent), then becomes the end card | 1:51 |

## Build

```sh
pip install kokoro-onnx soundfile praat-parselmouth
# kokoro-v1.0.onnx and voices-v1.0.bin: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
VO=<vo dir> KOKORO=<model dir> python3 voice.py --all          # narration -> timeline.json (lines, pauses) + vo.wav
python3 shots.py <stock dir>                                   # Mixkit clips <id>.mp4 -> shots/<name>/####.jpg
OUT=<out> node render.mjs stills 44 61.5 95                    # check frames
OUT=<out> node render.mjs film                                 # frames -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <vo dir>/vo.wav <mixkit music 593.mp3> <mixkit sfx dir>   # -> zenstra-deep-govern-v6.mp4
```

Stock clips (Mixkit free licence): 242, 22760, 23159, 26778, 14143, 46634, 7863, 4872, 46442 (`shots.json` gives each one's in-point and place).
Music: Mixkit 593, started 27 s in so its first build lands on the product reveal. Effects: Mixkit 1489, 1490, 166, 2358, 2568, 2575.

## Notes

- `film.html`: every frame is `await window.seek(t)`. Captions are cut at the narrator's measured pauses and burned in; `captions.vtt` holds the same cues.
- The one dashboard is Zenstra's real agent screen (`assets/screens/`), not a mock-up.
- No Auth0 or Okta assets are used: only the structure and visual grammar are followed.
