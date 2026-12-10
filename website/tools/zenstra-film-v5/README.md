# Zenstra Deep Govern · film v5

A 2:02 product film for Zenstra Deep Govern. It follows the pitch structure, pacing and motion grammar of Auth0's *Secure production-ready AI agents with Auth0* (3:26), mapped onto Zenstra's own product, wording and colours.

What changed from v4 (3:25), after a frame-by-frame study of the reference:
- **One continuous diagram.** As in the reference (prompt → agent → shield → token vault → phone → documents → MCP), the product section is a single stage the camera moves along: prompt → agent → the Zenstra star → tools in the vault bubble → phone → decision record → invoice → MCP gateway. The star is one object carried through every section.
- **Brighter stage.** Navy into royal blue with a cyan haze and a violet bloom, instead of near-black navy; bigger objects, more negative space.
- **The vault bubble** is a dense, fibrous, rim-lit wireframe with dust, not a latitude/longitude globe.
- **Fewer people.** Faces appear only in the final 10 seconds (2 shots, was 9). The problem montage uses keyboards, code, servers and networks.
- **Shorter, enterprise script.** 251 words (was 447), named for the product: "Zenstra Deep Govern is the runtime control layer between your agents and everything they touch."

## How it maps to the reference

| Reference (Auth0) | This film (Zenstra) | Time |
|---|---|---|
| Brand ident | Star assembles; ZENSTRA AI · DEEP GOVERN | 0:00 |
| Stock montage: agents act, identity hits a wall | Agents act (three completed actions); built for people (login, MFA, manager sign-off, skipped by an agent); standing keys; the insider (red grade) | 0:03 |
| "To get AI right…" + 4 pillar cards | "To put AI to work, you have to govern every action it takes" + Agent Identity, Scoped Grants, Human Approval, Intent Checks | 0:30 |
| User Authentication (prompt bar, chain, Token Vault panel, portrait) | **Agent Identity**: the owner's request, the agent, the star, the agent inventory (47), the accountable owner, then the real agent screen | 0:41 |
| Token Vault (shield, light cones, app rack, wireframe sphere) | **Scoped Grants**: the long-lived key struck out; light from the star to Salesforce, Slack, Stripe inside the vault bubble; a task grant that expires | 0:52 |
| Async Authorization (phone, approve) | **Human Approval**: a ₹18 lakh payout paused (amber), approved on the owner's phone (green) | 1:07 |
| "Full audit trail" | **Decision Record** #48213, hash-chained, exportable | 1:17 |
| FGA for RAG (folder, shield, documents with locks) | **Intent Checks**: identity and credentials valid; the task's allowed calls; a hidden instruction in an invoice blocked at the star | 1:22 |
| Auth for MCP (clients, particles, MCP server, shield orbiting the sphere) | **Deep Govern for MCP**: the star circles the vault, then takes the gate; scattered calls become authenticated lanes; a changed server held | 1:33 |
| People + keyword stack, card shrink, end card | Two shots, "Identity · Scoped access · Human approval · Intent", the name, card shrink, end card | 1:46 |

## Build

```sh
pip install kokoro-onnx soundfile praat-parselmouth
# kokoro-v1.0.onnx and voices-v1.0.bin: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
VO=<vo dir> KOKORO=<model dir> python3 voice.py --all          # narration -> timeline.json (lines, pauses) + vo.wav
python3 shots.py <stock dir>                                   # Mixkit clips <id>.mp4 -> shots/<name>/####.jpg
OUT=<out> node render.mjs stills 44 61.5 95                    # check frames
OUT=<out> node render.mjs film                                 # frames -> silent.mp4, captions.vtt, sfx.json
python3 mix.py <out> <vo dir>/vo.wav <mixkit music 593.mp3> <mixkit sfx dir>   # -> zenstra-deep-govern-v5.mp4
```

Stock clips (Mixkit free licence): 242, 22760, 23159, 26778, 14143, 46634, 7863, 4872, 46442 (`shots.json` gives each one's in-point and place).
Music: Mixkit 593, started 27 s in so its first build lands on the product reveal. Effects: Mixkit 1489, 1490, 166, 2358, 2568, 2575.

## Notes

- `film.html`: every frame is `await window.seek(t)`. Captions are cut at the narrator's measured pauses and burned in; `captions.vtt` holds the same cues.
- The one dashboard is Zenstra's real agent screen (`assets/screens/`), not a mock-up.
- No Auth0 or Okta assets are used: only the structure and visual grammar are followed.
