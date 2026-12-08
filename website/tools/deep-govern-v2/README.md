# Zenstra AI · Deep Govern — film v2

A 2:35 launch film for Zenstra AI Deep Govern, from Deep Algorithms. It is built in the editing grammar of the
reference enterprise film studied in `STUDY.md`:

- the problem told on graded live footage with product UI laid over it;
- a typographic turn;
- the mark and the four-pillar overview;
- one continuous camera through a single product world, where each chapter enters big and centred with a large label;
- an end card.

## Structure

| Time | Beat | What is on screen |
|---|---|---|
| 0:00–0:31 | Problem | 11 graded stock shots. Real-logo cards (Stripe, GitHub, Salesforce…), a live action feed, agents multiplying, a key that never expires, the inventory security can't see, the hidden instruction, the exfiltration, the insider |
| 0:31–0:38 | Turn | "A login is not enough." / "To let AI act, you have to govern every action it takes." |
| 0:38–0:51 | Name | The Zenstra mark assembles from its four shards, then "Zenstra AI · Deep Govern · from Deep Algorithms". The four pillars follow: Discover, Scope, Check, Prove |
| 0:52–2:18 | Product world | One camera move along one line: Discover (fleet of real-platform agents, scan, identity and owner) → Scope (task grant that expires) → Check (gateway in your cloud, beams to the approved tool tray, the injection blocked) → A person approves (phone) → Contain drift (revoke everywhere) → Prove (tamper-evident record, SOC 2 / ISO 42001 / DPDP) |
| 2:18–2:35 | Close | "Put AI to work at full speed. Stay in control of every action." and the end card |

## Look

- **One grade throughout.** The footage is desaturated and coloured from the same blue-violet gradient the graphic world uses (`#shot`, `#tint` in `film.html`), with the same warm bloom in the lower-left corner. The risk shots shift to red-violet. The encoder adds light grain over everything.
- **Scale.** Chapter labels are 46px glass pills. Hero objects fill about half the frame. Captions are 34px on a dark box.
- **Depth.** Stations away from the camera blur and dim, as in the reference.

## Files

| File | |
|---|---|
| `script.json` | The narration, 16 lines |
| `voice.py` | Kokoro TTS → `timeline.json` and `vo.wav` (run where the Kokoro model files are; `VO=<folder>`) |
| `shots.sh` | Extracts the footage frames the film uses |
| `film.html` | Every frame is a pure function of time (`seek(t)`). Timings come from the voice. Also lists the effects (`SFX`) and the captions (`CUES`) |
| `render.mjs` | `stills t…`, `film` (frames, `silent.mp4` with grain, `sfx.json`, `captions.vtt`) or `vtt` |
| `mix.py` | Voice, ducked score, effects; −14 LUFS |
| `assets/` | Traced Zenstra mark (`zenstra-shards.js`, `zenstra-mark.svg`), the Deep Algorithms lockup, application logos |

```sh
sh shots.sh <mixkit clips> <frames>
SHOTS=file://<frames> OUT=<out> node render.mjs film
python3 mix.py <out> <vo>/vo.wav <mixkit 623.mp3> <mixkit sfx folder>
```

## Credits and licences

- **Footage:** Mixkit, free licence. Clips 42343, 46635, 4915, 42342, 41642, 41643, 43527, 23016, 42664, 23380 and 23268, none on the restricted list.
- **Music:** "Deep Urban" by Eugenio Mininni (Mixkit 623).
- **Effects:** Mixkit.
- **Voice:** Kokoro (Apache 2.0).
- **Application logos:** gilbarbara/logos (CC0) and Simple Icons (CC0) for GitHub and MCP. These are the trademarks of their owners, shown to name the systems agents connect to. No endorsement is implied.
- **Type:** Geist and Geist Mono (OFL).
- **Zenstra mark:** traced from `public/brand/products/zenstra.webp`.
