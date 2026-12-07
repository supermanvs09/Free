# Writes public/video/zenstra-deep-govern.vtt from timeline.json: one cue per sentence, timed by its share of the line.
# Run from the website folder. The narration spells some words for the voice; the captions write them properly.
import json, re
tl = json.load(open('tools/zenstra-film/timeline.json'))
def ts(x): return f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{x % 60:06.3f}"
FIX = [('lahk', 'lakh'), ('eighteen lakh rupees', '₹18 lakh'), ('D P D P', 'DPDP'), ('ISO forty-two thousand and one', 'ISO/IEC 42001'),
       ('twenty twenty-seven', '2027'), ('over forty percent', 'over 40%'), (r'\.\.\.', '')]
def clean(t):
    for a, b in FIX: t = re.sub(a, b, t)
    return t.strip()
out, n = ['WEBVTT', ''], 1
for l in tl['lines']:
    parts = [p for p in re.split(r'(?<=[.?!:])\s+', clean(l['text'])) if p]
    merged = []
    for p in parts:
        if merged and len(merged[-1]) < 28: merged[-1] += ' ' + p
        else: merged.append(p)
    t, dur, tot = l['at'], l['end'] - l['at'], sum(map(len, merged))
    for p in merged:
        d = dur * len(p) / tot; out += [str(n), f"{ts(t)} --> {ts(t + d)}", p, '']; n += 1; t += d
open('public/video/zenstra-deep-govern.vtt', 'w').write('\n'.join(out))
print(n - 1, 'cues')
