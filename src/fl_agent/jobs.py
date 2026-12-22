import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path
from .config import atomic_json, state_root
from .contract import ContractError, load_registry, validate
from .errors import AgentError
from . import client, win32

def directory(job_id):
    try:
        if str(uuid.UUID(job_id))!=job_id:raise ValueError("canonical UUID required")
    except (ValueError,TypeError,AttributeError) as e:raise AgentError("INVALID_JOB_ID","Job ID must be a canonical UUID") from e
    return state_root()/"jobs"/job_id

def validate_steps(payload):
    if not isinstance(payload,dict) or set(payload)!={"steps"} or not isinstance(payload["steps"],list) or not 1<=len(payload["steps"])<=1000:
        raise AgentError("INVALID_BATCH","Expected an object with 1..1000 steps")
    registry=load_registry()
    for i,step in enumerate(payload["steps"]):
        if not isinstance(step,dict) or set(step)-{"operation","args"} or not isinstance(step.get("operation"),str):raise AgentError("INVALID_BATCH","Invalid step",{"step":i})
        spec=registry.get(step["operation"])
        if not spec or spec["implementation"]!="implemented":raise AgentError("UNSUPPORTED_OPERATION",spec.get("gap","Unknown operation") if spec else "Unknown operation",{"step":i})
        try:validate(spec["arguments"],step.get("args",{}))
        except ContractError as e:raise AgentError("INVALID_BATCH",str(e),{"step":i}) from e
    return payload["steps"]

def create(pid,payload,asynchronous=False,timeout=30):
    steps=validate_steps(payload)
    # Establish a trustworthy connection before recording a runnable job.
    handshake=client.rpc(pid,"doctor",timeout=timeout)
    if not handshake.get("ok"):return handshake
    job_id=str(uuid.uuid4());root=directory(job_id)
    job={"job_id":job_id,"pid":pid,"state":"queued","steps":steps,"results":[],"created_at":time.time(),"timeout":timeout,"atomic":False,"automatic_replay":False,"worker_pid":None}
    atomic_json(root/"job.json",job)
    if asynchronous:
        args=[sys.executable,"_worker",job_id] if getattr(sys,"frozen",False) else [sys.executable,"-m","fl_agent","_worker",job_id]
        environment=os.environ.copy()
        if getattr(sys,"frozen",False):environment["PYINSTALLER_RESET_ENVIRONMENT"]="1"
        try:
            with (root/"worker.log").open("ab") as log:
                proc=subprocess.Popen(args,stdin=subprocess.DEVNULL,stdout=log,stderr=log,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),env=environment)
        except OSError as e:
            job["state"]="failed";job["error"]={"code":"WORKER_LAUNCH_FAILED","message":str(e)};atomic_json(root/"job.json",job)
            raise AgentError("WORKER_LAUNCH_FAILED",str(e)) from e
        # Worker owns subsequent state writes; don't overwrite its running state.
        return {"job_id":job_id,"state":"queued","worker_pid":proc.pid}
    return run(job_id)

def read(job_id):
    root=directory(job_id)
    try:job=json.loads((root/"job.json").read_text(encoding="utf-8"))
    except FileNotFoundError as e:raise AgentError("JOB_NOT_FOUND","Unknown job") from e
    if job["state"] in ("running","executing") and job.get("worker_pid") and not win32.alive(job["worker_pid"]):
        job["observed_state"]="interrupted_indeterminate";job["warning"]="Worker exited; reread FL state before any replay"
    job["cancel_requested"]=(root/"cancel.flag").exists()
    job["worker_claimed"]=(root/"worker.claim").exists()
    return job

def cancel(job_id):
    root=directory(job_id);job=read(job_id)
    if job["state"] in ("completed","failed","cancelled","indeterminate"):return {"job_id":job_id,"state":job["state"],"cancel_requested":False}
    (root/"cancel.flag").write_text("cancel after the current host operation",encoding="utf-8")
    return {"job_id":job_id,"state":job["state"],"cancel_requested":True,"current_operation_interruptible":False}

def run(job_id):
    root=directory(job_id);job=read(job_id)
    if job["state"]!="queued":raise AgentError("JOB_NOT_RUNNABLE","A started job is never automatically replayed")
    try:
        fd=os.open(root/"worker.claim",os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    except FileExistsError as e:raise AgentError("JOB_ALREADY_CLAIMED","A worker already claimed this job; it is never automatically replayed") from e
    with os.fdopen(fd,"w",encoding="utf-8") as claim:claim.write(str(os.getpid()))
    job["worker_pid"]=os.getpid();job["state"]="running";atomic_json(root/"job.json",job)
    try:
        with win32.instance_lock(job["pid"],job["timeout"]):
            for i,step in enumerate(job["steps"]):
                if (root/"cancel.flag").exists():job["state"]="cancelled";break
                job["state"]="executing";job["current_step"]=i;atomic_json(root/"job.json",job)
                request_id=str(uuid.uuid5(uuid.UUID(job_id),"step-%d"%i))
                result=client.rpc(job["pid"],step["operation"],step.get("args",{}),timeout=job["timeout"],request_id=request_id,lock=False)
                job["results"].append({"step":i,"request_id":request_id,"response":result});atomic_json(root/"job.json",job)
                if not result.get("ok"):job["state"]="failed";break
            else:job["state"]="completed"
    except AgentError as e:
        job["state"]="indeterminate" if e.details.get("state_may_have_changed") else "failed";job["error"]=e.as_dict()
    except Exception as e:
        job["state"]="indeterminate";job["error"]={"code":"WORKER_ERROR","message":str(e),"details":{"state_may_have_changed":True}}
    job["finished_at"]=time.time();job["remaining_steps"]=len(job["steps"])-len(job["results"]);atomic_json(root/"job.json",job)
    return job
