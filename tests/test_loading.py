from pathlib import Path
import pytest
from fl_agent import client,win32
from fl_agent.errors import AgentError

def test_audio_load_missing_file_rejected_without_connection(monkeypatch,tmp_path):
    monkeypatch.setattr(win32,"Pipe",lambda *a:pytest.fail("must not connect"))
    with pytest.raises(AgentError) as e:client.rpc(1,"assets.load",{"channel":0,"path":str(tmp_path/"missing.wav")})
    assert e.value.code=="INVALID_AUDIO_RESOURCE"

def test_load_requires_one_resource_reference(monkeypatch):
    monkeypatch.setattr(win32,"Pipe",lambda *a:pytest.fail("must not connect"))
    with pytest.raises(AgentError):client.rpc(1,"assets.load",{"channel":0})
    with pytest.raises(AgentError):client.rpc(1,"assets.load",{"channel":0,"path":"a.wav","resource_id":"b"})

def test_bad_plugin_path_rejected(monkeypatch,tmp_path):
    monkeypatch.setattr(win32,"Pipe",lambda *a:pytest.fail("must not connect"))
    monkeypatch.setattr(win32,"process_path",lambda pid:r"C:\Program Files\Image-Line\FL Studio 2026\FL64.exe")
    p=tmp_path/"third-party.fst";p.write_bytes(b"not a generator")
    with pytest.raises(AgentError) as e:client.rpc(1,"plugin.add",{"path":str(p)})
    assert e.value.code=="BUILTIN_GENERATOR_REQUIRED"

def test_sample_native_path_matches_factory_alias(monkeypatch):
    native=r"%FLStudioFactoryData%\Data\Patches\Packs\Kick.wav"
    expected=r"C:\FL\Data\Patches\Packs\Kick.wav"
    monkeypatch.setattr(win32,"process_path",lambda pid:r"C:\FL\FL64.exe")
    monkeypatch.setattr(client,"rpc",lambda *a,**k:{"ok":True,"result":{"sample_path":native}})
    r=client.verify_response(1,"assets.load",{"channel":0,"path":expected},{"ok":True,"result":{}},1)
    assert r["ok"] and r["result"]["verification"]=="separate-native-binding-readback"

def test_wrong_binding_is_not_success(monkeypatch):
    monkeypatch.setattr(win32,"process_path",lambda pid:r"C:\FL\FL64.exe")
    monkeypatch.setattr(client,"rpc",lambda *a,**k:{"ok":True,"result":{"sample_path":r"C:\wrong.wav"}})
    r=client.verify_response(1,"assets.load",{"channel":0,"path":r"C:\expected.wav"},{"ok":True,"result":{}},1)
    assert not r["ok"] and r["error"]["code"]=="SAMPLE_READBACK_MISMATCH"
