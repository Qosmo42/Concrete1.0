"""Live native note data checks. No playback, project close, or UI input.
Uses channel 0 in patterns 1/2 and restores only when our last fingerprint still matches.
"""
import argparse,json,subprocess,sys
from collections import Counter
from pathlib import Path
from fl_agent import client
from fl_agent.note_codec import encode
from fl_agent.config import resource_root
from fl_agent.manifest import sha256

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--pid",type=int,required=True);a=parser.parse_args();pid=a.pid
    attachment=client.attach(pid);assert attachment.get("ok"),attachment
    def read(pattern,**kw):
        r=client.rpc(pid,"notes.read",{"pattern":pattern,"channel":0,**kw});assert r.get("ok"),r;return r["result"]
    originals={p:read(p) for p in (1,2)}
    assert all(not r["has_more"] for r in originals.values()),"Fixture target too large"
    last={p:r["fingerprint"] for p,r in originals.items()}
    report={"pid":pid,"checks":[],"restorations":[],"full_plan_complete":False}
    def write(pattern,notes):
        before=read(pattern);assert before["fingerprint"]==last[pattern],"Concurrent edit"
        r=client.rpc(pid,"notes.write",{"pattern":pattern,"channel":0,"expected_fingerprint":before["fingerprint"],"notes":notes});assert r.get("ok"),r
        last[pattern]=r["result"]["fingerprint"];return r["result"]
    notes=[{"position_ticks":0,"length_ticks":96,"key":60,"velocity":.75},
           {"position_ticks":0,"length_ticks":96,"key":64,"velocity":.5},
           {"position_ticks":0,"length_ticks":96,"key":67,"velocity":.625},
           {"position_ticks":96,"length_ticks":96,"key":72,"velocity":.875,"pan":.25,"release":.25,"filter_cutoff":.75,"filter_resonance":.25,"color":2,"group":3,"pitch_offset_native":-5,"repeats":2,"slide":True,"porta":True,"muted":True,"selected":True},
           {"position_ticks":192,"length_ticks":0,"key":60,"step":True,"velocity":.75}]
    scratch=None
    try:
        added=client.rpc(pid,"channel.add");assert added.get("ok"),added;scratch=added["result"]["channel"]["index"]
        report["checks"].append("background_sampler_creation")
        r=write(1,notes);assert r["dirty_notification_verified"];report["checks"].append("native_replace_and_dirty_notification")
        actual=read(1);expected=Counter(encode(n) for n in notes);assert Counter(n["raw"] for n in actual["notes"])==expected;report["checks"].append("all_expression_fields_and_same_time_chord")
        page=read(1,offset=1,limit=2);assert len(page["notes"])==2 and page["has_more"];report["checks"].append("pagination")
        cmd=[sys.executable,"-m","fl_agent","notes","read","--pid",str(pid),"--json",'{"pattern":1,"channel":0}']
        fresh=subprocess.run(cmd,capture_output=True,encoding="utf-8",timeout=30);response=json.loads(fresh.stdout);assert response["ok"] and len(response["result"]["notes"])==len(notes);report["checks"].append("fresh_cli_process_reads_native_existing_notes")
        r=write(1,actual["notes"]);assert not r["changed"];report["checks"].append("lossless_read_write_roundtrip")
        # Use a real second native channel, not a software fixture, to check preservation.
        other=client.rpc(pid,"notes.write",{"pattern":1,"channel":scratch,"expected_fingerprint":last[1],"notes":[{"position_ticks":0,"length_ticks":96,"key":55,"color":3}]});assert other.get("ok"),other;last[1]=other["result"]["fingerprint"]
        other_before=client.rpc(pid,"notes.read",{"pattern":1,"channel":scratch})["result"]["notes"]
        write(1,notes+[{"position_ticks":288,"length_ticks":96,"key":77}])
        other_after=client.rpc(pid,"notes.read",{"pattern":1,"channel":scratch})["result"]["notes"]
        assert [n["raw"] for n in other_before]==[n["raw"] for n in other_after];report["checks"].append("other_native_channel_preserved")
        write(1,notes)
        other_clear=client.rpc(pid,"notes.write",{"pattern":1,"channel":scratch,"expected_fingerprint":last[1],"notes":[]});assert other_clear.get("ok"),other_clear;last[1]=other_clear["result"]["fingerprint"]
        old=originals[1]["fingerprint"]
        stale=client.rpc(pid,"notes.write",{"pattern":1,"channel":0,"expected_fingerprint":old,"notes":[]});assert not stale["ok"] and stale["error"]["code"]=="STALE_NOTE_POOL";assert read(1)["fingerprint"]==last[1];report["checks"].append("stale_fingerprint_rejects_without_mutation")
        write(2,[{"position_ticks":0,"length_ticks":192,"key":55}]);assert read(2)["notes"][0]["key"]==55 and read(1)["fingerprint"]==last[1];report["checks"].append("independent_pattern_scope")
    finally:
        for pattern in (2,1):
            current=read(pattern)
            if current["fingerprint"]!=last[pattern]:raise RuntimeError("Concurrent manual edit preserved; restoration skipped")
            r=write(pattern,originals[pattern]["notes"]);restored=read(pattern)
            assert Counter(n["raw"] for n in restored["notes"])==Counter(n["raw"] for n in originals[pattern]["notes"])
            report["restorations"].append({"pattern":pattern,"notes_restored":True,"fingerprint":restored["fingerprint"]})
        if scratch is not None:
            removed=client.rpc(pid,"channel.remove",{"index":scratch});assert removed.get("ok"),removed;report["checks"].append("background_sampler_removal")
    report.update(bridge_sha256=sha256(resource_root()/"fl-agent-control-v1.dll"),runtime_sha256=sha256(resource_root()/"fl_agent_runtime.py"),note_codec_sha256=sha256(resource_root()/"fl_agent_note_codec.py"),contract_sha256=sha256(resource_root()/"fl_agent_contract.py"))
    output=Path(__file__).resolve().parents[1]/"artifacts/native-notes-verification.json";output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":main()
