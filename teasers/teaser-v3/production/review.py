"""Check the exports on mute and generate a phone-size contact sheet for review."""
import numpy as np, subprocess as s,json
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parents[1])
os.environ["PATH"]="/opt/homebrew/bin:"+os.environ["PATH"]
for path in [Path("SHRINCS-Paths-X.mp4"),Path("SHRINCS-Paths-Master.mp4")]:
 meta=json.loads(s.check_output(["ffprobe","-v","error","-of","json","-show_entries","stream=codec_name,avg_frame_rate,width,height,nb_frames,start_time,duration,channels,sample_rate,pix_fmt,color_space,profile:format=duration,bit_rate,size",str(path)]))
 print(path,meta,flush=True)
 info=meta["streams"]
 data=path.read_bytes()
 assert data.find(b"moov")<data.find(b"mdat") and len(info)==2
 assert int(info[0]["nb_frames"])==1560 and float(info[1]["duration"])==26 and float(info[0]["duration"])==26
 a=np.frombuffer(s.check_output(["ffmpeg","-v","error","-xerror","-i",str(path),"-an","-vf","scale=360:360:flags=lanczos,format=gray","-f","rawvideo","-"]),np.uint8).reshape(-1,360,360)
 assert len(a)==1560
 dm=np.concatenate([np.abs(np.diff(a[i:i+49].astype(np.int16),axis=0)).mean((1,2)) for i in range(0,len(a)-1,48)])
 print("Luma range",a.mean((1,2)).min(),a.mean((1,2)).max(),"Max interframe step",dm.max(),"at",dm.argmax()/60,"largest in each 1s",[round(float(b.max()),2) for b in np.array_split(dm,26)],"exact repeats",sum(dm==0))
 for first,last in [(0,2.1),(3.14,4.61),(5.51,7.8),(8.4,10.1),(11.96,12.72),(13.9,16.3),(18.11,21.1),(22.17,22.80),(24.18,25.97)]:
    y1,y2=(17,90) if first>24 else (257,336)
    frames=a[int(first*60):int(last*60),y1:y2,:]
    assert np.max(np.min(frames,axis=(1,2)))<100
    print("Label at",first,"minimum visible dark pixels per frame",int(np.min((frames<130).sum((1,2)))))
 print("Potential isolated discontinuities",[(i+1,round(float(x),3)) for i,x in enumerate(dm) if x>2.6*max(1,np.median(dm[max(0,i-5):i+6]))])
frames=[72,230,294,390,508,566,753,914,1021,1112,1268,1491]
selection="+".join(f"eq(n,{i})" for i in frames)
Path("work").mkdir(exist_ok=True)
s.check_call(["ffmpeg","-v","error","-y","-i","SHRINCS-Paths-X.mp4","-an","-vf",f"select='{selection}',scale=360:360:flags=lanczos,tile=3x4:padding=3:color=white","-frames:v","1","-q:v","1","-update","1","work/phone.jpg"])
