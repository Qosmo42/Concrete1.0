"""Mux alternate sound mixes without re-encoding the pictures. Validate each result."""
import os,sys,subprocess as sp,json,re
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io.wavfile import read
BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE/'audio'))
import minimal as sound
os.chdir(BASE)
os.environ["PATH"]="/opt/homebrew/bin:"+os.environ["PATH"]

def run(*args):
    return sp.check_output(list(map(str,args)))
def ff(*args):
    return run("ffmpeg","-nostdin","-loglevel","error","-xerror",*args)
def inspect(src):
    return json.loads(run("ffprobe","-v","error","-of","json","-show_entries",
      "stream=width,height,codec_type,codec_name,nb_frames,avg_frame_rate,start_time,duration,channels,sample_rate:format=size,bit_rate",src))
def digest(src,idx):
    return ff("-i",src,"-map","0:"+idx+":0","-c","copy","-f","hash","-hash","sha256","-").decode().strip()
def timestamps(src):
    return run("ffprobe","-loglevel","error","-select_streams","v:0","-show_entries","packet=pts,dts,duration,size","-of","csv",src)
def analyse(src,ref):
    sr=sound.RATE
    decoded=ff("-i",src,"-vn","-ar",sr,"-ac",2,"-f","f32le","-")
    stereo=np.frombuffer(decoded,'<f4').reshape(-1,2).T[:,:sound.TOTAL].astype('float64')
    assert stereo.shape==(2,34*48000) and np.isfinite(stereo).all()
    # Correlate the decoded high-band transient with the original button press
    # in a 58 ms neighbourhood of each actual camera action.
    test=sound.band(stereo.mean(axis=0),1760,10300)
    lag=[]
    contrast=[]
    matches=[]
    for frame in sound.contacts:
        c=frame*(sr//60)
        margin=960
        clip=test[c-margin:c+margin+840]
        pattern=ref[c:c+840]
        lag0=int(np.argmax(signal.correlate(clip,pattern,mode="valid")))
        lag.append(lag0-margin)
        matches.append(float(np.corrcoef(clip[lag0:lag0+840],pattern)[0,1]))
        contrast.append(float(sound.rmsdb(test[c:c+840])-sound.rmsdb(test[c-2400:c-1560])))
    assert max(abs(x) for x in lag)<48 and min(matches)>.73
    assert min(contrast)>6
    assert sound.peakdb(stereo)<-1.25
    fold_loss=sound.rmsdb(stereo)-sound.rmsdb(stereo.mean(axis=0))
    assert fold_loss<2.0
    check=sp.run(["ffmpeg","-nostats","-hide_banner","-xerror","-i",str(src),"-vn","-af","ebur128=peak=true","-f","null","-"],capture_output=True,text=True,check=True)
    summary=check.stderr.split("Summary:")[-1]
    loud=float(re.search(r"I:\s*([.0-9-]+) LUFS",summary).group(1))
    true=float(re.search(r"Peak:\s*([.0-9-]+) dBFS",summary).group(1))
    assert true<-1.4
    return {"lufs":loud,"true_peak_dbtp":true,"mono_loss_db":round(fold_loss,3),
            "button_lag_samples":lag,"lowest_correlation":round(min(matches),3),"min_transient_contrast_db":round(min(contrast),2)}
def main():
    if "--mux-only" not in sys.argv: sound.render()
    srate,click=read('work/mouse.wav')
    assert srate==sound.RATE
    ref=sound.band(click.mean(axis=1)/32768.,1760,10300)
    events=[{"action":key,"frame":int(frame),"seconds":round(float(frame)/60,5)} for key,frame in zip(sound.titles,sound.contacts)]
    audit={"clicks":events,"movies":{}}
    audio={}
    for size in ["X","Wide"]:
        src=Path(f"SHRINCS-Desktop-{size}.mp4")
        source=digest(src,"v")
        timing=timestamps(src)
        for label,wav,db in [("Minimal","minimal",1.0),("Interface","interface",1.55)]:
            name=f"SHRINCS-{label}-{size}.mp4"
            out=Path("minimal")/name
            tmp=Path('work')/('temp-'+name)
            ff("-y","-i",src,"-i","work/"+wav+".wav","-map","0:v:0","-map","1:a:0","-c:v","copy",
                   "-af","volume="+str(db)+"dB","-c:a","aac","-b:a","256k","-ar","48000","-ac","2",
                   "-metadata","title=SHRINCS Explained · "+("Soft keys and clicks" if label=="Minimal" else "Interface sounds"),
                   "-movflags","+faststart",tmp)
            m=inspect(tmp)
            v,a=m["streams"]
            assert v["codec_name"]=="h264" and (v['width'],v['height'])==((1440,1080) if size=='X' else (1920,1080))
            assert v["avg_frame_rate"]=="60/1" and int(v["nb_frames"])==2040
            assert a["codec_name"]=="aac" and a["channels"]==2 and a["sample_rate"]=="48000"
            assert float(v["start_time"])==float(a["start_time"])==0.
            assert float(v["duration"])==float(a["duration"])==34.
            with tmp.open("rb") as stream: header=stream.read(250000)
            assert 0<header.find(b"moov")<header.find(b"mdat")
            assert digest(tmp,"v")==source and timestamps(tmp)==timing
            h=digest(tmp,"a")
            if label in audio: assert h==audio[label]
            else: audio[label]=h
            metrics=analyse(tmp,ref)
            audit['movies'][name]={"codec":m,"picture_matches_source":True,"timing_matches_source":True,
              "video_stream":source,"audio_stream":h,**metrics}
            tmp.replace(out)
            print(name,metrics,flush=True)
    assert audio["Interface"]!=audio["Minimal"]
    Path("minimal/checks.json").write_text(json.dumps(audit,indent=2)+"\n")
    print("4 masters delivered. All 4 video streams, timestamps and 44 press timings verified.")
if __name__=="__main__": main()
