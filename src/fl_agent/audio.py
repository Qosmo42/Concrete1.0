import math
import io
import struct
from pathlib import Path
from .errors import AgentError

def dependencies():
    try:
        import numpy as np
        import soundfile as sf
        return np, sf
    except ImportError as e: raise AgentError("AUDIO_DEPENDENCY_MISSING", "Install the audio extra: pip install 'fl-studio-agent[audio]'", {"module": str(e)}) from e

def open_audio(path, sf):
    """Decode standard files and FL's RIFF-wrapped Ogg Vorbis samples.
    Never pretend compressed bytes are raw PCM, or rewrite the original file.
    """
    path=Path(path)
    try:
        sound=sf.SoundFile(path);sound._fl_agent_container="standard";return sound
    except sf.LibsndfileError as original:
        if not path.is_file():raise AgentError("AUDIO_MISSING","Audio file does not exist") from original
        with path.open("rb") as source:
            header=source.read(12)
            if header[:4]!=b"RIFF" or header[8:]!=b"WAVE":raise AgentError("AUDIO_DECODE_FAILED",str(original)) from original
            length=path.stat().st_size;end=struct.unpack_from("<I",header,4)[0]+8
            if end>length:raise AgentError("AUDIO_CONTAINER_INVALID","Truncated RIFF file")
            codec=None;payload=None
            while source.tell()+8<=end:
                chunk=source.read(8);name,size=chunk[:4],struct.unpack_from("<I",chunk,4)[0]
                if source.tell()+size>end:raise AgentError("AUDIO_CONTAINER_INVALID","RIFF chunk extends past file")
                if name==b"fmt ":
                    if size<2:raise AgentError("AUDIO_CONTAINER_INVALID","Invalid fmt chunk")
                    codec=struct.unpack("<H",source.read(2))[0];source.seek(size-2,1)
                elif name==b"data":
                    if size>512*1024*1024:raise AgentError("AUDIO_CONTAINER_TOO_LARGE","Compressed WAV payload exceeds 512 MiB")
                    payload=source.read(size)
                else:source.seek(size,1)
                if size&1:source.seek(1,1)
            if codec==0x674F and payload and payload.startswith(b"OggS"):
                blob=io.BytesIO(payload)
                try:sound=sf.SoundFile(blob)
                except sf.LibsndfileError as e:raise AgentError("AUDIO_DECODE_FAILED",str(e)) from e
                sound._fl_agent_backing=blob;sound._fl_agent_container="riff-wrapped-ogg-vorbis";return sound
            if payload and payload.startswith(b"wvpk"):raise AgentError("AUDIO_CODEC_UNSUPPORTED","WavPack-compressed WAV requires an additional decoder; bytes are not PCM")
        raise AgentError("AUDIO_DECODE_FAILED",str(original),{"wave_codec":codec}) from original

def analyze(path):
    np,sf=dependencies();path=Path(path)
    if not path.is_file(): raise AgentError("AUDIO_MISSING","Audio file does not exist")
    with open_audio(path,sf) as audio:
        channels,frames=audio.channels,audio.frames
        peak=np.zeros(channels);sq=np.zeros(channels);sums=np.zeros(channels);clipped=np.zeros(channels,dtype=np.int64);nonfinite=0;read=0
        for block in audio.blocks(blocksize=65536,dtype="float64",always_2d=True):
            nonfinite+=int((~np.isfinite(block)).sum());block=np.nan_to_num(block,nan=0,posinf=0,neginf=0)
            peak=np.maximum(peak,np.max(np.abs(block),axis=0));sq+=np.sum(block*block,axis=0);sums+=np.sum(block,axis=0);clipped+=np.sum(np.abs(block)>=1,axis=0);read+=len(block)
        rms=np.sqrt(sq/max(1,read));dc=sums/max(1,read)
        def db(values):return [None if x==0 else float(20*math.log10(x)) for x in values]
        return {"path":str(path.resolve()),"samplerate":audio.samplerate,"channels":channels,"frames":frames,"duration_seconds":frames/audio.samplerate,
                "format":audio.format,"source_container":audio._fl_agent_container,"subtype":audio.subtype,"sample_peak_dbfs":db(peak),"rms_dbfs":db(rms),"dc_offset":dc.tolist(),"samples_at_or_above_full_scale":clipped.tolist(),
                "nonfinite_samples":nonfinite,"silent":bool(np.all(peak<1e-4)),"music_quality_evaluated":False,"lufs":None,"true_peak_dbfs":None}

def preview(path, output, start=0, duration=15):
    np,sf=dependencies()
    if not isinstance(start,(int,float)) or not math.isfinite(start) or start<0 or not isinstance(duration,(int,float)) or not math.isfinite(duration) or not 0<duration<=600:
        raise AgentError("INVALID_ARGUMENT","Preview start must be nonnegative and duration 0..600 seconds")
    path,output=Path(path).resolve(),Path(output).resolve()
    if path==output: raise AgentError("INVALID_ARGUMENT","Preview must not overwrite its source")
    if output.exists(): raise AgentError("OUTPUT_EXISTS","Choose a new preview output path")
    output.parent.mkdir(parents=True,exist_ok=True)
    with open_audio(path,sf) as source:
        position=round(start*source.samplerate)
        if position>=source.frames:raise AgentError("INVALID_ARGUMENT","Start is beyond the audio file")
        source.seek(position);data=source.read(min(round(duration*source.samplerate),source.frames-position),dtype="float32",always_2d=True)
        sf.write(output,data,source.samplerate,subtype="FLOAT",format="WAV")
    return {"path":str(output),"duration_seconds":len(data)/source.samplerate,"gain_changed":False,"subtype":"FLOAT","rendered_by_fl":False}
