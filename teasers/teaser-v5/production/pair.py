"""Paired timing, sound and motion proof for the feed and wide movies."""
from pathlib import Path
import hashlib,os,json,subprocess as sp
import numpy as np
os.chdir(Path(__file__).resolve().parents[1])
os.environ['PATH']='/opt/homebrew/bin:'+os.environ['PATH']
parts=['X','Wide']
video_pts=[]
audio=[]
for part in parts:
    name='SHRINCS-Desktop-'+part+'.mp4'
    probe=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0',
               '-show_entries','packet=pts_time,dts_time,duration_time,size,flags','-of','json',name]))['packets']
    pts=np.sort([float(p['pts_time']) for p in probe])
    assert len(pts)==2040 and np.max(abs(pts-np.arange(2040)/60))<.000001
    assert np.all(np.diff([float(p['dts_time']) for p in probe])>0)
    assert np.allclose([float(p['duration_time']) for p in probe],1/60,atol=1e-6)
    kfs=np.nonzero(['K' in p['flags'] for p in probe])[0]
    video_pts.append(pts)
    stream=sp.check_output(['ffmpeg','-v','error','-i',name,'-vn','-c:a','copy','-f','adts','-'])
    audio.append(hashlib.sha256(stream).hexdigest())
    cover=name.replace('.mp4','-Cover.jpg')
    print(part,len(probe),'video frames,',len(kfs),'keyframes,',Path(name).stat().st_size,'bytes. Cover',Path(cover).stat().st_size)
assert audio[0]==audio[1] and np.array_equal(video_pts[0],video_pts[1])
print('Both exports have identical audio packets and display timestamps.')
# One source frame per visual beat. These are decoded from the final, muted
# proofs at their native review widths. Both aspect ratios share one time.
for k,frames in enumerate([[5,102,212,331,557,708],[851,946,1082,1178,1308,1480],[1580,1645,1718,1777,1876,2032]]):
    sel='+'.join('eq(n,'+str(n)+')' for n in frames)
    vf=(f"[0:v]select='{sel}',setpts=N/(24*TB),setsar=1[l];"
        f"[1:v]select='{sel}',setpts=N/(24*TB),pad=390:270:6:27:color=0xE3E8E5,setsar=1[r];"
        "[l][r]hstack,tile=1x6:padding=4:color=0xE3E8E5[v]")
    sp.check_call(['ffmpeg','-loglevel','error','-y','-i','work/phone-muted.mp4','-i','work/wide-muted.mp4',
        '-an','-filter_complex',vf,'-map','[v]','-frames:v','1','-q:v','1','-update','1','work/match-'+str(k)+'.jpg'])
print('Muted comparison sheets created.')
