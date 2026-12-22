import argparse
import json
import sys
from pathlib import Path
from . import __version__, assets, client, jobs, win32
from .config import load_config, resource_root
from .contract import load_registry
from .errors import AgentError
from .manifest import inspect_installation

def parser():
    p=argparse.ArgumentParser(prog="fl-agent",description="Background FL Studio control. JSON output by default; --json supplies operation arguments. Alpha: inspect capabilities before composing.")
    p.add_argument("--version",action="version",version=__version__)
    sub=p.add_subparsers(dest="command",required=True)
    d=sub.add_parser("doctor",help="Inspect local FL binaries and, optionally, the live bridge");d.add_argument("--pid",type=int);d.add_argument("--timeout",type=float,default=30)
    cap=sub.add_parser("capabilities",help="Machine-readable API schemas, implementation gaps and verification status");cap.add_argument("--pid",type=int)
    ses=sub.add_parser("session",help="FL instance lifecycle");ss=ses.add_subparsers(dest="action",required=True)
    ss.add_parser("list")
    for action in ("attach","detach"):
        q=ss.add_parser(action);q.add_argument("--pid",type=int,required=True);q.add_argument("--timeout",type=float,default=30)
    q=ss.add_parser("start");q.add_argument("--fl-path");q.add_argument("--project");q.add_argument("--independent",action="store_true",help="Start a new empty FL process without project forwarding");q.add_argument("--timeout",type=float,default=90)
    a=sub.add_parser("assets",help="Local resource index and optional live browser");aa=a.add_subparsers(dest="action",required=True)
    q=aa.add_parser("index");q.add_argument("--root",action="append")
    q=aa.add_parser("add-root");q.add_argument("path")
    q=aa.add_parser("search");q.add_argument("query",nargs="?",default="");q.add_argument("--type",dest="kind");q.add_argument("--limit",type=int,default=30);q.add_argument("--offset",type=int,default=0)
    q=aa.add_parser("get");q.add_argument("resource")
    q=aa.add_parser("preview");q.add_argument("resource");q.add_argument("--output",required=True);q.add_argument("--start",type=float,default=0);q.add_argument("--duration",type=float,default=15)
    q=aa.add_parser("browser");operation_args(q,"assets.browser")
    q=aa.add_parser("load");operation_args(q,"assets.load")
    a=sub.add_parser("audio",help="Objective file analysis / preview; not FL rendering");aa=a.add_subparsers(dest="action",required=True)
    q=aa.add_parser("analyze");q.add_argument("path")
    q=aa.add_parser("preview");q.add_argument("path");q.add_argument("--output",required=True);q.add_argument("--start",type=float,default=0);q.add_argument("--duration",type=float,default=15)
    q=aa.add_parser("edit");operation_args(q,"audio.edit")
    b=sub.add_parser("batch",help="Validated, serial task execution with durable progress");bb=b.add_subparsers(dest="action",required=True)
    for action in ("validate","run"):
        q=bb.add_parser(action);input_args(q)
        if action=="run":q.add_argument("--pid",type=int,required=True);q.add_argument("--async",dest="asynchronous",action="store_true");q.add_argument("--timeout",type=float,default=30)
    j=sub.add_parser("job");jj=j.add_subparsers(dest="action",required=True)
    for action in ("status","cancel"):
        q=jj.add_parser(action);q.add_argument("job_id")
    q=sub.add_parser("install",help="Install CLI resources and Codex skill into user directories");q.add_argument("--destination");q.add_argument("--no-path",action="store_true");q.add_argument("--skill-only",action="store_true")
    q=sub.add_parser("uninstall",help="Remove owned install files; live mapped binaries may require FL exit");q.add_argument("--destination")
    q=sub.add_parser("_worker",help=argparse.SUPPRESS);q.add_argument("job_id")
    # Generate nested command groups from the public capability registry.
    groups={}
    for op,spec in load_registry().items():
        if op=="doctor" or op.startswith(("assets.","audio.")):continue
        parts=op.split(".");cursor=sub;prefix=""
        for part in parts[:-1]:
            prefix=prefix+"."+part if prefix else part
            if prefix not in groups:
                q=cursor.add_parser(part,help="FL "+prefix+" operations");groups[prefix]=q.add_subparsers(dest="group_"+prefix,required=True)
            cursor=groups[prefix]
        q=cursor.add_parser(parts[-1],help=spec["description"]);operation_args(q,op)
    return p

def input_args(p):
    source=p.add_mutually_exclusive_group();source.add_argument("--json",dest="json_args",help="JSON argument object");source.add_argument("--input",help="UTF-8 JSON file, or '-' for stdin")

def operation_args(p,operation):
    p.set_defaults(operation=operation);p.add_argument("--pid",type=int,required=True);p.add_argument("--timeout",type=float,default=30);p.add_argument("--request-id");input_args(p)

def payload(args):
    try:
        raw=Path(args.input).read_text(encoding="utf-8-sig") if getattr(args,"input",None) and args.input!="-" else sys.stdin.read() if getattr(args,"input",None)=="-" else getattr(args,"json_args",None) or "{}"
        return json.loads(raw,parse_constant=lambda x:(_ for _ in ()).throw(ValueError("Nonfinite JSON number: "+x)))
    except (ValueError,OSError) as e:raise AgentError("INVALID_JSON",str(e)) from e

