# Zenstra Deep Govern · film v11

A 2:08 product film. Same story as v10, with every dashboard frame removed.

What changed from v10:
- **No dashboard frames.** The full-screen console that pushed in after identity, record and intent is gone (`dash()`, `DASH`, `.dash` CSS deleted). Each of those scenes now ends on its own last beat.
- **Tighter pacing.** The pauses after those three lines are shorter (voice.py GAP 1.2, 1.2, 1.4), so the film drops from 132.5 s to 127.5 s.
- **Overlapping handovers.** Grants, intent and MCP start 1 s before the previous scene ends (`xG/xI/xM = t - 1.0`), so there is no empty navy dip between scenes.
- See `../VIDEO-CRAFT.md` for the reference-film study that sets the direction for v12.

## v10 notes
A 2:12 product film for Zenstra Deep Govern. Deep Algorithms opens on a white stage, navy spreads in with the threat, Zenstra closes.

What changed from v9:
- **No certifications in the voice.** The proof line is now "And it runs inside your own cloud. Prompts and payloads never leave it." (zenstra.ai's own claim). On screen, payload packets turn back at the cloud boundary while small decision packets cross to a "Zenstra control plane · decisions and redacted evidence only" card, as the site's MCP page draws it.
- **Certifications move to the end card,** silent, as a row of badges (SOC 2 Type II, ISO 27001, 42001, 27701), as the site's footer shows them.
- **Motion blur on every frame.** `SUB=2 node render.mjs film` renders two sub-frames per frame and blends them (a 180-degree shutter), then drops to 30 fps.
- **Edits:** the agent's three actions whip off screen instead of fading, and the gates arrive sooner, so there is no empty frame at 0:11. The insider footage now opens on a hard cut with a hit at 0:24.4, instead of a muddy dissolve.

## v9 notes
What changed from v8:
- **Deep Algorithms opens, Zenstra closes.** The ident is now the Deep Algorithms lockup (`assets/logo-lockup-positive.png`, the inverse lockup with its white letters recoloured navy) with PRESENTS under it. Zenstra's mark first appears with the product and owns the end card.
- **Privy's opening, frame by frame:** a periwinkle bloom on white, a blue guide dot that drops in and ripples once, then opens into a circle that reveals the lockup; the dot then shrinks into the robot, which powers on in its place.
- **Light opening (0 to 20 s):** the cold open and "built for people" play on white with a drifting bloom, a faint dot grid and blue fisheye edges (`#lite`). Canvas beams and sparks draw normally in blue there, since additive light vanishes on white (`LITE` in film.html).
- **The dusk:** on "running on standing keys", navy spreads out from the standing key as a radial wipe over 3.6 s; by the insider shot the film is in its dark theme.
- **Zenstra's mark glows more:** a stronger halo and outer glow on the star, and a glow on the end card's wordmark.
- Skipped login cards now fade and desaturate instead of darkening, which read as grey on white.

## v8 notes
What changed from v7 (2:25):
- **The Gartner stakes line is cut**, with its scene and sound effects. The insider beat now goes straight to "To put AI to work…". Music `OFFSET` in mix.py was re-aimed (27.1) so the first build still lands on "Zenstra Deep Govern is…".
- **The turn is no longer bare text.** Words rise in one by one, a brand-blue highlight wipes in behind "govern every action", and the robot's three actions (payment, merge, records) travel through the Zenstra gate and come out checked.
- **The decision record has a hash chain.** Four earlier records link up under the card; the new record #48213 drops in, links on and seals with a lock and a pulse.
- **Console moments push in.** After the half-blurred full screen, the camera pushes in until the sharp areas sit centred at close to real size (`dash()` in film.html).
- **The vault sphere is calmer and alive.** A clean sphere instead of a lumpy blob; its rings spiral on as it forms, a scan band travels pole to pole, a soft specular sits upper left, and a shockwave pulses out when the vault's lock lands (`bubble(..., form, pulse)`).
- **Pronunciation.** Lines are phonemized, then fixed (`PHFIX` in voice.py): "agentic" as uh-JEN-tik (espeak said AY-jen-tik), "tamper-evident" without a linking r, "multi" as mul-tee, I-S-O without dot pauses. The melody widening is down from 1.3x to 1.15x for a less sing-song read.

Timing: `voice.py` (GAP per line). The v7 notes below still describe the robot, the cold open, the proof beat, the chapter bar, the camera swings and the phone push.

## v7 notes
What changed from v6 (2:07):
- **The agent is a small white robot** (`ROBOT()` in film.html), used wherever the film means "an AI agent": the cold open, the zip past login, MFA and sign-off, the standing key, the insider (red eyes), the stakes grid, identity, grants, intent and the proof beat. It floats over a separate shadow, blinks, and expresses state only through its eyes (cyan, red, amber, off). No arms, no gags.
- **Cold open, no stock footage.** A drone swells under the ident. The robot powers on, then fires three real actions (payment, merge, records). The typing, code, server, network and sphere clips are gone; only the red insider shots remain.
- **Stakes beat** (new line): "Gartner expects over forty percent of agentic AI projects to be cancelled by 2027. Inadequate risk control is one reason." A 330px count-up to 40%, 8 of 20 robots switching off, and the source on screen (Gartner, June 2025).
- **Proof beat** (new line): "And it runs inside your own cloud, audited to SOC 2 and ISO 42001." Agents, the star and tools inside a "Your cloud" boundary, with the four certifications listed on zenstra.ai (SOC 2 Type II, ISO/IEC 27001, 42001, 27701).
- **Chapter bar** across the product section (Identity, Scoped grants, Human approval, Intent, MCP): the current chapter is lit and fills; done chapters get a check. It hides during console moments.
- **Camera swings:** a short perspective swing into each new stage (grants, intent, MCP, proof).
- **A real phone push:** a lock-screen notification, then the approval screen pushes in from the right, as iOS does.
- **Texture:** a faint drifting dot grid on the navy stage.
- **Security gates:** "built for people" shows three locked gate silhouettes that fill in as login, MFA and sign-off are named.

Timing: `voice.py` (GAP per line; it says "sock two" and "I.S.O. forty-two thousand one" for the captions' SOC 2 and ISO 42001). Music `OFFSET` in mix.py is set so the first build lands on "Zenstra Deep Govern is…".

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
python3 mix.py <out> <vo dir>/vo.wav <mixkit music 593.mp3> <mixkit sfx dir>   # -> zenstra-deep-govern-v7.mp4
```

Stock clips (Mixkit free licence): 242, 22760, 23159, 26778, 14143, 46634, 7863, 4872, 46442 (`shots.json` gives each one's in-point and place).
Music: Mixkit 593, started 27 s in so its first build lands on the product reveal. Effects: Mixkit 1489, 1490, 166, 2358, 2568, 2575.

## Notes

- `film.html`: every frame is `await window.seek(t)`. Captions are cut at the narrator's measured pauses and burned in; `captions.vtt` holds the same cues.
- The one dashboard is Zenstra's real agent screen (`assets/screens/`), not a mock-up.
- No Auth0 or Okta assets are used: only the structure and visual grammar are followed.
