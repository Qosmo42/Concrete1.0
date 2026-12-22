"""Owned-file installation; never recursively delete a computed target."""
import json
import os
import shutil
import sys
from pathlib import Path
from .config import atomic_json, resource_root, state_root
from .errors import AgentError
from .manifest import sha256

OWNER="fl-studio-agent"

def target_root(destination=None):
    return Path(destination).resolve() if destination else (state_root()/"app").resolve()

def skill_root():
    return Path(os.environ.get("CODEX_HOME",str(Path.home()/".codex")))/"skills"/"fl-studio-compose"

def contained(root, relative):
    p=(root/relative).resolve()
    if not p.is_relative_to(root.resolve()) or p==root.resolve():raise AgentError("INSTALL_PATH_ESCAPE","Owned file escaped installation root")
    return p

def manifest_at(root,name):
    p=root/name
    if not p.exists():return None
    try:m=json.loads(p.read_text(encoding="utf-8"))
    except (OSError,ValueError) as e:raise AgentError("INSTALL_MANIFEST_INVALID",str(e)) from e
    if m.get("owner")!=OWNER or Path(m.get("root","")).resolve()!=root.resolve():raise AgentError("INSTALL_NOT_OWNED","Directory is not owned by fl-agent")
    return m

def copy_owned(source_files,root,marker):
    root=root.resolve();previous=manifest_at(root,marker)
    if root.exists() and any(root.iterdir()) and previous is None:raise AgentError("INSTALL_CONFLICT","Destination contains unmanaged files",{"path":str(root)})
    previous_files=previous.get("files",{}) if previous else {}
    for relative,source in source_files.items():
        dest=contained(root,relative)
        if dest.exists() and (relative not in previous_files or sha256(dest)!=previous_files[relative]):raise AgentError("INSTALL_CONFLICT","Refusing to replace modified or unmanaged file",{"path":str(dest)})
    root.mkdir(parents=True,exist_ok=True);files=dict(previous_files)
    for relative,source in source_files.items():
        dest=contained(root,relative);dest.parent.mkdir(parents=True,exist_ok=True)
        digest=sha256(source)
        if not dest.exists() or sha256(dest)!=digest:shutil.copy2(source,dest)
        files[relative]=digest
    manifest={"owner":OWNER,"root":str(root),"files":files,"path_added":previous.get("path_added",False) if previous else False}
    atomic_json(root/marker,manifest)
    return manifest

def change_path(directory,add):
    if os.name!="nt":return False
    import winreg
    directory=str(directory.resolve())
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER,"Environment") as key:
        try:old,typ=winreg.QueryValueEx(key,"Path")
        except FileNotFoundError:old,typ="",winreg.REG_EXPAND_SZ
        values=[x for x in old.split(";") if x]
        norm=lambda x:os.path.normcase(os.path.normpath(os.path.expandvars(x)))
        exists=any(norm(x)==norm(directory) for x in values)
        if add and not exists:values.append(directory)
        elif not add:values=[x for x in values if norm(x)!=norm(directory)]
        else:return False
        winreg.SetValueEx(key,"Path",0,typ,";".join(values))
    return True

