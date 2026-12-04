# Writes public/video/ai-spm-overview.vtt from timeline.json: one cue per
# sentence, timed by its share of the line. Run from the website folder.
import json, re
tl = json.load(open('/tmp/claude-0/-home-user-Free/2a3fa8c0-28f6-5860-9a93-7f0446d36d08/scratchpad/film2/explainer/timeline.json'))
def ts(x): return f"{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{x % 60:06.3f}"
def clean(t):  # the narration spells acronyms out for the voice; captions do not
    for a, b in [(r'\bA I\b', 'AI'), ('adap I D', 'adapID'), ('I C M S', 'ICMS'), ('D P D P', 'DPDP'), ('R B I', 'RBI'), ('eighty-two to one', '82 to 1'), ('Seventy-one percent', '71%'), ('six hundred million', '600 million'), ('twenty-five and a half crore rupees', '₹25.5 crore')]: t = re.sub(a, b, t)
    return t
out, n = ['WEBVTT', ''], 1
for l in tl['lines']:
    parts = [p for p in re.split(r'(?<=[.?!:])\s+', clean(l['text'])) if p]
    merged = []
    for p in parts:
        if merged and len(merged[-1]) < 28: merged[-1] += ' ' + p
        else: merged.append(p)
    split = []
    for p in merged:   # long sentences break at their commas, so each cue stays one or two lines
        if len(p) <= 64: split.append(p); continue
        cur = ''
        for c in [x + ',' for x in p.split(',')[:-1]] + [p.split(',')[-1]]:
            if cur and len(cur) + len(c) > 64: split.append(cur.strip()); cur = c
            else: cur += c
        split.append(cur.strip())
    merged = split
    t, dur, tot = l['at'], l['end'] - l['at'], sum(map(len, merged))
    for p in merged:
        d = dur * len(p) / tot; out += [str(n), f"{ts(t)} --> {ts(t + d)}", p, '']; n += 1; t += d
open('/tmp/claude-0/-home-user-Free/2a3fa8c0-28f6-5860-9a93-7f0446d36d08/scratchpad/film2/out/ai-spm-overview-v2.vtt', 'w').write('\n'.join(out))
print(n - 1, 'cues')
