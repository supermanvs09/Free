# python3 shots.py <stock_dir>  -> shots/<name>/0001.jpg ... at 30 fps, 1920x1080, plus shots/dana.jpg (owner portrait)
# stock_dir holds <mixkit id>.mp4 (Mixkit free licence). Each shot is cut 0.6 s long at both ends for the crossfades.
import json, os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__)); src = sys.argv[1]; PAD = 0.6
for name, clip, frm, a, b in json.load(open(os.path.join(here, 'shots.json'))):
    d = os.path.join(here, 'shots', name); os.makedirs(d, exist_ok=True)
    if os.listdir(d): continue
    subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(max(0, frm - PAD)), '-t', str(b - a + 2 * PAD), '-i', os.path.join(src, f'{clip}.mp4'),
                    '-vf', 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30', '-q:v', '4', os.path.join(d, '%04d.jpg')], check=True)
    print(name, len(os.listdir(d)))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', '6.0', '-i', os.path.join(src, '42645.mp4'), '-frames:v', '1',
                '-vf', 'crop=980:980:780:0,scale=640:640', os.path.join(here, 'shots', 'dana.jpg')], check=True)