def install(destination=None,add_path=True,skill_only=False):
    resources=resource_root();source=resources/"skill"/"fl-studio-compose"
    if not (source/"SKILL.md").is_file():raise AgentError("SKILL_RESOURCE_MISSING","Run scripts/build.py --native-only to stage the skill")
    skill_files={str(p.relative_to(source)):p for p in source.rglob("*") if p.is_file()}
    root=target_root(destination);target=skill_root().resolve()
    if root==target or root.is_relative_to(target) or target.is_relative_to(root):raise AgentError("INSTALL_PATH_ESCAPE","Application and skill destinations must not overlap")
    if skill_only:
        copy_owned(skill_files,target,".fl-agent-owned.json")
        return {"skill_path":str(target),"cli_installed":False}
    exe=Path(sys.executable) if getattr(sys,"frozen",False) else Path(__file__).resolve().parents[2]/"dist"/"fl-agent.exe"
    if not exe.is_file():raise AgentError("BUILD_REQUIRED","Build the Windows executable before installing; --skill-only remains available")
    sources={"bin/fl-agent.exe":exe}
    for p in resources.rglob("*"):
        if p.is_file() and not p.relative_to(resources).parts[0]=="skill":sources["resources/"+p.relative_to(resources).as_posix()]=p
    # Conflict-check both destinations before copying either one.
    for dest,marker,src in ((root,"install-manifest.json",sources),(target,".fl-agent-owned.json",skill_files)):
        prior=manifest_at(dest,marker)
        if dest.exists() and any(dest.iterdir()) and prior is None:raise AgentError("INSTALL_CONFLICT","Unmanaged installation destination",{"path":str(dest)})
        for relative in src:
            file=contained(dest,relative)
            if file.exists() and (not prior or relative not in prior["files"] or sha256(file)!=prior["files"][relative]):raise AgentError("INSTALL_CONFLICT","Modified owned file",{"path":str(file)})
    manifest=copy_owned(sources,root,"install-manifest.json");copy_owned(skill_files,target,".fl-agent-owned.json")
    if add_path and change_path(root/"bin",True):manifest["path_added"]=True
    manifest["skill_path"]=str(target);atomic_json(root/"install-manifest.json",manifest)
    return {"executable":str(root/"bin"/"fl-agent.exe"),"skill_path":str(target),"path_added":manifest["path_added"],"shell_refresh_required":True,"overall_acceptance":"incomplete"}

def remove_owned(root,marker):
    root=root.resolve();manifest=manifest_at(root,marker)
    if manifest is None:return {"pending":[],"preserved":[],"removed":[]}
    pending,preserved,removed,remaining=[],[],[],{}
    directories=set()
    for relative,digest in manifest["files"].items():
        path=contained(root,relative)
        if not path.exists():continue
        if not path.is_file() or sha256(path)!=digest:preserved.append(str(path));remaining[relative]=digest;continue
        try:
            path.unlink();removed.append(str(path));directories.update(p for p in path.parents if p!=root and p.is_relative_to(root))
        except OSError:pending.append(str(path));remaining[relative]=digest
    for path in sorted(directories,key=lambda p:len(p.parts),reverse=True):
        try:path.rmdir()
        except OSError:pass
    if remaining:manifest["files"]=remaining;atomic_json(root/marker,manifest)
    else:
        (root/marker).unlink(missing_ok=True)
        try:root.rmdir()
        except OSError:pass
    return {"pending":pending,"preserved":preserved,"removed":removed}

def uninstall(destination=None):
    root=target_root(destination);manifest=manifest_at(root,"install-manifest.json")
    if manifest is None:raise AgentError("INSTALL_NOT_FOUND","No owned CLI installation at destination")
    detach_results=[]
    if os.name=="nt":
        from . import win32,client
        for session in win32.sessions():
            try:
                doctor=client.rpc(session["pid"],"doctor",timeout=2)
                runtime=Path(doctor.get("result",{}).get("runtime_path","")).resolve()
                if runtime.is_relative_to(root):detach_results.append(client.detach(session["pid"],timeout=5))
            except AgentError:pass
    if manifest.get("path_added"):change_path(root/"bin",False)
    target=Path(manifest.get("skill_path",skill_root())).resolve()
    # Only the specifically recorded, separately owned skill can be removed.
    skill_result=remove_owned(target,".fl-agent-owned.json")
    app_result=remove_owned(root,"install-manifest.json")
    return {"application":app_result,"skill":skill_result,"detach":detach_results,"complete":not any((app_result["pending"],app_result["preserved"],skill_result["pending"],skill_result["preserved"])),
            "warning":"Mapped DLLs and a currently running installed EXE may remain locked. No FL process is killed; retry cleanup after FL and that EXE exit."}
