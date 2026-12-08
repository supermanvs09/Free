# Zenstra AI · Deep Govern: the motion film (2:36)

A product film in the motion-graphics grammar of Auth0's AI-agents film and the animated hero on its AI identity page:
a node graph that builds itself on deep violet, glass cards, mono label pills, elbow wires carrying pulses of light,
a central gateway (our Zenstra star, where Auth0 has its shield), an approval card on a phone, a chapter tag at the
foot of the frame and a caption under every line. The words, drawings and story are our own; Ledger, the agent we
follow, is the cartoon robot from the Deep Govern glimpse.

## Story

| # | Scene | What you see |
|---|---|---|
| 1 | Open | A person asks an agent to pay invoices; it pays a vendor, merges code, opens a customer record, then keeps going without them |
| 2 | Scale | Agents multiply across cloud, automation, SaaS and devices; some hold keys that never expire; the security view covers a quarter of them |
| 3 | Risk | A hidden instruction in an ordinary task; the trusted agent turns and customer records leak out |
| 4 | Turn | "To let AI act, you have to govern how it acts." |
| 5 | Name | The star's four shards lock together: Zenstra AI · Deep Govern, from Deep Algorithms; past the login, down to every action |
| 6 | Meet | Ledger, the finance agent |
| 7 | Discover | A scan finds every agent, the unregistered ones too; each gets an ID and an owner |
| 8 | Grant | No standing key; a narrow grant per task, which expires when the task ends |
| 9 | Check | Every call goes through the gateway in your cloud, checked in milliseconds; an unapproved MCP server is out of reach |
| 10 | Inject | The same attack as scene 3, now on Ledger: the call falls outside its task and is blocked before it runs |
| 11 | Approve | ₹18 lakh is held; the owner approves it on her phone with the context in front of her |
| 12 | Contain | 02:14 AM, valid credentials, outside the baseline: contained, access revoked across five systems |
| 13 | Prove | One tamper-evident decision record; SOC 2, ISO/IEC 42001, DPDP Act |
| 14 | Close | Every agent owned, every grant scoped, every action checked, every decision on record |
| 15 | Tag | Zenstra AI · Deep Govern · Deep Algorithms |

## Files

| File | What |
|---|---|
| `script.json` | The narration, one line per scene ("lahk", "D P D P" are spelt for the voice; captions write them properly) |
| `voice.py` | Kokoro TTS (`af_heart`), melody widened 1.3x, broadcast polish; writes `timeline.json` and `vo.wav` |
| `film.html` | Every frame as a pure function of time (`seek(t)`); scene timings come from the voice; also lists the effects (`SFX`) and the captions (`CUES`) |
| `render.mjs` | `stills t…`, `film` (frames, `silent.mp4`, `sfx.json`) or `vtt` (captions) |
| `mix.py` | Voice, the score ducked under it (dipped under the turn, lifted on the name), effects; -14 LUFS |

## Rebuild

```bash
cd <kokoro model folder> && VO=<vo> python3 voice.py --all
OUT=<out> node render.mjs film && OUT=<out> node render.mjs vtt
python3 mix.py <out> <vo>/vo.wav <mixkit 623.mp3> <mixkit sfx folder>
```

Credits: music "Deep Urban" by Eugenio Mininni (Mixkit track 623, Mixkit Stock Music Free License); sound effects from Mixkit
(Mixkit Sound Effects Free License); voice Kokoro (Apache-2.0); type Geist and Geist Mono (SIL OFL).
