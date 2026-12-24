"""Encode only after every Blender frame is complete, then decode the finished audio and video."""
import json,shutil,sys,subprocess
from pathlib import Path

def encode(root,output):
    encoder=shutil.which('ffmpeg')
    if not encoder:
        import imageio_ffmpeg
        encoder=imageio_ffmpeg.get_ffmpeg_exe()
    frames=root/'frames'
    assert all((frames/f'{n:04d}.png').is_file() for n in range(1,241))
    score=root/'Score.wav'
    if not score.exists():score=root/'score.wav'
    subprocess.run([encoder,'-nostdin','-n','-loglevel','error','-framerate','24','-start_number','1','-i',str(frames/'%04d.png'),'-i',str(score),'-t','10','-vcodec','libx264','-crf','16','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','224k','-movflags','+faststart','-metadata','title=Hellwake | Ash Cathedral',str(output)],check=True)
    p=subprocess.run([encoder,'-nostdin','-v','error','-xerror','-i',str(output),'-map','0:v:0','-map','0:a:0','-progress','pipe:1','-f','null','-'],capture_output=True,text=True,check=True)
    log=dict(x.split('=',1) for x in p.stdout.splitlines() if '=' in x)
    assert int(log['frame'])==240 and abs(int(log['out_time_us'])/1e6-10)<.08,log
    print(log['frame'],log['out_time'],output.stat().st_size)
if __name__=='__main__':encode(*map(Path,sys.argv[1:]))
