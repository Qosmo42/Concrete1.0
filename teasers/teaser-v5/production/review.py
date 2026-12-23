"""Check the final encodes, then review every frame downsampled like a muted feed."""
from pathlib import Path
import os,sys,json,subprocess as sp, numpy as np
from PIL import Image, ImageDraw
os.chdir(Path(__file__).resolve().parents[1])
os.environ["PATH"]="/opt/homebrew/bin:"+os.environ["PATH"]
Path("work").mkdir(exist_ok=True)
def ffprobe(path):
    return json.loads(sp.check_output(["ffprobe","-v","error","-of","json","-show_entries",
      "stream=codec_name,codec_type,avg_frame_rate,width,height,nb_frames,start_time,duration,channels,sample_rate,pix_fmt,color_space,profile:format=duration,bit_rate,size",path]))
def ff(*args):
    return ["ffmpeg","-nostdin","-v","error","-xerror","-y",*map(str,args)]
def sheet(path,indices,name,cols,w,h):
    sel="+".join(f"eq(n,{i})" for i in indices)
    rows=(len(indices)+cols-1)//cols
    sp.check_call(ff("-i",path,"-an","-vf",f"select='{sel}',scale={w}:{h}:flags=lanczos,tile={cols}x{rows}:padding=3:color=white","-frames:v","1","-update","1","-q:v","1",name))
def inspect(part):
    path=Path('SHRINCS-Desktop-'+part+'.mp4')
    w,h=(360,270) if part=="X" else (384,216)
    name="phone" if part=="X" else "wide"
    preview=Path("work")/(name+"-muted.mp4")
    spec=ffprobe(path)
    print(path,spec,flush=True)
    v,a=spec["streams"]
    data=path.read_bytes()
    assert data.find(b"moov")<data.find(b"mdat")
    assert v["avg_frame_rate"]=="60/1" and v["pix_fmt"]=="yuv420p"
    assert v["width"]==(1440 if part=="X" else 1920) and v["height"]==1080
    assert v["color_space"]=="bt709"
    assert a["channels"]==2 and a["sample_rate"]=="48000"
    assert v["codec_name"]=="h264" and a["codec_name"]=="aac"
    assert int(v["nb_frames"])==2040 and float(v["duration"])==float(a["duration"])==34
    assert float(v["start_time"])==float(a["start_time"])==0
    del data
    mode="scale="+str(w)+":"+str(h)+":flags=lanczos+accurate_rnd"
    sp.check_call(ff("-i",path,"-map","0:v:0","-an","-vf",mode,"-c:v","libx264","-preset","fast","-crf",12,"-movflags","+faststart","-metadata","title=SHRINCS Explained · Muted review at feed size",preview))
    v2,=ffprobe(preview)["streams"]
    assert v2["codec_type"]=="video" and int(v2["nb_frames"])==2040
    assert v2['width']==w and v2['height']==h and float(v2['duration'])==34
    print("Muted proof",preview,v2["width"],v2["height"])
    raw=sp.check_output(ff("-i",preview,"-an","-vf","format=gray","-f","rawvideo","-"))
    f=np.frombuffer(raw,np.uint8).reshape(-1,h,w)
    assert len(f)==2040
    dm=np.concatenate([np.abs(np.diff(f[i:i+49].astype(np.int16),axis=0)).mean((1,2)) for i in range(0,len(f)-1,48)])
    dark=np.min(f,(1,2))
    bright=np.max(f,(1,2))
    contrast=bright-dark
    print("Luma range",*np.round(np.percentile(f.mean((1,2)),[0,100]),2),"Min frame luminance span",contrast.min(),"at",contrast.argmin()/60)
    print("Most movement",round(float(dm.max()),3),"at",dm.argmax()/60,"largest in each 1s",[round(float(b.max()),2) for b in np.array_split(dm,34)],"exact repeats",sum(dm==0))
    print("Check unusually abrupt frames",[(i+1,round(float(x),3)) for i,x in enumerate(dm) if x>2.36*max(.8,np.median(dm[max(0,i-5):i+6]))])
    print("Frames below 120 luma span",np.flatnonzero(contrast<120)[:42].tolist())
    # Ensure that captions actually appear in continuous, legible portions
    # of the mobile frame, including the two separate hypertree phrases.
    cues=[('FORS',4.99,6.36,.75,.96,.05,.95),
          ('hypertree A',11.29,11.88,.31,.78,.52,.98),
          ('hypertree B',12.73,13.45,.30,.81,.52,.98),
          ('leaf',17.63,18.21,.74,.96,.04,.96),
          ('stripes',21.13,22.47,.76,.96,.04,.96),
          ('tips',25.91,27.64,.76,.96,.04,.96),
          ('valid',29.48,29.76,.32,.68,.24,.74),
          ('title',33.39,33.99,.043,.151,.13,.87)]
    for caption,a,b,y1,y2,x1,x2 in cues:
        area=f[round(a*60):round(b*60),int(h*y1):int(h*y2),int(w*x1):int(w*x2)]
        pixels=int(np.min((area<122).sum(axis=(1,2))))
        print(caption,"minimum dark pixels",pixels)
        assert pixels>=34 and np.min(np.max(area,axis=(1,2)))>=176
    frames=[7,101,185,227,324,383,444,514,565,625,692,785,852,949,1018,1071,1112,1163,1220,1294,1396,1476,1587,1643,1678,1720,1781,1862,1886,1910,1958,2035]
    sheet(preview,frames[:16],"work/"+name+"-a.jpg",4,w,h)
    sheet(preview,frames[16:],"work/"+name+"-b.jpg",4,w,h)
    sheet(preview,[frames[k] for k in [1,2,4,7,11,13,15,17,19,22,26,31]],"work/"+name+".jpg",3,w,h)
    # Read the final AAC as well as the picture.
    scan=sp.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-vn","-af","ebur128=peak=true","-f","null","-"],stderr=sp.PIPE,text=True,check=True)
    print(scan.stderr.rsplit("Summary:",1)[-1])
    print("OK",part)
if __name__=="__main__":
    for part in sys.argv[1:] or ["X","Wide"]:
        inspect(part)
