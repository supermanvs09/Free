# AI-SPM film, v2 (problems revised)

| File | What |
|---|---|
| `ai-spm-v2-problems.mp4` / `-captioned.mp4` / `.vtt` | 0:00–1:28.6, the problems only, ending after "…or hooked by malware." |
| `ai-spm-v2-answer.mp4` / `-captioned.mp4` / `.vtt` | 0:00–1:42.0, until "…and keeps your security posture strong." |

What changed from the site's film (`website/public/video/ai-spm-overview.mp4`):

- **pains** (1:05): "Unreviewed admin access. Keys without owners. Unapproved AI agents." "MFA gaps" removed.
- **behave** (1:10, new): sessions are checked once at sign-in and then trusted, for people (k.rao's typing rhythm turns into a stranger's) and for machine identities (svc-payments reads s3://kyc-docs at 02:14). Both stay "still trusted".
- **rasp** (1:20, new): the customer's banking app cannot see its screen shared (AnyDesk), a fake UPI PIN overlay, or a hook (frida-agent). Its own badge keeps saying "No threats detected".
- **posture** (later in the full film): the fourth fix is now "Sessions, apps · watched", voiced "Every session watched, every app shielded."

The captioned copies show the picture at 90% in a dark frame, with the captions in a band below it, so the captions never cover the animation. The clean copies are the unchanged picture with the same audio, and `.vtt` captions for a player.

Rebuilt with the pipeline in `website/tools/explainer` (same voice, music track and sound effects). `source/` holds this version's script, timeline, frames and edited music cut (one 4-bar phrase repeated early, so the music's return still lands on "the answer?"). To rebuild, copy `source/` over a copy of `website/tools/explainer` and follow its README.
