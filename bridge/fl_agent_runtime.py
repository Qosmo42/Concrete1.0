"""Runs inside FL's Python subinterpreter, exclusively on its UI thread.
No ctypes, UI commands, arbitrary script evaluation, or external DAW simulation.
"""
import hashlib
import importlib
import json
import math
import os
import threading
import sys
import struct
import traceback
from collections import OrderedDict
from fl_agent_note_codec import decode as decode_note, encode as encode_note
from fl_agent_contract import load_registry, validate, ContractError

PROTOCOL = 1
_REGISTRY_JSON = ""
_REGISTRY = json.loads(_REGISTRY_JSON) if _REGISTRY_JSON else {}
MODULES = ("transport", "channels", "playlist", "patterns", "plugins", "arrangement", "general", "mixer")
_recent = globals().get("_recent", OrderedDict())

class HostError(Exception):
    def __init__(self, code, message, details=None):
        super().__init__(message)
        self.code, self.details = code, details or {}

def api(name):
    return importlib.import_module(name)

def private():
    return api("fl_agent_private_mcp")

def integer(value, name, low, high):
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise HostError("INVALID_ARGUMENT", "%s must be an integer in [%s, %s]" % (name, low, high))
    return value

def number(value, name, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise HostError("INVALID_ARGUMENT", "%s must be finite and in [%s, %s]" % (name, low, high))
    return value

def boolean(value, name):
    if not isinstance(value, bool): raise HostError("INVALID_ARGUMENT", name + " must be boolean")
    return value

def text(value, name):
    if not isinstance(value, str) or not value or len(value) > 4096 or "\x00" in value:
        raise HostError("INVALID_ARGUMENT", name + " must be nonempty text without NUL")
    return value

def index(args, kind):
    if kind == "channel":
        mod, count, low = api("channels"), api("channels").channelCount(), 0
    elif kind == "mixer":
        mod, count, low = api("mixer"), api("mixer").trackCount(), 0
    elif kind == "playlist":
        mod, count, low = api("playlist"), api("playlist").trackCount() + 1, 1
    else:
        mod, count, low = api("patterns"), api("patterns").patternMax() + 1, 1
    value = integer(args.get("index"), "index", low, count - 1)
    if "expected_name" in args:
        actual = mod.getChannelName(value) if kind == "channel" else mod.getPatternName(value) if kind == "pattern" else mod.getTrackName(value)
        if "\ufffd" in actual or "\ufffd" in args["expected_name"]:
            raise HostError("NATIVE_NAME_UNREADABLE","FL returned damaged text; do not target by that name")
        if actual != args["expected_name"]:
            raise HostError("STALE_TARGET", "Target name changed; reread the scene", {"actual_name": actual})
    return value

def plugin_target(args):
    kind = args.get("kind", "channel")
    if kind not in ("channel", "mixer"): raise HostError("INVALID_ARGUMENT", "kind must be channel or mixer")
    idx = index(args, kind)
    slot = -1 if kind == "channel" else integer(args.get("slot"), "slot", 0, 9)
    valid = api("plugins").isValid(idx, slot)
    if not valid: raise HostError("INVALID_PLUGIN", "No plugin at specified channel or mixer slot")
    return idx, slot

def call_optional(mod, name, *args):
    try: return getattr(mod, name)(*args)
    except Exception: return None

def channel_snapshot(idx):
    c, p = api("channels"), api("plugins")
    return {"index": idx, "name": c.getChannelName(idx), "color": c.getChannelColor(idx), "type": c.getChannelType(idx),
            "plugin": call_optional(p, "getPluginName", idx, -1), "volume": c.getChannelVolume(idx),
            "pan": c.getChannelPan(idx), "pitch": c.getChannelPitch(idx), "mixer_index": c.getTargetFxTrack(idx),
            "muted": bool(c.isChannelMuted(idx)), "solo": bool(c.isChannelSolo(idx))}

def mixer_snapshot(idx):
    m, p = api("mixer"), api("plugins")
    effects = []
    for slot in range(10):
        if call_optional(p, "isValid", idx, slot):
            effects.append({"slot": slot, "plugin": call_optional(p, "getPluginName", idx, slot)})
    return {"index": idx, "name": m.getTrackName(idx), "color": m.getTrackColor(idx), "volume": m.getTrackVolume(idx),
            "pan": m.getTrackPan(idx), "muted": bool(m.isTrackMuted(idx)), "solo": bool(m.isTrackSolo(idx)),
            "effects": effects}

def scene(args):
    c, p, m, pl, g, t = (api(x) for x in ("channels", "patterns", "mixer", "playlist", "general", "transport"))
    channels = [channel_snapshot(i) for i in range(c.channelCount())]
    pats = [{"index": i, "name": p.getPatternName(i), "length_native": p.getPatternLength(i)} for i in range(1, p.patternCount() + 1)]
    active_mixer = {0} | {x["mixer_index"] for x in channels}
    for i in range(m.trackCount()):
        if any(call_optional(api("plugins"), "isValid", i, s) for s in range(10)) or m.isTrackMuted(i) or m.isTrackSolo(i): active_mixer.add(i)
    mixers = [mixer_snapshot(i) for i in sorted(active_mixer)]
    playlist = [{"index": i, "name": pl.getTrackName(i), "muted": bool(pl.isTrackMuted(i)), "solo": bool(pl.isTrackSolo(i))} for i in range(1, pl.trackCount() + 1)]
    return {"pid": os.getpid(), "metadata": {"title": g.getProjectTitle(), "author": g.getProjectAuthor(), "genre": g.getProjectGenre(),
            "changed": bool(g.getChangedFlag()), "ppq": g.getRecPPQ(), "tempo_bpm": m.getCurrentTempo(1),
            "playing": bool(t.isPlaying()), "current_pattern": p.patternNumber()},
            "channels": channels, "patterns": pats, "current_pattern_summary":{"index":p.patternNumber(),"name":p.getPatternName(p.patternNumber()),"length_native":p.getPatternLength(p.patternNumber())}, "mixer": mixers, "playlist_tracks": playlist,
            "coverage": {"pattern_enumeration_complete": False, "notes": False, "playlist_clips": False, "automation_curves": False, "sample_bindings": False, "plugin_private_state": False},
            "identity_mode": "live-index-with-optional-name-precondition"}

def doctor(args):
    modules = {}
    for name in MODULES + ("fl_agent_private_mcp", "flpianoroll"):
        try:
            mod = api(name)
            modules[name] = {n: {"doc": getattr(getattr(mod,n), "__doc__", None)} for n in dir(mod) if not n.startswith("_") and callable(getattr(mod,n))}
        except Exception as e: modules[name] = {"error": str(e)}
    return {"pid": os.getpid(), "protocol": PROTOCOL, "native_thread": threading.get_native_id(),
            "bridge_path": getattr(sys,"_fl_agent_bridge_path",None), "ui_thread":getattr(sys,"_fl_agent_ui_thread",None),
            "bridge_sha256": getattr(sys,"_fl_agent_bridge_sha256",None),
            "note_codec_sha256":getattr(sys,"_fl_agent_note_codec_sha256",None),"contract_sha256":getattr(sys,"_fl_agent_contract_sha256",None),
            "runtime_path": __file__, "runtime_sha256": getattr(sys,"_fl_agent_runtime_sha256",None),
            "modules": modules, "no_ui_automation": True}

def execute(op, args):
    if op == "playlist.clips":
        result=json.loads(private().read_clips(args.get("offset",0),args.get("limit",1024)))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native clip read failed")
        clips=[]
        for entry in result.pop("records"):
            raw=bytes.fromhex(entry["raw"]);position,base,item,length,reverse,group=struct.unpack_from("<IHHIHH",raw)
            clips.append({"ordinal":entry["ordinal"],"position_ticks":position,"length_ticks":length,"track":500-reverse,"group":group,"kind":"pattern" if item>base else "audio_or_automation","pattern":item-base if item>base else None,"native_item":item,"raw":entry["raw"]})
        result.pop("ok",None);result["clips"]=clips;result["has_more"]=result["offset"]+len(clips)<result["total"];return result
    if op == "playlist.clip.set":
        result=json.loads(private().edit_clip(args["index"],args["expected_fingerprint"],args["position_ticks"],args["length_ticks"],args["track"]))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native clip edit failed")
        result.pop("ok",None);return result
    if op == "project.info":
        result=json.loads(private().project_info())
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native project metadata unavailable")
        result.pop("ok",None);return result
    if op == "playlist.inspect":
        result=json.loads(private().inspect_arrangement())
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native arrangement could not be inspected")
        result.pop("ok",None);return result
    if op == "project.save":
        result=json.loads(private().save_project(args["path"],args.get("as_copy",False)))
        if not result.get("ok"):raise HostError("PROJECT_SAVE_FAILED","Native FL serializer returned failure",result)
        result.pop("ok",None);return result
    if op == "plugin.add":
        if "path" not in args:raise HostError("RESOURCE_RESOLUTION_REQUIRED","Resolve preset in the CLI")
        c=api("channels");p=api("plugins");before=c.channelCount()
        added=json.loads(private().add_sampler())
        if not added.get("ok"):raise HostError(added["error"]["code"],"Native channel creation failed")
        if c.channelCount()!=before+1:raise HostError("CHANNEL_READBACK_FAILED","Channel count did not increase")
        result=json.loads(private().load_file(before,args["path"]))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native preset loading failed",{"partial_channel_index":before})
        if not p.isValid(before,-1):raise HostError("PLUGIN_READBACK_FAILED","Native instrument was not loaded",{"partial_channel_index":before})
        return {"channel":channel_snapshot(before),"preset_path":args["path"],"verification":"native-plugin-readback","license_status_verified":False}
    if op == "assets.load":
        channel=args["channel"];index({"index":channel},"channel")
        if "path" not in args:raise HostError("RESOURCE_RESOLUTION_REQUIRED","Resolve resource_id in the CLI before calling the host")
        result=json.loads(private().load_file(channel,args["path"]))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native file loading failed")
        result.pop("ok",None);return result
    if op == "channel.sample":
        idx=index(args,"channel");result=json.loads(private().sample_info(idx))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native sample binding could not be read")
        result.pop("ok",None);return result
    if op == "channel.inspect":
        idx=index(args,"channel");result=json.loads(private().inspect_channel(idx))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native channel inspection failed")
        result.pop("ok",None);return result
    if op == "channel.add":
        c=api("channels");before=c.channelCount();result=json.loads(private().add_sampler())
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native sampler creation failed")
        if c.channelCount()!=before+1:raise HostError("CHANNEL_READBACK_FAILED","Channel count did not increase")
        return {"channel":channel_snapshot(before),"native_channel":result["native_channel"],"verification":"native-readback"}
    if op == "channel.remove":
        c=api("channels");idx=index(args,"channel");before=c.channelCount();private().removeChannel(idx)
        if c.channelCount()!=before-1:raise HostError("CHANNEL_READBACK_FAILED","Channel count did not decrease")
        return {"removed_index":idx,"remaining_channels":c.channelCount(),"undo_guaranteed":False}
    if op == "notes.write":
        pattern=args.get("pattern",api("patterns").patternNumber());channel=args["channel"];index({"index":channel},"channel")
        try:encoded="".join(encode_note(note) for note in args["notes"])
        except (ValueError,TypeError) as e:raise HostError("INVALID_NOTE",str(e))
        result=json.loads(private().write_notes(pattern,channel,args["expected_fingerprint"],encoded))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native note replacement failed",result)
        result.pop("ok",None);result["time_unit"]="project_ticks";result.setdefault("dirty_notification_verified",not result.get("changed",True))
        return result
    if op == "notes.read":
        pattern=args.get("pattern",api("patterns").patternNumber());channel=args.get("channel",-1)
        if channel!=-1:index({"index":channel},"channel")
        result=json.loads(private().read_notes(pattern,channel,args.get("offset",0),args.get("limit",2048)))
        if not result.get("ok"):raise HostError(result["error"]["code"],"Native note pool could not be read")
        result["notes"]=[dict(decode_note(n["raw"]),ordinal=n["ordinal"]) for n in result.pop("records")]
        result.pop("ok",None);result["has_more"]=result["offset"]+len(result["notes"])<result["total_matching_notes"]
        result["time_unit"]="project_ticks";result["ppq"]=api("general").getRecPPQ()
        return result
    if op == "doctor": return doctor(args)
    if op == "project.scene": return scene(args)
    if op == "transport.status":
        t, m = api("transport"), api("mixer")
        return {"playing": bool(t.isPlaying()), "recording": bool(t.isRecording()), "tempo_bpm": m.getCurrentTempo(1), "song_pos": t.getSongPos(), "loop_mode": t.getLoopMode()}
    if op == "transport.play": api("transport").start(); return {"playing": bool(api("transport").isPlaying())}
    if op == "transport.stop": api("transport").stop(); return {"playing": bool(api("transport").isPlaying())}
    if op == "transport.tempo":
        bpm = number(args.get("bpm"), "bpm", 10, 522)
        api("mixer").setCurrentTempo(bpm,1)
        return {"tempo_bpm": api("mixer").getCurrentTempo(1)}
    if op == "channel.list": return {"channels": [channel_snapshot(i) for i in range(api("channels").channelCount())]}
    if op == "channel.get": return channel_snapshot(index(args, "channel"))
    if op == "channel.set":
        c, idx = api("channels"), index(args, "channel")
        allowed = {"volume", "pan", "pitch", "name", "color", "mixer_index", "muted", "solo"}
        values = args.get("values")
        if not isinstance(values, dict) or not values or set(values) - allowed: raise HostError("INVALID_ARGUMENT", "Invalid channel fields")
        # Validate the whole request before making any change.
        for k, v in values.items():
            if k == "volume": number(v,k,0,1)
            elif k in ("pan", "pitch"): number(v,k,-1,1)
            elif k == "name": text(v,k)
            elif k == "color": integer(v,k,0,0xFFFFFF)
            elif k == "mixer_index": integer(v,k,0,api("mixer").trackCount()-1)
            else: boolean(v,k)
        setters = {"volume": "setChannelVolume", "pan": "setChannelPan", "pitch": "setChannelPitch", "name": "setChannelName", "color": "setChannelColor", "mixer_index": "setTargetFxTrack", "muted": "muteChannel", "solo": "soloChannel"}
        for k,v in values.items(): getattr(c,setters[k])(idx, int(v) if k in ("muted","solo") else v)
        return {"channel": channel_snapshot(idx), "verification": "pending-separate-readback"}
    if op == "pattern.list":
        p = api("patterns")
        return {"current": p.patternNumber(), "pattern_count":p.patternCount(), "pattern_max":p.patternMax(), "patterns": [{"index":i,"name":p.getPatternName(i),"length_native":p.getPatternLength(i)} for i in range(1,p.patternCount()+1)]}
    if op == "pattern.rename":
        p, idx = api("patterns"), index(args, "pattern"); name=text(args.get("name"), "name")
        p.setPatternName(idx,name); return {"index":idx,"name":p.getPatternName(idx)}
    if op == "pattern.select":
        idx=index(args,"pattern");api("patterns").jumpToPattern(idx);return {"current":api("patterns").patternNumber()}
    if op in ("pattern.steps.get", "pattern.steps.set"):
        c, idx = api("channels"), index(args,"channel")
        if op.endswith("set"):
            bits=args.get("steps")
            if not isinstance(bits,str) or not 1<=len(bits)<=1024 or set(bits)-{"0","1"}:raise HostError("INVALID_ARGUMENT","steps must contain 1..1024 binary characters")
            for i,b in enumerate(bits):c.setGridBit(idx,i,int(b))
            count=len(bits)
        else:count=integer(args.get("count",16),"count",1,1024)
        return {"channel_index":idx,"pattern_index":api("patterns").patternNumber(),"steps":"".join("1" if c.getGridBit(idx,i) else "0" for i in range(count))}
    if op == "playlist.tracks":
        p=api("playlist")
        return {"tracks":[{"index":i,"name":p.getTrackName(i),"muted":bool(p.isTrackMuted(i)),"solo":bool(p.isTrackSolo(i))} for i in range(1,p.trackCount()+1)],"clips_readable":False}
    if op == "playlist.track.set":
        p,idx=api("playlist"),index(args,"playlist");values=args.get("values")
        if not isinstance(values,dict) or not values or set(values)-{"name","color","muted","solo"}:raise HostError("INVALID_ARGUMENT","Invalid playlist track fields")
        for k,v in values.items():
            if k=="name":text(v,k)
            elif k=="color":integer(v,k,0,0xFFFFFF)
            else:boolean(v,k)
        for k,v in values.items():getattr(p,{"name":"setTrackName","color":"setTrackColor","muted":"muteTrack","solo":"soloTrack"}[k])(idx,int(v) if k in ("muted","solo") else v)
        return {"index":idx,"name":p.getTrackName(idx),"muted":bool(p.isTrackMuted(idx)),"solo":bool(p.isTrackSolo(idx))}
    if op == "mixer.list": return {"tracks":[mixer_snapshot(i) for i in range(api("mixer").trackCount())]}
    if op == "mixer.get": return mixer_snapshot(index(args,"mixer"))
    if op == "mixer.set":
        m,idx=api("mixer"),index(args,"mixer");values=args.get("values")
        if not isinstance(values,dict) or not values or set(values)-{"volume","pan","name","color","muted","solo"}:raise HostError("INVALID_ARGUMENT","Invalid mixer fields")
        for k,v in values.items():
            if k=="volume":number(v,k,0,1)
            elif k=="pan":number(v,k,-1,1)
            elif k=="name":text(v,k)
            elif k=="color":integer(v,k,0,0xFFFFFF)
            else:boolean(v,k)
        for k,v in values.items():getattr(m,{"volume":"setTrackVolume","pan":"setTrackPan","name":"setTrackName","color":"setTrackColor","muted":"muteTrack","solo":"soloTrack"}[k])(idx,int(v) if k in ("muted","solo") else v)
        return {"track":mixer_snapshot(idx),"verification":"pending-separate-readback"}
    if op == "mixer.routing":
        m=api("mixer"); routes=[]
        for src in range(m.trackCount()):
            for dst in range(m.trackCount()):
                if src!=dst and m.getRouteSendActive(src,dst):routes.append({"source":src,"destination":dst,"level":m.getRouteToLevel(src,dst)})
        return {"routes":routes}
    if op == "mixer.route.set":
        m=api("mixer");src=integer(args.get("source"),"source",0,m.trackCount()-1);dst=integer(args.get("destination"),"destination",0,m.trackCount()-1)
        if src==dst:raise HostError("INVALID_ARGUMENT","Self-routing is not supported")
        enabled=boolean(args.get("enabled",True),"enabled");level=number(args.get("level",1.0),"level",0,1)
        # Check for a feedback cycle before enabling a send.
        if enabled:
            seen=set();stack=[dst]
            while stack:
                n=stack.pop()
                if n==src:raise HostError("ROUTING_CYCLE","Requested route would create a feedback cycle")
                if n in seen:continue
                seen.add(n);stack.extend(i for i in range(m.trackCount()) if i!=n and m.getRouteSendActive(n,i))
        m.setRouteTo(src,dst,int(enabled))
        if enabled:m.setRouteToLevel(src,dst,level)
        return {"source":src,"destination":dst,"enabled":bool(m.getRouteSendActive(src,dst)),"level":m.getRouteToLevel(src,dst)}
    if op == "plugin.parameters":
        p=api("plugins");idx,slot=plugin_target(args)
        return {"plugin":p.getPluginName(idx,slot),"parameters":[{"index":i,"name":p.getParamName(i,idx,slot),"value":p.getParamValue(i,idx,slot),"display":call_optional(p,"getParamValueString",i,idx,slot)} for i in range(p.getParamCount(idx,slot))]}
    if op == "plugin.parameter.set":
        p=api("plugins");idx,slot=plugin_target(args);param=integer(args.get("parameter"),"parameter",0,p.getParamCount(idx,slot)-1);value=number(args.get("value"),"value",0,1)
        p.setParamValue(value,param,idx,slot)
        return {"parameter":param,"value":p.getParamValue(param,idx,slot),"display":call_optional(p,"getParamValueString",param,idx,slot),"verification":"pending-separate-readback"}
    if op == "assets.browser":
        path=args.get("path","")
        if not isinstance(path,str) or "\x00" in path:raise HostError("INVALID_ARGUMENT","Invalid browser path")
        return {"contents":private().getBrowserNames(path,int(boolean(args.get("recursive",False),"recursive"))),
                "warning":"FL's private browser API can return corrupted non-ASCII names; prefer the local asset index."}
    # Deliberately absent: runPRScript requires a real FL script-runner module state.
    # A callable pointer alone is not a safe or usable API.
    raise HostError("UNSUPPORTED_OPERATION", "No verified background implementation for " + str(op))

def damaged_text(value):
    if isinstance(value,str):return "\ufffd" in value
    if isinstance(value,dict):return any(damaged_text(v) for v in value.values())
    if isinstance(value,(tuple,list)):return any(damaged_text(v) for v in value)
    return False

def dispatch_json(raw):
    request_id=None;op=None;args=None
    try:
        req=json.loads(raw)
        if not isinstance(req,dict) or set(req)-{"protocol","pid","request_id","operation","args"}:raise HostError("INVALID_REQUEST","Invalid request fields")
        if req.get("protocol",PROTOCOL)!=PROTOCOL:raise HostError("PROTOCOL_MISMATCH","Expected protocol 1")
        if req.get("pid",os.getpid())!=os.getpid():raise HostError("PID_MISMATCH","Request targets a different FL instance")
        request_id=req.get("request_id")
        if request_id is not None and (not isinstance(request_id,str) or not 1<=len(request_id)<=128):raise HostError("INVALID_REQUEST","Invalid request ID")
        op=req.get("operation");args=req.get("args",{})
        if not isinstance(op,str) or not isinstance(args,dict):raise HostError("INVALID_REQUEST","operation must be text and args must be an object")
        fingerprint=hashlib.sha256(json.dumps({"operation":op,"args":args},sort_keys=True,allow_nan=False).encode()).hexdigest()
        if request_id in _recent:
            oldfp,response=_recent[request_id]
            if oldfp!=fingerprint:raise HostError("REQUEST_ID_CONFLICT","Request ID was used with different arguments")
            return response
        registry=_REGISTRY
        spec=registry.get(op)
        if spec is None or spec["implementation"]!="implemented":raise HostError("UNSUPPORTED_OPERATION", spec.get("gap","Unsupported operation") if spec else "Unknown operation")
        try:validate(spec["arguments"],args)
        except ContractError as e:raise HostError("INVALID_ARGUMENT",str(e))
        result=execute(op,args)
        envelope={"ok":True,"protocol":PROTOCOL,"pid":os.getpid(),"request_id":request_id,"operation":op,"result":result,"warnings":[{"code":"NATIVE_TEXT_DECODE_LOSS","message":"FL returned replacement characters in native names. Prefer explicit indices and never guess a repaired name."}] if damaged_text(result) else []}
    except HostError as e:
        envelope={"ok":False,"protocol":PROTOCOL,"pid":os.getpid(),"request_id":request_id,"operation":op,"error":{"code":e.code,"message":str(e),"details":e.details}}
    except Exception as e:
        envelope={"ok":False,"protocol":PROTOCOL,"pid":os.getpid(),"request_id":request_id,"operation":op,"error":{"code":"HOST_ERROR","message":str(e),"details":{"type":type(e).__name__,"state_may_have_changed":True}}}
    response=json.dumps(envelope,ensure_ascii=False,allow_nan=False)
    if request_id is not None and request_id not in _recent and "fingerprint" in locals():
        _recent[request_id]=(fingerprint if "fingerprint" in locals() else None,response)
        while len(_recent)>256:_recent.popitem(last=False)
    return response
