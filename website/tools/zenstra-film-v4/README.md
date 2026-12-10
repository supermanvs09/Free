# Zenstra AI · film v4

A 3:25 product film for Zenstra AI. It follows the structure, pacing and visual grammar of Auth0's *Secure production-ready AI agents with Auth0* (3:26), mapped onto Zenstra's own product, wording, colours and real console screens.

## How it maps to the reference

| Reference (Auth0) | This film (Zenstra) | Time |
|---|---|---|
| Brand ident | The Zenstra star assembles from its four shards, then the wordmark and "Runtime security for agentic AI" | 0:00 |
| Stock montage: agents act, identity hits a wall | Stock montage: agents act; logins and MFA assume a person; standing keys (HUD); the hijacked insider (red grade, HUD) | 0:05 |
| "To get AI right, you have to get identity right" + 4 pillar cards | "To put AI to work, you have to govern every action" + 4 cards: Agent Identity, Scoped Grants, Human Approval, Intent Checks | 0:38 |
| User Authentication | **Agent Identity**: discovery map → inventory → the real Security overview and Agent screens → the accountable owner | 1:00 |
| Stock bridge: API keys | Stock bridge: Salesforce, Slack, core banking; the long-lived API key | 1:18 |
| Token Vault (shield, light cone, app rack, wireframe sphere) | **Scoped Grants**: the key struck out; Zenstra badge, beam to the tool rack; the isolated vault inside your cloud; a task grant that expires | 1:30 |
| Async Authorization (phone, CIBA, approve) | **Human Approval**: policy, a ₹18 lakh payout paused, request on the owner's phone, approve | 1:48 |
| "Full audit trail" | **Decision record** #48213, hash-chained | 2:07 |
| FGA for RAG (documents, locks) | **Intent Checks**: in-task vs not-in-task calls; an injected export blocked though credentials are valid | 2:14 |
| Auth for MCP (clients, particles, MCP server, sphere) | **Zenstra Gateway for MCP**: chaotic tool calls become checked lanes; in-house and third-party servers; an unapproved server held | 2:34 |
| People montage + keyword stack, card shrink, end card | People montage + "Identity · Scoped access · Human approval · Runtime enforcement", card shrink, Zenstra end card | 2:58 |

Consistency fixed from film v3: the grant no longer caps the payout below the amount that is later approved; the payout is above the ₹10 lakh owner-approval policy, so it is held, not blocked.

## Build

```sh
pip install kokoro-onnx soundfile praat-parselmouth
# kokoro-v1.0.onnx and voices-v1.0.bin: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
VO=<vo dir> KOKORO=<model dir> python3 voice.py --all          # narration -> timeline.json (lines, pauses) + vo.wav
python3 shots.py <stock dir>                                   # Mixkit clips <id>.mp4 -> shots/<name>/####.jpg + shots/dana.jpg
OUT=<out> node render.mjs stills 46 73 125                     # check frames
OUT=<out> node render.mjs film                                 # frames -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <vo dir>/vo.wav <mixkit music 593.mp3> <mixkit sfx dir>   # -> zenstra-ai-v4.mp4
```

Stock clips (Mixkit free licence): 41183, 242, 46634, 221, 1711, 26778, 14143, 23159, 22760, 7863, 31510, 41644, 4872, 42645, 42642, 46442 (`shots.json` gives each one's in-point and place).
Music: Mixkit 593, started 19 s in so its first build lands on the product reveal. Effects: Mixkit 1489, 1490, 166, 2358, 2568, 2575.

## Notes

- `film.html`: every frame is `await window.seek(t)`. Captions are cut at the narrator's measured pauses (`timeline.json` `pauses`) and burned in; `captions.vtt` holds the same cues.
- The dashboards are Zenstra's real console screens (`assets/screens/`, from the zenstra.ai reference pack), not mock-ups.
- No Auth0 or Okta assets are used: only the structure and visual grammar are followed.
