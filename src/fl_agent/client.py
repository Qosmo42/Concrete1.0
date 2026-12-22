import json
import struct
import subprocess
import time
import uuid
from pathlib import Path
from . import win32
from .config import resource_root, state_root, atomic_json
from .errors import AgentError
from .manifest import require_installation, sha256
from .contract import load_registry, validate, ContractError

MAX_FRAME = 1024 * 1024

def rpc(pid, operation, args=None, timeout=30, request_id=None, lock=True, verify=True):
    spec=load_registry().get(operation)
    if spec is None or spec["implementation"]!="implemented":raise AgentError("UNSUPPORTED_OPERATION",spec.get("gap","Unknown operation") if spec else "Unknown operation")
    try: validate(spec["arguments"],args or {})
    except ContractError as e: raise AgentError("INVALID_ARGUMENT",str(e)) from e
    if operation in ("assets.load","plugin.add"):
        from . import assets
        args=dict(args or {})
        if ("resource_id" in args)==("path" in args):raise AgentError("INVALID_ARGUMENT","Supply exactly one resource_id or path")
        if "resource_id" in args:
            resource=assets.get(args.pop("resource_id"))
            expected_kind="audio" if operation=="assets.load" else "generator"
            if resource["kind"]!=expected_kind:raise AgentError("UNSUPPORTED_ASSET_TYPE","Resource must be a local "+expected_kind)
            args["path"]=resource["path"]
        path=Path(args["path"]).resolve()
        if operation=="assets.load":
            if not path.is_file() or path.suffix.lower() not in assets.AUDIO_EXT:raise AgentError("INVALID_AUDIO_RESOURCE","Expected an existing supported local audio file")
        else:
            fl_root=Path(win32.process_path(pid)).parent
            generators=fl_root/"Plugins"/"Fruity"/"Generators"
            names={p.name.casefold() for p in generators.iterdir() if p.is_dir()}
            database=fl_root/"Data"/"Patches"/"Plugin database"/"Generators"
            if not path.is_file() or path.suffix.lower()!=".fst" or not path.is_relative_to(database) or path.stem.casefold() not in names:
                raise AgentError("BUILTIN_GENERATOR_REQUIRED","Only recognized FL native generator database presets are enabled")
        args["path"]=str(path)
    if operation=="project.save":
        args=dict(args or {});path=Path(args["path"]).resolve()
        if path.suffix.lower()!=".flp":raise AgentError("INVALID_PROJECT_PATH","Expected .flp output")
        if not path.parent.is_dir():raise AgentError("OUTPUT_DIRECTORY_MISSING","Create the output directory before saving")
        args["path"]=str(path)
    if spec["mutates_fl"]: require_installation(win32.process_path(pid))
    request_id = request_id or str(uuid.uuid4())
    payload = json.dumps({"protocol":1,"pid":pid,"request_id":request_id,"operation":operation,"args":args or {}}, ensure_ascii=False, allow_nan=False).encode("utf-8")
    if len(payload) > MAX_FRAME: raise AgentError("REQUEST_TOO_LARGE", "Request exceeds the 1 MiB frame limit")
    def send():
        with win32.Pipe(pid, timeout) as pipe:
            pipe.io(struct.pack("<I",len(payload)) + payload)
            size = struct.unpack("<I", pipe.io(size=4))[0]
            if not 0 < size <= MAX_FRAME: raise AgentError("INVALID_RESPONSE", "Invalid bridge response frame size", {"state_may_have_changed":True})
            raw=pipe.io(size=size)
            pipe.io(b"\x01")
            try: result = json.loads(raw.decode("utf-8"))
            except (UnicodeError, ValueError) as e: raise AgentError("INVALID_RESPONSE", str(e), {"state_may_have_changed":True}) from e
        if not isinstance(result, dict): raise AgentError("INVALID_RESPONSE", "Bridge returned a non-object result")
        if result.get("ok"):
            if result.get("pid") != pid or result.get("protocol") != 1 or result.get("request_id") != request_id:
                raise AgentError("INVALID_RESPONSE", "PID, protocol, or request ID mismatch", {"state_may_have_changed":True})
        return verify_response(pid,operation,args or {},result,timeout) if verify else result
    if lock:
        with win32.instance_lock(pid, timeout): return send()
    return send()

