from pathlib import Path
import numpy as np
import soundfile as sf
import pytest
from fl_agent import assets,audio
from fl_agent.errors import AgentError

def test_index_search_unicode_and_remove(isolated):
    root=isolated/"素材";root.mkdir();p=root/"鼓 kick.wav";p.write_bytes(b"x")
    (root/"ignore.txt").write_text("not a sample",encoding="utf-8")
    assert assets.index([root])["scanned"]==1
    results=assets.search("鼓",kind="audio");assert results["total"]==1
    key=results["resources"][0]["id"];assert assets.get(key)["path"]==str(p.resolve())
    p.unlink();assets.index([root]);assert assets.search()["total"]==0

def test_index_nested_roots_not_duplicated(isolated):
    root=isolated/"Packs";child=root/"Drums";child.mkdir(parents=True);(child/"Kick.wav").write_bytes(b"x")
    assert assets.index([root,child])["scanned"]==1

def test_search_is_literal_and_sql_safe(isolated):
    root=isolated/"samples";root.mkdir();(root/"Kick.wav").write_bytes(b"x");assets.index([root])
    assert assets.search("' OR 1=1 --")["total"]==0
    assert assets.search("%")["total"]==0
    assert assets.search("K_ck")["total"]==0

def test_changed_asset_reported(isolated):
    root=isolated/"samples";root.mkdir();p=root/"Kick.wav";p.write_bytes(b"x");assets.index([root]);key=assets.search()["resources"][0]["id"]
    p.write_bytes(b"longer");assert assets.get(key)["changed_since_index"]

def test_missing_asset_error(isolated):
    with pytest.raises(AgentError) as e:assets.get("unknown")
    assert e.value.code=="ASSET_NOT_FOUND"

@pytest.mark.parametrize("limit",[0,-1,1001,True])
def test_search_limit_guard(isolated,limit):
    with pytest.raises(AgentError):assets.search(limit=limit)

def test_analysis_is_technical_not_music_score(isolated):
    path=isolated/"input.wav";samples=np.column_stack([np.zeros(48000),np.full(48000,.25)])
    sf.write(path,samples,48000,subtype="FLOAT")
    r=audio.analyze(path);assert r["duration_seconds"]==1 and r["channels"]==2
    assert r["sample_peak_dbfs"][0] is None and abs(r["sample_peak_dbfs"][1]+12.0412)<.001
    assert r["music_quality_evaluated"] is False and r["lufs"] is None and r["true_peak_dbfs"] is None

def test_preview_preserves_gain_and_source(isolated):
    p=isolated/"input.wav";sf.write(p,np.full(48000,.25),48000,subtype="PCM_24");before=p.read_bytes();out=isolated/"preview.wav"
    r=audio.preview(p,out,.25,.5);samples,sr=sf.read(out)
    assert r["rendered_by_fl"] is False and len(samples)==24000 and sr==48000 and np.allclose(samples,.25)
    assert p.read_bytes()==before
    with pytest.raises(AgentError):audio.preview(p,p)
    with pytest.raises(AgentError):audio.preview(p,out)

@pytest.mark.parametrize("start,duration",[(-1,1),(0,0),(0,float("nan")),(0,601),(float("inf"),1)])
def test_preview_invalid_range(isolated,start,duration):
    with pytest.raises(AgentError):audio.preview(isolated/"missing.wav",isolated/"out.wav",start,duration)


def test_fl_ogg_compressed_wav(isolated):
    import io,struct
    stream=io.BytesIO();sf.write(stream,np.full(2205,.1),22050,format="OGG",subtype="VORBIS");payload=stream.getvalue()
    fmt=struct.pack("<HHIIHH",0x674F,1,22050,22050,1,16)
    chunks=b"fmt "+struct.pack("<I",len(fmt))+fmt+b"data"+struct.pack("<I",len(payload))+payload+(b"\x00" if len(payload)&1 else b"")
    path=isolated/"compressed.wav";path.write_bytes(b"RIFF"+struct.pack("<I",4+len(chunks))+b"WAVE"+chunks);before=path.read_bytes()
    result=audio.analyze(path);assert result["source_container"]=="riff-wrapped-ogg-vorbis" and result["frames"]>0
    audio.preview(path,isolated/"preview.wav",duration=.05)
    assert path.read_bytes()==before

def test_invalid_riff_chunks_not_reinterpreted_as_pcm(isolated):
    import struct
    path=isolated/"bad.wav";path.write_bytes(b"RIFF"+struct.pack("<I",20)+b"WAVEdata"+struct.pack("<I",999)+b"12345678")
    with pytest.raises(AgentError) as e:audio.analyze(path)
    assert e.value.code=="AUDIO_CONTAINER_INVALID"


def test_preview_does_not_clip_float_headroom(isolated):
    source=isolated/"float.wav";sf.write(source,np.array([1.01,-1.01,.25]),48000,subtype="FLOAT")
    out=isolated/"float-preview.wav";r=audio.preview(source,out,duration=1);samples,_=sf.read(out)
    assert r["subtype"]=="FLOAT" and samples[0]>1 and samples[1]<-1
