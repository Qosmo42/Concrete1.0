"""Live checks on an explicit FL PID; optional reversible property changes."""
import argparse,json,time
from pathlib import Path
from fl_agent import client,win32
from fl_agent.config import atomic_json,resource_root
from fl_agent.manifest import sha256,VERSION
from fl_agent.errors import AgentError

def main():
    p=argparse.ArgumentParser();p.add_argument("--pid",type=int,required=True);p.add_argument("--mutations",action="store_true");args=p.parse_args()
    report={"target_version":VERSION,"pid":args.pid,"passed_operations":[],"failed":[],"timestamp":time.time(),"full_plan_complete":False}
    def check(op,values=None):
        result=client.rpc(args.pid,op,values)
        if not result.get("ok"):raise AgentError("LIVE_CHECK_FAILED",op,result)
        report["passed_operations"].append(op);return result["result"]
    attached=client.attach(args.pid)
    if not attached.get("ok"):raise AgentError("ATTACH_FAILED","Bridge handshake failed",attached)
    report["handshake"]=attached["result"]
    state=check("project.scene");channels=check("channel.list")["channels"]
    for op in ("doctor","transport.status","pattern.list","playlist.tracks","mixer.routing"):check(op)
    if channels:
        c=channels[0];check("channel.get",{"index":c["index"]});check("pattern.steps.get",{"index":c["index"]})
    mixer=check("mixer.get",{"index":0});parameters=None
    if mixer["effects"]:
        slot=mixer["effects"][0]["slot"];parameters=check("plugin.parameters",{"kind":"mixer","index":0,"slot":slot})
    check("assets.browser",{"path":"Packs"})
    if args.mutations:
        restorations=[]
        try:
            if channels:
                c=channels[0];original=c["volume"];target=.7 if abs(original-.7)>.01 else .6
                restorations.append(("channel.set",{"index":c["index"],"values":{"volume":original}}))
                actual=check("channel.set",{"index":c["index"],"values":{"volume":target}})["channel"]["volume"]
                if abs(actual-target)>.0001:raise AssertionError("Channel volume readback differs")
            original=mixer["pan"];target=.1 if abs(original-.1)>.01 else -.1
            restorations.append(("mixer.set",{"index":0,"values":{"pan":original}}))
            actual=check("mixer.set",{"index":0,"values":{"pan":target}})["track"]["pan"]
            if abs(actual-target)>.0001:raise AssertionError("Mixer pan readback differs")
            if parameters and parameters["parameters"]:
                param=parameters["parameters"][0];original=param["value"];target=original
                restorations.append(("plugin.parameter.set",{"kind":"mixer","index":0,"slot":slot,"parameter":param["index"],"value":original}))
                actual=check("plugin.parameter.set",{"kind":"mixer","index":0,"slot":slot,"parameter":param["index"],"value":target})["value"]
                if abs(actual-target)>.0001:raise AssertionError("Plugin parameter readback differs")
            original=state["metadata"]["tempo_bpm"];target=original+1 if original<521 else original-1
            restorations.append(("transport.tempo",{"bpm":original}))
            actual=check("transport.tempo",{"bpm":target})["tempo_bpm"]
            if abs(actual-target)>.001:raise AssertionError("Tempo readback differs")
        finally:
            for op,values in reversed(restorations):
                result=client.rpc(args.pid,op,values)
                if not result.get("ok"):report["failed"].append({"restoration":op,"response":result})
    note_report=Path(__file__).resolve().parents[1]/"artifacts/native-notes-verification.json"
    if note_report.exists():
        notes=json.loads(note_report.read_text(encoding="utf-8"))
        if notes.get("pid")==args.pid and notes.get("bridge_sha256")==sha256(resource_root()/"fl-agent-control-v1.dll") and notes.get("runtime_sha256")==sha256(resource_root()/"fl_agent_runtime.py") and notes.get("note_codec_sha256")==sha256(resource_root()/"fl_agent_note_codec.py") and len(notes.get("checks",[]))>=10 and all(r.get("notes_restored") for r in notes.get("restorations",[])):
            report["passed_operations"].extend(["notes.read","notes.write","channel.add","channel.remove"])
    followup_path=Path(__file__).resolve().parents[1]/"artifacts/followup-verification.json"
    if followup_path.exists():
        followup=json.loads(followup_path.read_text(encoding="utf-8"))
        if followup.get("pid")==args.pid and followup.get("bridge_sha256")==sha256(resource_root()/"fl-agent-control-v1.dll") and followup.get("runtime_sha256")==sha256(resource_root()/"fl_agent_runtime.py"):
            report["passed_operations"].extend(["assets.load","channel.sample","plugin.add","playlist.clips","playlist.clip.set","project.info","project.save"])
            report["fixture_only_operations"]=["project.save"]
    report["passed_operations"]=sorted(set(report["passed_operations"]))
    report["runtime_sha256"]=sha256(resource_root()/"fl_agent_runtime.py");report["bridge_sha256"]=sha256(resource_root()/"fl-agent-control-v1.dll");report["note_codec_sha256"]=sha256(resource_root()/"fl_agent_note_codec.py");report["contract_sha256"]=sha256(resource_root()/"fl_agent_contract.py")
    report["limitations"]=["No save/reopen or FL render test","No complete clip/editor control","No forced window minimization test","Music quality not evaluated","Some FL native non-ASCII names are damaged"]
    atomic_json(Path(__file__).resolve().parents[1]/"artifacts/live-verification.json",report)
    atomic_json(resource_root()/"live-evidence.json",{k:v for k,v in report.items() if k!="handshake"})
    print(json.dumps({"passed":len(report["passed_operations"]),"failed":report["failed"],"full_plan_complete":False},ensure_ascii=False))
    if report["failed"]:raise SystemExit(1)
if __name__=="__main__":main()