def attach(pid, timeout=30):
    path = win32.process_path(pid)
    if Path(path).name.lower() != "fl64.exe": raise AgentError("INVALID_TARGET", "Target process is not FL64.exe")
    installation = require_installation(path)
    resources = persistent_runtime()
    injector, dll = resources / "fl-agent-injector.exe", resources / "fl-agent-control-v1.dll"
    if not injector.is_file() or not dll.is_file(): raise AgentError("NATIVE_COMPONENT_MISSING", "Build native resources or install the Windows release")
    with win32.instance_lock(pid, timeout):
        try:
            result = rpc(pid, "doctor", timeout=timeout, lock=False)
        except AgentError as e:
            if e.code != "BRIDGE_NOT_CONNECTED": raise
            flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            try:
                completed = subprocess.run([str(injector), str(pid), str(dll)], capture_output=True, encoding="utf-8", errors="replace", timeout=timeout, creationflags=flags)
            except subprocess.TimeoutExpired as exc:
                raise AgentError("BRIDGE_INJECTION_TIMEOUT", "Injector timed out; do not automatically inject again", {"pid": pid, "state_may_have_changed": True}) from exc
            if completed.returncode:
                raise AgentError("BRIDGE_INJECTION_FAILED", "Native bridge could not be loaded", {"exit_code":completed.returncode,"stderr":completed.stderr.strip()})
            deadline = time.monotonic() + timeout
            while True:
                try: result = rpc(pid, "doctor", timeout=max(1,deadline-time.monotonic()), lock=False); break
                except AgentError as ex:
                    if ex.code != "BRIDGE_NOT_CONNECTED" or time.monotonic() >= deadline: raise
                    time.sleep(.1)
        if not result.get("ok"): return result
        if (result["result"].get("runtime_sha256") != sha256(resources / "fl_agent_runtime.py") or
            result["result"].get("bridge_sha256") != sha256(resources / "fl-agent-control-v1.dll") or
            result["result"].get("note_codec_sha256") != sha256(resources/"fl_agent_note_codec.py") or
            result["result"].get("contract_sha256") != sha256(resources/"fl_agent_contract.py") or
            result["result"].get("native_thread") != result["result"].get("ui_thread")):
            raise AgentError("BRIDGE_RUNTIME_MISMATCH", "Running bridge uses a different host runtime; detach it and attach the matching release")
    result["result"]["installation"] = installation
    return result


def detach(pid, timeout=30):
    payload=b'{"operation":"bridge.detach"}'
    with win32.instance_lock(pid,timeout), win32.Pipe(pid,timeout) as pipe:
        pipe.io(struct.pack("<I",len(payload))+payload)
        size=struct.unpack("<I",pipe.io(size=4))[0]
        if not 0<size<=MAX_FRAME: raise AgentError("INVALID_RESPONSE","Invalid detach response")
        raw=pipe.io(size=size);pipe.io(b"\x01");result=json.loads(raw)
    result["pid"]=pid
    return result


def persistent_runtime():
    import hashlib, shutil
    original=resource_root()
    names=("fl-agent-control-v1.dll","fl-agent-injector.exe","fl_agent_runtime.py","fl_agent_contract.py","fl_agent_note_codec.py","operations.json")
    for name in names:
        if not (original/name).is_file():raise AgentError("NATIVE_COMPONENT_MISSING","Missing runtime resource: "+name)
    hashes={name:sha256(original/name) for name in names}
    generation=hashlib.sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest()[:24]
    target=state_root()/"runtimes"/generation
    marker=target/"runtime-manifest.json"
    if target.exists() and any(target.iterdir()) and not marker.exists():raise AgentError("RUNTIME_CONFLICT","Unmanaged runtime cache")
    target.mkdir(parents=True,exist_ok=True)
    for name,digest in hashes.items():
        dest=target/name
        if dest.exists() and sha256(dest)!=digest:raise AgentError("RUNTIME_CONFLICT","Modified runtime cache: "+str(dest))
        if not dest.exists():shutil.copy2(original/name,dest)
    atomic_json(marker,{"owner":"fl-studio-agent","files":hashes,"generation":generation})
    return target


