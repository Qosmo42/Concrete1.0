import contextlib,json,struct
from pathlib import Path
import pytest
from fl_agent import client,jobs,win32
from fl_agent.errors import AgentError
from fl_agent.config import atomic_json
from fl_agent.install import contained,copy_owned,remove_owned

class FakePipe:
    def __init__(self,*unused,**kw):self.n=0;self.writes=[]
    def __enter__(self):return self
    def __exit__(self,*unused):pass
    def io(self,data=None,size=0):
        if data is not None:self.writes.append(data);return
        self.n+=1
        if self.n==1:return struct.pack("<I",len(self.response))
        return self.response

@pytest.fixture
def pipe(monkeypatch):
    FakePipe.response=json.dumps({"ok":True,"pid":123,"protocol":1,"request_id":"test","result":{}}).encode()
    monkeypatch.setattr(win32,"Pipe",FakePipe);monkeypatch.setattr(win32,"instance_lock",lambda *a:contextlib.nullcontext())
    return FakePipe

def test_rpc_checks_echo(pipe):
    assert client.rpc(123,"transport.status",request_id="test")["ok"]
    pipe.response=json.dumps({"ok":True,"pid":124,"protocol":1,"request_id":"test"}).encode()
    with pytest.raises(AgentError) as e:client.rpc(123,"transport.status",request_id="test")
    assert e.value.code=="INVALID_RESPONSE"

def test_rpc_bad_json(pipe):
    pipe.response=b"bad json"
    with pytest.raises(AgentError) as e:client.rpc(123,"transport.status",request_id="test")
    assert e.value.code=="INVALID_RESPONSE"

def test_unsupported_does_not_connect(monkeypatch):
    monkeypatch.setattr(win32,"Pipe",lambda *a:pytest.fail("must not connect"))
    with pytest.raises(AgentError) as e:client.rpc(123,"render.master")
    assert e.value.code=="UNSUPPORTED_OPERATION"

def test_batch_stops_at_first_failure(isolated,monkeypatch):
    monkeypatch.setattr(win32,"instance_lock",lambda *a:contextlib.nullcontext())
    calls=[]
    def rpc(pid,op,*a,**kw):
        calls.append(op)
        return {"ok":op!="channel.list","error":{"code":"TEST"}} if op=="channel.list" else {"ok":True,"result":{}}
    monkeypatch.setattr(client,"rpc",rpc)
    r=jobs.create(123,{"steps":[{"operation":"transport.status"},{"operation":"channel.list"},{"operation":"mixer.list"}]})
    assert r["state"]=="failed" and r["remaining_steps"]==1 and len(r["results"])==2
    assert "mixer.list" not in calls

def test_batch_invalid_preflight_never_connects(isolated,monkeypatch):
    monkeypatch.setattr(client,"rpc",lambda *a,**kw:pytest.fail("must not connect"))
    with pytest.raises(AgentError):jobs.create(123,{"steps":[{"operation":"channel.set","args":{"index":0,"values":{"volume":2}}}]})

def test_batch_unknown_capability_never_connects(isolated,monkeypatch):
    monkeypatch.setattr(client,"rpc",lambda *a,**kw:pytest.fail("must not connect"))
    with pytest.raises(AgentError):jobs.create(123,{"steps":[{"operation":"project.save"}]})

def test_batch_timeout_indeterminate(isolated,monkeypatch):
    monkeypatch.setattr(win32,"instance_lock",lambda *a:contextlib.nullcontext())
    def rpc(pid,op,*a,**kw):
        if op=="doctor":return {"ok":True,"result":{}}
        raise AgentError("IPC_TIMEOUT","unknown",{"state_may_have_changed":True})
    monkeypatch.setattr(client,"rpc",rpc)
    r=jobs.create(123,{"steps":[{"operation":"transport.status"}]})
    assert r["state"]=="indeterminate" and not r["results"]
    with pytest.raises(AgentError):jobs.run(r["job_id"])

@pytest.mark.parametrize("job_id",["../other",r"..\other",r"C:\Windows","not-a-uuid"])
def test_job_path_guard(isolated,job_id):
    with pytest.raises(AgentError):jobs.directory(job_id)

def test_cancel_before_execution(isolated,monkeypatch):
    import uuid
    job_id=str(uuid.uuid4());root=jobs.directory(job_id)
    atomic_json(root/"job.json",{"job_id":job_id,"pid":123,"state":"queued","steps":[{"operation":"transport.status"}],"results":[],"timeout":30,"worker_pid":None})
    jobs.cancel(job_id);monkeypatch.setattr(win32,"instance_lock",lambda *a:contextlib.nullcontext());monkeypatch.setattr(client,"rpc",lambda *a,**k:pytest.fail("must not execute"))
    assert jobs.run(job_id)["state"]=="cancelled"