def doctor(pid=None,timeout=30):
    inventory=win32.sessions();config=load_config();path=next((x.get("executable") for x in inventory if x.get("pid")==pid),None) or config.get("fl_path") or next((x.get("executable") for x in inventory if x.get("executable")),None)
    result={"cli_version":__version__,"sessions":inventory,"native_resources_present":all((resource_root()/f).is_file() for f in ("fl-agent-control-v1.dll","fl-agent-injector.exe")),"background_only":True,"overall_acceptance":"incomplete"}
    if path:result["installation"]=inspect_installation(path)
    if pid:
        try:result["bridge"]=client.rpc(pid,"doctor",timeout=timeout)
        except AgentError as e:result["bridge"]={"ok":False,"error":e.as_dict()}
    return result

def capabilities(pid=None):
    ops=load_registry();evidence_path=resource_root()/"live-evidence.json";evidence={}
    if evidence_path.is_file():
        from .manifest import sha256
        candidate=json.loads(evidence_path.read_text(encoding="utf-8"))
        if candidate.get("runtime_sha256")==sha256(resource_root()/"fl_agent_runtime.py") and candidate.get("bridge_sha256")==sha256(resource_root()/"fl-agent-control-v1.dll") and candidate.get("note_codec_sha256")==sha256(resource_root()/"fl_agent_note_codec.py") and candidate.get("contract_sha256")==sha256(resource_root()/"fl_agent_contract.py"):evidence=candidate
    verified=set(evidence.get("passed_operations",[]))
    for name,spec in ops.items():spec["verification"]="live_tested_fixture_only" if name in evidence.get("fixture_only_operations",[]) else "live_tested_on_target_build" if name in verified else "not_live_verified" if spec["implementation"]=="implemented" else "unsupported"
    result={"protocol":1,"cli_version":__version__,"overall_acceptance":"incomplete","operations":ops,"index_conventions":{"channel":"zero-based","mixer":"zero-based; Master=0","mixer_slot":"zero-based 0..9","pattern":"one-based","playlist_track":"one-based","plugin_parameter":"zero-based"},"music_quality_judge":"human","evidence":evidence}
    if pid:result["bridge"]=client.rpc(pid,"doctor")
    return result

def execute(args):
    if getattr(args,"pid",None) is not None and args.pid<=0:raise AgentError("INVALID_ARGUMENT","PID must be positive")
    if hasattr(args,"timeout") and (not 0<args.timeout<=120):raise AgentError("INVALID_ARGUMENT","Timeout must be 0..120 seconds")
    if getattr(args,"operation",None):return client.rpc(args.pid,args.operation,payload(args),args.timeout,args.request_id)
    if args.command=="doctor":return doctor(args.pid,args.timeout)
    if args.command=="capabilities":return capabilities(args.pid)
    if args.command=="session":
        if args.action=="list":return {"sessions":win32.sessions()}
        if args.action=="attach":return client.attach(args.pid,args.timeout)
        if args.action=="detach":return client.detach(args.pid,args.timeout)
        if args.action=="start":
            from .sessions import start
            return start(args.fl_path,args.project,args.independent,args.timeout)
    if args.command=="assets":
        if args.action=="index":return assets.index(args.root)
        if args.action=="add-root":return assets.add_root(args.path)
        if args.action=="search":return assets.search(args.query,args.kind,args.limit,args.offset)
        if args.action=="get":return assets.get(args.resource)
        if args.action=="preview":
            from .audio import preview
            return preview(assets.get(args.resource)["path"],args.output,args.start,args.duration)
    if args.command=="audio":
        from .audio import analyze,preview
        if args.action=="analyze":return analyze(args.path)
        if args.action=="preview":return preview(args.path,args.output,args.start,args.duration)
    if args.command=="batch":
        if args.action=="validate":return {"valid":True,"steps":jobs.validate_steps(payload(args)),"fl_state_checked":False,"atomic":False}
        return jobs.create(args.pid,payload(args),args.asynchronous,args.timeout)
    if args.command=="job":return jobs.read(args.job_id) if args.action=="status" else jobs.cancel(args.job_id)
    if args.command=="_worker":return jobs.run(args.job_id)
    if args.command in ("install","uninstall"):
        from .install import install,uninstall
        return install(args.destination,not args.no_path,args.skill_only) if args.command=="install" else uninstall(args.destination)
    raise AgentError("INVALID_COMMAND","Unknown command")

def main(argv=None):
    if hasattr(sys.stdout,"reconfigure"):sys.stdout.reconfigure(encoding="utf-8",errors="strict")
    if hasattr(sys.stderr,"reconfigure"):sys.stderr.reconfigure(encoding="utf-8",errors="replace")
    args=parser().parse_args(argv)
    try:
        result=execute(args)
        if isinstance(result,dict) and "ok" in result:envelope=result
        else:envelope={"ok":True,"result":result,"warnings":[]}
        if args.command=="_worker" and result.get("state") in ("failed","indeterminate"):envelope["ok"]=False
        if args.command=="batch" and args.action=="run" and result.get("state") in ("failed","indeterminate"):envelope["ok"]=False
        print(json.dumps(envelope,ensure_ascii=False,allow_nan=False));return 0 if envelope.get("ok") else 1
    except AgentError as e:
        print(json.dumps({"ok":False,"error":e.as_dict()},ensure_ascii=False,allow_nan=False));return 1
    except KeyboardInterrupt:
        print(json.dumps({"ok":False,"error":{"code":"INTERRUPTED","message":"Operation may have reached FL; reread state before retrying"}}));return 130
    except Exception as e:
        print(json.dumps({"ok":False,"error":{"code":"CLI_ERROR","message":str(e),"details":{"type":type(e).__name__}}},ensure_ascii=False));return 1