def verify_response(pid, operation, args, response, timeout):
    """FL may enqueue mixer/parameter edits; read after the UI dispatch returns.
    Never block FL's main thread waiting for its own deferred events.
    """
    if not response.get("ok"):return response
    plans={
        "channel.set":("channel.get",{"index":args.get("index")},"channel",args.get("values",{})),
        "mixer.set":("mixer.get",{"index":args.get("index")},"track",args.get("values",{})),
        "transport.tempo":("transport.status",{},None,{"tempo_bpm":args.get("bpm")}),
        "plugin.parameter.set":("plugin.parameters",{k:args[k] for k in ("index","kind","slot") if k in args},None,{"value":args.get("value")}),
        "pattern.steps.set":("pattern.steps.get",{"index":args.get("index"),"count":len(args.get("steps",""))},None,{"steps":args.get("steps")}),
    }
    if operation=="project.save":
        from .project_files import normalize_native_save
        response["result"].update(normalize_native_save(args["path"]))
        return response
    if operation=="assets.load":
        observed=rpc(pid,"channel.sample",{"index":args["channel"]},timeout=timeout,lock=False,verify=False)
        if not observed.get("ok"):return observed
        binding=observed["result"]["sample_path"]
        binding=binding.replace("%FLStudioFactoryData%",str(Path(win32.process_path(pid)).parent))
        if Path(binding).resolve()!=Path(args["path"]).resolve():
            return {"ok":False,"error":{"code":"SAMPLE_READBACK_MISMATCH","message":"Native sample binding differs from requested file","details":{"requested":args["path"],"native":binding,"state_may_have_changed":True}}}
        response["result"].update(resolved_sample_path=str(Path(binding).resolve()),verification="separate-native-binding-readback")
        return response
    if operation not in plans:return response
    readop,readargs,key,expected=plans[operation];deadline=time.monotonic()+min(3,timeout);actual={}
    while True:
        observed=rpc(pid,readop,readargs,timeout=max(1,min(timeout,deadline-time.monotonic())),lock=False,verify=False)
        if not observed.get("ok"):
            return {"ok":False,"pid":pid,"protocol":1,"request_id":response.get("request_id"),"operation":operation,"error":{"code":"READBACK_FAILED","message":"Edit was sent but its resulting state could not be verified","details":{"state_may_have_changed":True,"readback":observed}}}
        actual=observed["result"]
        if operation=="plugin.parameter.set":
            actual=next((p for p in actual["parameters"] if p["index"]==args["parameter"]),{})
        matches=True
        for name,value in expected.items():
            found=actual.get(name)
            if isinstance(value,(int,float)) and not isinstance(value,bool):matches=matches and isinstance(found,(int,float)) and abs(found-value)<=.0001
            else:matches=matches and found==value
        if matches:
            if key:response["result"][key]=actual
            elif operation=="transport.tempo":response["result"]={"tempo_bpm":actual["tempo_bpm"]}
            elif operation=="plugin.parameter.set":response["result"].update(value=actual["value"],display=actual.get("display"))
            else:response["result"]=actual
            response["result"]["verification"]="separate-live-readback"
            return response
        if time.monotonic()>=deadline:
            return {"ok":False,"pid":pid,"protocol":1,"request_id":response.get("request_id"),"operation":operation,"error":{"code":"READBACK_MISMATCH","message":"FL did not read back the requested value; it may be quantized, rejected, or changed externally","details":{"expected":expected,"actual":actual,"state_may_have_changed":True}}}
        time.sleep(.02)
