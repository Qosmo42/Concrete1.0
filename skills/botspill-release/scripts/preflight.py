"""Read-only media QA. Requires ffmpeg and ffprobe on PATH."""
import argparse, json, re, subprocess as sp, math
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('movie',type=Path)
p.add_argument('cover',type=Path)
p.add_argument('caption',type=Path)
a=p.parse_args()
def probe(f):
    return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(f.resolve())]))
movie,cover=probe(a.movie),probe(a.cover)
def stream(m,t):
    return next((s for s in m['streams'] if s['codec_type']==t),{})
v=stream(movie,'video')
u=stream(movie,'audio')
c=stream(cover,'video')
hard=[]
watch=[]
duration=float(movie['format'].get('duration',0))
def size(s): return (s.get('width'),s.get('height'))
if size(v)!=(1080,1920): hard.append('Check master dimensions and orientation.')
if size(c)!=(1080,1920): hard.append('Check portrait cover dimensions.')
if v.get('codec_name')!='h264' or v.get('pix_fmt')!='yuv420p':watch.append('Review codec and colour format.')
if not u:hard.append('No audio track.')
if duration<=0:hard.append('Missing duration.')
if duration>45.05:watch.append('Confirm the longer story was intentional.')
words=len(a.caption.read_text(encoding='utf8').strip().split())
if not 1<=words<=20:hard.append('Caption must contain 1 to 20 words, counting standalone emoji.')
sp.run(['ffmpeg','-v','error','-xerror','-i',str(a.movie.resolve()),'-f','null','-'],check=True)
sp.run(['ffmpeg','-v','error','-xerror','-i',str(a.cover.resolve()),'-frames:v','1','-f','null','-'],check=True)
levels={}
if u:
    if u.get('codec_name')!='aac' or u.get('channels')!=2 or u.get('sample_rate')!='48000':watch.append('Check audio export settings.')
    if abs(float(u.get('duration',duration))-duration)>.25:watch.append('Check whether the audio ends early.')
    r=sp.run(['ffmpeg','-hide_banner','-nostats','-i',str(a.movie.resolve()),'-map','0:a:0','-af','loudnorm=print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
    obj=json.loads(r.stderr[r.stderr.rfind('{'):r.stderr.rfind('}')+1])
    levels={k:obj[k] for k in ['input_i','input_tp']}
    if not math.isfinite(float(levels['input_i'])):hard.append('No measurable programme audio.')
    elif abs(float(levels['input_i'])+14)>2:watch.append('Listen for level differences.')
    if float(levels['input_tp'])>-1:watch.append('Review true peaks.')
print(json.dumps(dict(dimensions=size(v),seconds=duration,caption_tokens=words,levels=levels,errors=hard,review=watch,manual='Listen for the real voice, check the grid crop, permissions, disclosure and release approval.'),indent=2))
raise SystemExit(1 if hard else 0)
