import contextlib,json
from pathlib import Path
from types import SimpleNamespace
import pytest
from fl_agent import sessions
from fl_agent.errors import AgentError

@pytest.fixture
def setup(isolated,monkeypatch):
    executable=isolated/'FL64.exe';executable.write_bytes(b'fixture')
    existing=[{'pid':100,'executable':str(executable)}]
    proc=SimpleNamespace(pid=200,poll=lambda:None)
    calls=[];clock=[0.]
    monkeypatch.setattr(sessions,'load_config',lambda:{'fl_path':str(executable)})
    monkeypatch.setattr(sessions,'require_installation',lambda path:{'supported':True})
    monkeypatch.setattr(sessions.win32,'sessions',lambda:existing)
    monkeypatch.setattr(sessions.win32,'instance_lock',lambda *a:contextlib.nullcontext())
    monkeypatch.setattr(sessions.win32,'process_path',lambda pid:str(executable))
    monkeypatch.setattr(sessions.win32,'process_created_filetime',lambda pid:123456789)
    monkeypatch.setattr(sessions.time,'monotonic',lambda:clock[0])
    monkeypatch.setattr(sessions.time,'sleep',lambda sec:clock.__setitem__(0,clock[0]+sec))
    def launch(exe,project=None):calls.append((exe,project));return proc
    monkeypatch.setattr(sessions,'launch',launch)
    monkeypatch.setattr(sessions.client,'attach',lambda pid,timeout:{'ok':True,'pid':pid,'result':{}})
    monkeypatch.setattr(sessions.client,'rpc',lambda pid,op,timeout:{'ok':True,'result':{'path':str(isolated/'untitled.flp'),'dirty':0}})
    return SimpleNamespace(root=isolated,exe=executable,existing=existing,proc=proc,calls=calls,clock=clock)

def records(setup):return list((setup.root/'state/sessions').glob('*.json'))

def test_existing_session_rejected_without_spawn(setup):
    with pytest.raises(AgentError) as e:sessions.start()
    assert e.value.code=='EXISTING_FL_SESSION' and not setup.calls
    assert e.value.details['launched'] is False

def test_independent_project_argument_never_launched(setup):
    project=setup.root/'fixture.flp';project.write_bytes(b'FLhd')
    with pytest.raises(AgentError) as e:sessions.start(project=project,independent=True)
    assert e.value.code=='INDEPENDENT_PROJECT_OPEN_UNSUPPORTED' and not setup.calls

def test_independent_ready_uses_new_pid_and_no_project(setup):
    result=sessions.start(independent=True)
    assert result['pid']==200 and result['attachment_verified'] and result['state']=='ready'
    assert result['previous_pids']==[100] and not result['project_open_verified']
    assert setup.calls==[(setup.exe,None)]
    persisted=json.loads(Path(result['session_record']).read_text(encoding='utf-8'))
    assert persisted['pid']==200 and persisted['automatic_termination'] is False

def test_normal_empty_start_without_existing_sessions(setup):
    setup.existing.clear()
    assert sessions.start()['attachment_verified']

def test_normal_project_requires_exact_native_filename(setup,monkeypatch):
    setup.existing.clear();project=setup.root/'fixture.flp';project.write_bytes(b'FLhd')
    monkeypatch.setattr(sessions.client,'rpc',lambda *a,**kw:{'ok':True,'result':{'path':str(project),'dirty':0}})
    result=sessions.start(project=project)
    assert result['project_open_verified'] and result['project']['path']==str(project)

def test_project_mismatch_never_claims_opened(setup):
    setup.existing.clear();project=setup.root/'fixture.flp';project.write_bytes(b'FLhd')
    with pytest.raises(AgentError) as e:sessions.start(project=project)
    assert e.value.code=='SESSION_PROJECT_MISMATCH'
    assert not e.value.details['project_open_verified'] and not e.value.details['attachment_verified']
    assert json.loads(records(setup)[0].read_text(encoding='utf-8'))['state']=='not_ready'

def test_launcher_exit_does_not_fall_back_to_existing_pid(setup,monkeypatch):
    setup.proc.poll=lambda:0
    monkeypatch.setattr(sessions.client,'attach',lambda *a,**kw:pytest.fail('must not attach existing session'))
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_LAUNCH_EXITED' and e.value.details['exit_code']==0

def test_pid_reuse_rejected(setup):
    setup.proc.pid=100
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_PID_REUSED'

def test_executable_mismatch_rejected(setup,monkeypatch):
    monkeypatch.setattr(sessions.win32,'process_path',lambda pid:str(setup.root/'other.exe'))
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_EXECUTABLE_MISMATCH'