def test_owned_install_and_removal(isolated):
    source=isolated/"source.txt";source.write_text("hello",encoding="utf-8");root=isolated/"install"
    copy_owned({"nested/test.txt":source},root,"manifest.json");assert (root/"nested/test.txt").read_text()=="hello"
    r=remove_owned(root,"manifest.json");assert not r["pending"] and not root.exists()

def test_unmanaged_install_not_overwritten(isolated):
    root=isolated/"install";root.mkdir();(root/"user.txt").write_text("keep");source=isolated/"source";source.write_text("new")
    with pytest.raises(AgentError):copy_owned({"user.txt":source},root,"manifest.json")
    assert (root/"user.txt").read_text()=="keep"

def test_modified_owned_file_preserved(isolated):
    source=isolated/"source";source.write_text("original");root=isolated/"install";copy_owned({"file":source},root,"manifest.json");(root/"file").write_text("user change")
    r=remove_owned(root,"manifest.json");assert r["preserved"] and (root/"file").read_text()=="user change"

@pytest.mark.parametrize("relative",["../other.txt",r"..\other.txt"])
def test_install_path_escape(isolated,relative):
    with pytest.raises(AgentError):contained(isolated/"install",relative)


def test_deferred_readback_waits_for_actual_state(monkeypatch):
    readings=iter([{"ok":True,"result":{"index":0,"pan":0.0}},{"ok":True,"result":{"index":0,"pan":0.1}}])
    monkeypatch.setattr(client,"rpc",lambda *a,**k:next(readings))
    response={"ok":True,"pid":123,"protocol":1,"request_id":"id","operation":"mixer.set","result":{"track":{"pan":0},"verification":"pending"}}
    r=client.verify_response(123,"mixer.set",{"index":0,"values":{"pan":.1}},response,1)
    assert r["ok"] and r["result"]["track"]["pan"]==.1 and r["result"]["verification"]=="separate-live-readback"

def test_readback_failure_never_claims_success(monkeypatch):
    monkeypatch.setattr(client,"rpc",lambda *a,**k:{"ok":False,"error":{"code":"TEST"}})
    r=client.verify_response(123,"channel.set",{"index":0,"values":{"volume":.5}},{"ok":True,"request_id":"id","result":{}},1)
    assert not r["ok"] and r["error"]["code"]=="READBACK_FAILED" and r["error"]["details"]["state_may_have_changed"]


def test_existing_worker_claim_prevents_double_execution(isolated,monkeypatch):
    import uuid
    job_id=str(uuid.uuid4());root=jobs.directory(job_id)
    atomic_json(root/"job.json",{"job_id":job_id,"pid":123,"state":"queued","steps":[{"operation":"transport.status"}],"results":[],"timeout":30,"worker_pid":None})
    (root/"worker.claim").write_text("123")
    monkeypatch.setattr(client,"rpc",lambda *a,**kw:pytest.fail("must not execute"))
    with pytest.raises(AgentError) as e:jobs.run(job_id)
    assert e.value.code=="JOB_ALREADY_CLAIMED"


def test_frozen_worker_has_independent_unpack_environment(isolated,monkeypatch):
    import sys
    from types import SimpleNamespace
    seen={}
    monkeypatch.setattr(sys,"frozen",True,raising=False)
    monkeypatch.setattr(client,"rpc",lambda *a,**kw:{"ok":True,"result":{}})
    def spawn(args,**kwargs):seen.update(kwargs);return SimpleNamespace(pid=123)
    monkeypatch.setattr(jobs.subprocess,"Popen",spawn)
    result=jobs.create(123,{"steps":[{"operation":"transport.status"}]},asynchronous=True)
    assert result["state"]=="queued" and seen["env"]["PYINSTALLER_RESET_ENVIRONMENT"]=="1"

def test_attach_injector_timeout_is_indeterminate(isolated,monkeypatch):
    import subprocess
    monkeypatch.setattr(win32,'process_path',lambda pid:str(isolated/'FL64.exe'))
    monkeypatch.setattr(win32,'instance_lock',lambda *a:contextlib.nullcontext())
    monkeypatch.setattr(client,'require_installation',lambda path:{})
    resource=isolated/'resource';resource.mkdir();(resource/'fl-agent-injector.exe').touch();(resource/'fl-agent-control-v1.dll').touch()
    monkeypatch.setattr(client,'persistent_runtime',lambda:resource)
    def rpc(*a,**kw):raise AgentError('BRIDGE_NOT_CONNECTED','not attached')
    monkeypatch.setattr(client,'rpc',rpc)
    seen={}
    def run(cmd,**kw):seen.update(kw);raise subprocess.TimeoutExpired(cmd,1)
    monkeypatch.setattr(client.subprocess,'run',run)
    with pytest.raises(AgentError) as e:client.attach(123,1)
    assert e.value.code=='BRIDGE_INJECTION_TIMEOUT' and e.value.details['state_may_have_changed']
    assert seen['encoding']=='utf-8' and seen['errors']=='replace'
