"""Exercise the frozen CLI, isolated installation, audio and background jobs."""
import argparse,json,os,subprocess,time,uuid
from pathlib import Path
from fl_agent import win32
from fl_agent.manifest import sha256

def main():
    p=argparse.ArgumentParser();p.add_argument("--pid",type=int,required=True);args=p.parse_args()
    root=Path(__file__).resolve().parents[1];exe=root/"dist/fl-agent.exe"
    work=root/"artifacts"/("package-smoke-"+uuid.uuid4().hex[:8]);work.mkdir(parents=True)
    env=os.environ.copy();env["FL_AGENT_HOME"]=str(work/"state");env["CODEX_HOME"]=str(work/"codex")
    report={"exe_sha256":sha256(exe),"exe_bytes":exe.stat().st_size,"checks":[],"work":str(work),"full_plan_complete":False}
    def run(binary,*command):
        result=subprocess.run([str(binary),*map(str,command)],capture_output=True,encoding="utf-8",timeout=120,env=env,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        try:value=json.loads(result.stdout)
        except ValueError:raise RuntimeError("Bad frozen output: "+result.stdout+result.stderr)
        if result.returncode or not value.get("ok"):raise RuntimeError(str(command)+": "+str(value)+result.stderr)
        report["checks"].append(" ".join(map(str,command[:2])))
        return value.get("result",value)
    caps=run(exe,"capabilities");assert len(caps["operations"])>=40
    report["live_verified_operations"]=sum(x["verification"]=="live_tested_on_target_build" for x in caps["operations"].values())
    run(exe,"session","list")
    def reject(*command,code):
        result=subprocess.run([str(exe),*map(str,command)],capture_output=True,encoding="utf-8",timeout=30,env=env,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        value=json.loads(result.stdout)
        assert result.returncode and not value["ok"] and value["error"]["code"]==code,value
        report["checks"].append("rejected "+" ".join(map(str,command[:2])))
    reject("session","start",code="EXISTING_FL_SESSION")
    reject("session","start","--independent","--project",root/"artifacts/fixtures/official-playlist-reference.flp",code="INDEPENDENT_PROJECT_OPEN_UNSUPPORTED")
    install=run(exe,"install","--destination",work/"app","--no-path");installed=Path(install["executable"])
    assert installed.is_file() and (Path(install["skill_path"])/"SKILL.md").is_file()
    run(installed,"capabilities")
    attached=run(installed,"session","attach","--pid",args.pid);assert attached["pid"]==args.pid and attached["native_thread"]==attached["ui_thread"]
    run(installed,"project","scene","--pid",args.pid)
    scratch=run(installed,"channel","add","--pid",args.pid)["channel"]["index"]
    try:
        kick=r"C:\Program Files\Image-Line\FL Studio 2026\Data\Patches\Packs\Drums\Kicks\22in Kick.wav"
        loaded=run(installed,"assets","load","--pid",args.pid,"--json",json.dumps({"channel":scratch,"path":kick}));assert loaded["verification"]=="separate-native-binding-readback"
        current=run(installed,"notes","read","--pid",args.pid,"--json",json.dumps({"pattern":1,"channel":scratch}))
        payload={"pattern":1,"channel":scratch,"expected_fingerprint":current["fingerprint"],"notes":[{"position_ticks":0,"length_ticks":96,"key":60}]}
        run(installed,"notes","write","--pid",args.pid,"--json",json.dumps(payload))
        readback=run(installed,"notes","read","--pid",args.pid,"--json",json.dumps({"pattern":1,"channel":scratch}));assert readback["notes"][0]["key"]==60
        run(installed,"notes","write","--pid",args.pid,"--json",json.dumps({"pattern":1,"channel":scratch,"expected_fingerprint":readback["fingerprint"],"notes":[]}))
    finally:run(installed,"channel","remove","--pid",args.pid,"--json",json.dumps({"index":scratch}))

    kicks=Path(r"C:\Program Files\Image-Line\FL Studio 2026\Data\Patches\Packs\Drums\Kicks")
    run(installed,"assets","index","--root",kicks)
    found=run(installed,"assets","search","kick","--type","audio","--limit","1")
    assert found["resources"]
    preview=run(installed,"assets","preview",found["resources"][0]["id"],"--output",work/"preview.wav","--duration","5")
    assert preview["rendered_by_fl"] is False
    analysis=run(installed,"audio","analyze",work/"preview.wav");assert analysis["frames"]>0 and analysis["music_quality_evaluated"] is False
    task=json.dumps({"steps":[{"operation":"transport.status","args":{}},{"operation":"channel.list","args":{}}]})
    job=run(installed,"batch","run","--pid",args.pid,"--async","--json",task)
    deadline=time.monotonic()+60
    while True:
        state=run(installed,"job","status",job["job_id"])
        if state["state"] in ("completed","failed","cancelled","indeterminate"):break
        if time.monotonic()>deadline:raise RuntimeError("Worker did not complete: "+str(state))
        time.sleep(.2)
    assert state["state"]=="completed" and len(state["results"])==2,str(state)
    for pid in (job.get("worker_pid"),state.get("worker_pid")):
        deadline=time.monotonic()+5
        while pid and win32.alive(pid) and time.monotonic()<deadline:time.sleep(.05)
    removed=run(exe,"uninstall","--destination",work/"app");assert removed["complete"],str(removed)
    report["install_uninstall_complete"]=True;report["background_job_complete"]=True
    (root/"artifacts/package-verification.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({"checks":len(report["checks"]),"live_verified_operations":report["live_verified_operations"],"install_uninstall_complete":True,"background_job_complete":True},ensure_ascii=False))
if __name__=="__main__":main()