def test_python_initialization_waits_and_then_verifies(setup,monkeypatch):
    replies=iter([{'ok':False,'error':{'code':'PYTHON_NOT_LOADED'}},{'ok':True,'result':{}}]);calls=[]
    def attach(pid,timeout):calls.append(pid);return next(replies)
    monkeypatch.setattr(sessions.client,'attach',attach)
    assert sessions.start(independent=True)['attachment_verified'] and calls==[200,200]

def test_not_ready_retains_pid_and_does_not_terminate(setup,monkeypatch):
    monkeypatch.setattr(sessions.client,'attach',lambda *a,**kw:{'ok':False,'error':{'code':'PYTHON_NOT_LOADED'}})
    with pytest.raises(AgentError) as e:sessions.start(independent=True,timeout=1)
    assert e.value.code=='SESSION_NOT_READY' and e.value.details['pid']==200
    assert not e.value.details['automatic_termination'] and not e.value.details['attachment_verified']

def test_indeterminate_attach_not_retried(setup,monkeypatch):
    calls=[]
    def attach(*a,**kw):calls.append(a[0]);raise AgentError('IPC_TIMEOUT','unknown',{'state_may_have_changed':True})
    monkeypatch.setattr(sessions.client,'attach',attach)
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_ATTACH_FAILED' and len(calls)==1
    assert e.value.details['cause']['details']['state_may_have_changed']

def test_runtime_mismatch_not_retried(setup,monkeypatch):
    calls=[]
    def attach(*a,**kw):calls.append(a[0]);raise AgentError('BRIDGE_RUNTIME_MISMATCH','different runtime')
    monkeypatch.setattr(sessions.client,'attach',attach)
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_ATTACH_FAILED' and len(calls)==1

def test_bridge_error_not_ignored(setup,monkeypatch):
    monkeypatch.setattr(sessions.client,'attach',lambda *a,**kw:{'ok':False,'error':{'code':'VERSION_MISMATCH'}})
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_ATTACH_FAILED' and e.value.details['bridge']['error']['code']=='VERSION_MISMATCH'

def test_project_read_failure_preserves_uncertainty(setup,monkeypatch):
    monkeypatch.setattr(sessions.client,'rpc',lambda *a,**kw:{'ok':False,'error':{'code':'NATIVE_ERROR'}})
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_PROJECT_READ_FAILED'

@pytest.mark.parametrize('timeout',[0,-1,121,float('nan')])
def test_invalid_timeout_prevents_spawn(setup,timeout):
    with pytest.raises(AgentError) as e:sessions.start(independent=True,timeout=timeout)
    assert e.value.code=='INVALID_ARGUMENT' and not setup.calls

def test_missing_project_prevents_spawn(setup):
    with pytest.raises(AgentError) as e:sessions.start(project=setup.root/'missing.flp')
    assert e.value.code=='PROJECT_MISSING' and not setup.calls

def test_wrong_project_extension_prevents_spawn(setup):
    project=setup.root/'music.wav';project.write_bytes(b'RIFF')
    with pytest.raises(AgentError) as e:sessions.start(project=project)
    assert e.value.code=='PROJECT_MISSING' and not setup.calls

def test_launch_uses_only_supported_startupinfo_fields(monkeypatch):
    seen={}
    def popen(cmd,**kw):seen.update(cmd=cmd,**kw);return SimpleNamespace(pid=200)
    monkeypatch.setattr(sessions.subprocess,'Popen',popen)
    sessions.launch('FL64.exe')
    assert seen['cmd']==['FL64.exe'] and seen['startupinfo'].wShowWindow==7
    assert seen['startupinfo'].dwFlags&sessions.subprocess.STARTF_USESHOWWINDOW
    assert not hasattr(seen['startupinfo'],'lpDesktop')
    assert seen['stdin']==sessions.subprocess.DEVNULL


def test_creation_identity_change_prevents_attach_retry(setup,monkeypatch):
    identities=iter([123,456])
    monkeypatch.setattr(sessions.win32,'process_created_filetime',lambda pid:next(identities))
    monkeypatch.setattr(sessions.client,'attach',lambda *a,**kw:{'ok':False,'error':{'code':'PYTHON_NOT_LOADED'}})
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_PID_REUSED'

def test_launch_os_error_is_structured(setup,monkeypatch):
    def launch(*a):raise OSError('launch failed')
    monkeypatch.setattr(sessions,'launch',launch)
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_LAUNCH_FAILED' and not e.value.details['launched']

def test_malformed_native_readback_not_success(setup,monkeypatch):
    monkeypatch.setattr(sessions.client,'rpc',lambda *a,**kw:{'ok':True,'result':{}})
    with pytest.raises(AgentError) as e:sessions.start(independent=True)
    assert e.value.code=='SESSION_PROJECT_READ_FAILED'
