"""Verify 0.3 only in a dedicated fixture; preserve all original reference data."""
import argparse,ctypes,json
from pathlib import Path
from ctypes import wintypes as W
from fl_agent import client
from fl_agent.config import resource_root
from fl_agent.manifest import sha256

def main():
    p=argparse.ArgumentParser();p.add_argument("--pid",type=int,required=True);a=p.parse_args();pid=a.pid
    attachment=client.attach(pid);assert attachment.get("ok"),attachment
    info=client.rpc(pid,"project.info")["result"];assert "\\artifacts\\fixtures\\" in info["path"],"Dedicated fixture required"
    u=ctypes.WinDLL("user32");u.GetForegroundWindow.restype=W.HWND;focus=u.GetForegroundWindow();checks=[]
    def call(op,args=None):
        r=client.rpc(pid,op,args,timeout=90 if op=="project.save" else 30);assert r.get("ok"),r;checks.append(op);return r["result"]
    added=call("channel.add");idx=added["channel"]["index"]
    try:
        wave=Path(r"C:\Program Files\Image-Line\FL Studio 2026\Data\Patches\Packs\Drums\Kicks\22in Kick.wav")
        loaded=call("assets.load",{"channel":idx,"path":str(wave)});assert loaded["resolved_sample_path"]==str(wave)
        call("channel.sample",{"index":idx})
    finally:call("channel.remove",{"index":idx})
    preset=next(Path(r"C:\Program Files\Image-Line\FL Studio 2026\Data\Patches\Plugin database\Generators").rglob("FL Keys.fst"))
    instrument=call("plugin.add",{"path":str(preset)});idx=instrument["channel"]["index"]
    try:
        assert instrument["channel"]["plugin"]=="FL Keys";call("plugin.parameters",{"index":idx})
    finally:call("channel.remove",{"index":idx})
    clips=call("playlist.clips");assert clips["clips"]
    item=clips["clips"][0]
    try:
        call("playlist.clip.set",{"index":0,"expected_fingerprint":clips["fingerprint"],"position_ticks":384,"length_ticks":768,"track":2})
        changed=call("playlist.clips");assert changed["clips"][0]["position_ticks"]==384
    finally:
        current=call("playlist.clips");call("playlist.clip.set",{"index":0,"expected_fingerprint":current["fingerprint"],"position_ticks":item["position_ticks"],"length_ticks":item["length_ticks"],"track":item["track"]})
    assert call("playlist.clips")["fingerprint"]==clips["fingerprint"],"Clip restoration failed"
    output=Path(__file__).resolve().parents[1]/"artifacts/fixtures/followup-save.flp"
    if output.exists():output=output.with_name("followup-save-"+__import__("uuid").uuid4().hex[:8]+".flp")
    saved=call("project.save",{"path":str(output),"as_copy":True});assert output.read_bytes()[:4]==b"FLhd" and not saved["project_data_rewritten"]
    assert call("project.info")==info,"Copy save changed current filename or dirty state"
    report={"pid":pid,"checks":checks,"foreground_unchanged":focus==u.GetForegroundWindow(),"fixture":info["path"],"saved_project":str(output),"full_plan_complete":False,"earlier_crash_record":"artifacts/native-save-failure.json"}
    report.update(bridge_sha256=sha256(resource_root()/"fl-agent-control-v1.dll"),runtime_sha256=sha256(resource_root()/"fl_agent_runtime.py"),note_codec_sha256=sha256(resource_root()/"fl_agent_note_codec.py"),contract_sha256=sha256(resource_root()/"fl_agent_contract.py"))
    Path(__file__).resolve().parents[1].joinpath("artifacts/followup-verification.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({"checks":len(checks),"foreground_unchanged":report["foreground_unchanged"],"fixture_save_only":True},ensure_ascii=False))
if __name__=="__main__":main()
