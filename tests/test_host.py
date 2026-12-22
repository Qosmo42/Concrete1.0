import json,os
from types import SimpleNamespace
import pytest

def request(host,op,args=None,rid="one",**other):
    return json.loads(host.dispatch_json(json.dumps({"operation":op,"args":args or {},"request_id":rid,**other})))

def test_pid_and_protocol_guards(host,monkeypatch):
    monkeypatch.setattr(host,"execute",lambda *a:pytest.fail("should not execute"))
    assert request(host,"doctor",pid=os.getpid()+1)["error"]["code"]=="PID_MISMATCH"
    assert request(host,"doctor",rid="two",protocol=99)["error"]["code"]=="PROTOCOL_MISMATCH"

def test_unknown_fields_rejected(host,monkeypatch):
    monkeypatch.setattr(host,"execute",lambda *a:pytest.fail("should not execute"))
    assert request(host,"channel.get",{"index":0,"raw_memory":1})["error"]["code"]=="INVALID_ARGUMENT"

def test_unknown_operation_not_arbitrary_eval(host,monkeypatch):
    monkeypatch.setattr(host,"execute",lambda *a:pytest.fail("should not execute"))
    assert request(host,"eval",{"source":"1+1"})["error"]["code"]=="UNSUPPORTED_OPERATION"

def test_duplicate_request_not_reapplied(host,monkeypatch):
    calls=[];monkeypatch.setattr(host,"execute",lambda op,args:calls.append(op) or {"value":1})
    first=request(host,"channel.get",{"index":0});second=request(host,"channel.get",{"index":0})
    assert first==second and len(calls)==1

def test_conflict_does_not_poison_original_cache(host,monkeypatch):
    calls=[];monkeypatch.setattr(host,"execute",lambda op,args:calls.append(op) or {"value":1})
    first=request(host,"channel.get",{"index":0})
    assert request(host,"channel.get",{"index":1})["error"]["code"]=="REQUEST_ID_CONFLICT"
    assert request(host,"channel.get",{"index":0})==first and len(calls)==1

def test_error_response_not_reexecuted(host,monkeypatch):
    calls=[]
    def fail(*args):calls.append(1);raise RuntimeError("partial state")
    monkeypatch.setattr(host,"execute",fail)
    a=request(host,"channel.get",{"index":0});b=request(host,"channel.get",{"index":0})
    assert a==b and len(calls)==1 and a["error"]["details"]["state_may_have_changed"]

@pytest.mark.parametrize("raw",["[]","null","5","{}","{bad}"])
def test_bad_envelopes(host,raw):
    assert not json.loads(host.dispatch_json(raw))["ok"]

def test_stale_channel_is_not_modified(host,monkeypatch):
    calls=[];channels=SimpleNamespace(channelCount=lambda:1,getChannelName=lambda idx:"Different",setChannelVolume=lambda *a:calls.append(a))
    monkeypatch.setattr(host,"api",lambda name:channels)
    result=request(host,"channel.set",{"index":0,"expected_name":"Bass","values":{"volume":.5}})
    assert result["error"]["code"]=="STALE_TARGET" and not calls

def test_native_channel_set_readback(host,monkeypatch):
    state={"volume":.75};calls=[]
    channels=SimpleNamespace(channelCount=lambda:1,getChannelName=lambda idx:"Bass",setChannelVolume=lambda idx,value:(calls.append((idx,value)),state.update(volume=value)))
    monkeypatch.setattr(host,"api",lambda name:channels)
    monkeypatch.setattr(host,"channel_snapshot",lambda idx:{"index":idx,"volume":state["volume"]})
    result=request(host,"channel.set",{"index":0,"values":{"volume":.6}})
    assert result["ok"] and result["result"]["channel"]["volume"]==.6 and calls==[(0,.6)]

def test_multi_field_request_validates_before_writing(host,monkeypatch):
    calls=[];channels=SimpleNamespace(channelCount=lambda:1,getChannelName=lambda idx:"Bass",setChannelVolume=lambda *a:calls.append(a))
    monkeypatch.setattr(host,"api",lambda name:channels)
    result=request(host,"channel.set",{"index":0,"values":{"volume":.5,"pan":9}})
    assert not result["ok"] and not calls

def test_routing_cycle_prevents_write(host,monkeypatch):
    calls=[];m=SimpleNamespace(trackCount=lambda:3,getRouteSendActive=lambda a,b:(a,b)==(1,0),setRouteTo=lambda *a:calls.append(a))
    monkeypatch.setattr(host,"api",lambda name:m)
    r=request(host,"mixer.route.set",{"source":0,"destination":1})
    assert r["error"]["code"]=="ROUTING_CYCLE" and not calls

def test_no_dangerous_ffi_in_subinterpreter():
    from pathlib import Path
    source=(Path(__file__).parents[1]/"bridge/fl_agent_runtime.py").read_text(encoding="utf-8")
    assert "import ctypes" not in source and "eval(" not in source and "exec(" not in source


def test_damaged_native_names_reported(host,monkeypatch):
    monkeypatch.setattr(host,"execute",lambda *a:{"name":"bad\ufffdname"})
    r=request(host,"doctor")
    assert r["ok"] and r["warnings"][0]["code"]=="NATIVE_TEXT_DECODE_LOSS"


def test_native_sampler_creation_count_check(host,monkeypatch):
    import json
    from types import SimpleNamespace
    count=[1]
    channels=SimpleNamespace(channelCount=lambda:count[0])
    def create():count[0]+=1;return json.dumps({"ok":True,"native_channel":1})
    monkeypatch.setattr(host,"api",lambda name:channels)
    monkeypatch.setattr(host,"private",lambda:SimpleNamespace(add_sampler=create))
    monkeypatch.setattr(host,"channel_snapshot",lambda index:{"index":index})
    r=host.execute("channel.add",{});assert r["channel"]["index"]==1 and count[0]==2

def test_native_channel_remove_stale_guard(host,monkeypatch):
    from types import SimpleNamespace
    calls=[];channels=SimpleNamespace(channelCount=lambda:2,getChannelName=lambda idx:"Changed")
    monkeypatch.setattr(host,"api",lambda name:channels)
    monkeypatch.setattr(host,"private",lambda:SimpleNamespace(removeChannel=lambda index:calls.append(index)))
    with __import__("pytest").raises(host.HostError):host.execute("channel.remove",{"index":1,"expected_name":"Scratch"})
    assert not calls
