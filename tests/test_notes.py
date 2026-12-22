import struct
import pytest
from fl_agent.note_codec import encode,decode
from fl_agent.contract import load_registry,validate,ContractError

def test_codec_full_roundtrip():
    note={"position_ticks":123,"length_ticks":456,"key":71,"group":11,"velocity":.75,"pan":.25,"release":.5,"filter_cutoff":.125,"filter_resonance":.875,"pitch_offset_native":-12,"repeats":3,"color":5,"slide":True,"porta":True,"muted":True,"selected":True}
    raw=encode(note);result=decode(raw);assert encode(result)==raw
    for name,value in note.items():assert result[name]==value

def test_native_step_roundtrip():
    raw="0000000000400000000000003c0000007800400040648080"
    note=decode(raw);assert note["step"] and note["length_ticks"]==0 and encode(note)==raw

def test_zero_length_regular_note_rejected():
    with pytest.raises(ValueError):encode({"position_ticks":0,"length_ticks":0,"key":60})

@pytest.mark.parametrize("name,value",[("key",132),("key",True),("position_ticks",-1),("length_ticks",-1),("velocity",1.1),("pan",float("nan")),("selected",1),("repeats",15),("color",16),("pitch_offset_native",121)])
def test_bad_note_arguments(name,value):
    note={"position_ticks":0,"length_ticks":96,"key":60};note[name]=value
    with pytest.raises(ValueError):encode(note)

def test_unknown_native_flag_preserved():
    raw=bytearray.fromhex(encode({"position_ticks":0,"length_ticks":96,"key":60}));struct.pack_into("<I",raw,4,0x00120003);raw[19]=0x40
    before=raw.hex();assert encode(decode(before))==before

def test_quantization_explicit():
    assert decode(encode({"position_ticks":0,"length_ticks":96,"key":60,"velocity":.8}))["velocity"]==102/128

def test_write_requires_fingerprint():
    with pytest.raises(ContractError):validate(load_registry()["notes.write"]["arguments"],{"channel":0,"notes":[]})

def test_write_schema_accepts_readback_metadata():
    note=decode(encode({"position_ticks":0,"length_ticks":96,"key":60}));note["ordinal"]=0
    validate(load_registry()["notes.write"]["arguments"],{"channel":0,"expected_fingerprint":"0"*64,"notes":[note]})

def test_native_note_pool_host_adapter(host,monkeypatch):
    import json
    from types import SimpleNamespace
    raw=encode({"position_ticks":0,"length_ticks":96,"key":60})
    native=SimpleNamespace(read_notes=lambda *args:json.dumps({"ok":True,"offset":0,"total_matching_notes":1,"records":[{"ordinal":0,"raw":raw}]}))
    monkeypatch.setattr(host,"private",lambda:native)
    monkeypatch.setattr(host,"api",lambda name:SimpleNamespace(patternNumber=lambda:1,getRecPPQ=lambda:96))
    result=host.execute("notes.read",{})
    assert result["notes"][0]["key"]==60 and result["ppq"]==96 and result["time_unit"]=="project_ticks"

def test_native_write_codec_precheck_before_mutation(host,monkeypatch):
    from types import SimpleNamespace
    calls=[]
    monkeypatch.setattr(host,"api",lambda name:SimpleNamespace(patternNumber=lambda:1))
    monkeypatch.setattr(host,"index",lambda *args:0)
    monkeypatch.setattr(host,"private",lambda:SimpleNamespace(write_notes=lambda *a:calls.append(a)))
    with pytest.raises(host.HostError):host.execute("notes.write",{"channel":0,"expected_fingerprint":"0"*64,"notes":[{"key":60}]})
    assert not calls
