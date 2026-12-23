"""Check the exports on mute and generate a phone-size contact sheet for review."""
import numpy as np, subprocess as s,json
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
os.environ["PATH"]="/opt/homebrew/bin:"+os.environ["PATH"]
for path in [Path("SHRINCS-Orbit-X.mp4"),Path("SHRINCS-Orbit-Master.mp4")]:
 meta=json.loads(s.check_output(["ffprobe","-v","error","-of","json","-show_entries","stream=codec_name,avg_frame_rate,width,height,nb_frames,start_time,duration,channels,sample_rate,pix_fmt,color_space,profile:format=duration,bit_rate,size",str(path)]))
 print(path,meta,flush=True)
 info=meta["streams"]
 data=path.read_bytes()
 assert data.find(b"moov")<data.find(b"mdat") and len(info)==2
 assert info[0]['avg_frame_rate']=='60/1' and info[0]['pix_fmt']=='yuv420p'
 assert int(info[0]['width'])==int(info[0]['height'])==(1080 if '-X.' in path.name else 1620)
 assert info[1]['channels']==2 and info[1]['sample_rate']=='48000'
 assert info[1]['codec_name']=='aac' and info[0]['codec_name']=='h264'
 assert int(info[0]["nb_frames"])==1800 and float(info[1]["duration"])==30 and float(info[0]["duration"])==30
 a=np.frombuffer(s.check_output(["ffmpeg","-v","error","-xerror","-i",str(path),"-an","-vf","scale=360:360:flags=lanczos,format=gray","-f","rawvideo","-"]),np.uint8).reshape(-1,360,360)
 assert len(a)==1800
 dm=np.concatenate([np.abs(np.diff(a[i:i+49].astype(np.int16),axis=0)).mean((1,2)) for i in range(0,len(a)-1,48)])
 print("Luma range",a.mean((1,2)).min(),a.mean((1,2)).max(),"Max interframe step",dm.max(),"at",dm.argmax()/60,"largest in each 1s",[round(float(b.max()),2) for b in np.array_split(dm,30)],"exact repeats",sum(dm==0))
 for first,last in [(0,2.1),(2.94,4.60),(5.22,6.88),(7.68,9.4),(10.01,12.0),(13.75,15.63),(17.88,20.14),(20.78,22.28),(22.93,25.23),(27.55,29.91)]:
    y1,y2=(17,90) if first>27 else (257,336)
    frames=a[int(first*60):int(last*60),y1:y2,:]
    assert np.max(np.min(frames,axis=(1,2)))<100
    print("Label at",first,"minimum visible dark pixels per frame",int(np.min((frames<130).sum((1,2)))))
 print("Potential isolated discontinuities",[(i+1,round(float(x),3)) for i,x in enumerate(dm) if x>2.6*max(1,np.median(dm[max(0,i-5):i+6]))])
frames=[60,264,382,508,697,863,995,1122,1312,1421,1554,1764]
selection="+".join(f"eq(n,{i})" for i in frames)
Path("work").mkdir(exist_ok=True)
s.check_call(["ffmpeg","-v","error","-y","-i","SHRINCS-Orbit-X.mp4","-an","-vf",f"select='{selection}',scale=360:360:flags=lanczos,tile=3x4:padding=3:color=white","-frames:v","1","-q:v","1","-update","1","work/phone.jpg"])

# Run this last, so the review video is sourced only from the finished upload copy.
s.check_call(["ffmpeg","-v","error","-xerror","-y","-i","SHRINCS-Orbit-X.mp4","-map","0:v:0","-an","-vf","scale=360:360:flags=lanczos+accurate_rnd","-c:v","libx264","-preset","fast","-crf","14","-movflags","+faststart","-metadata","title=SHRINCS Explained · Muted phone preview","work/phone-muted.mp4"])
preview=json.loads(s.check_output(["ffprobe","-v","error","-of","json","-show_entries","stream=codec_type,nb_frames,width,height,duration","work/phone-muted.mp4"]))["streams"]
assert len(preview)==1 and preview[0]["codec_type"]=="video" and preview[0]["width"]==preview[0]["height"]==360
assert int(preview[0]["nb_frames"])==1800 and float(preview[0]["duration"])==30
print("Muted phone preview",preview)
