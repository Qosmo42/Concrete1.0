"""Test safe startup; never modify or terminate the protected user session."""
import argparse,ctypes as C,json,time
from ctypes import wintypes as W
from pathlib import Path
from fl_agent import client,sessions,win32
from fl_agent.config import atomic_json
from fl_agent.errors import AgentError

def main():
 p=argparse.ArgumentParser();p.add_argument('--protected-pid',type=int,required=True);p.add_argument('--timeout',type=float,default=90);a=p.parse_args()
 root=Path(__file__).resolve().parents[1];u=C.WinDLL('user32');u.GetForegroundWindow.restype=W.HWND
 before=client.rpc(a.protected_pid,'project.info');assert before.get('ok'),before
 protected_scene=client.rpc(a.protected_pid,'project.scene');assert protected_scene.get('ok'),protected_scene
 inventory=win32.sessions();initial={x['pid'] for x in inventory};report={'protected_pid':a.protected_pid,'protected_before':before['result'],'checks':[],'full_plan_complete':False}
 pid=None;identity=None;focus=u.GetForegroundWindow()
 try:
  try:sessions.start(timeout=1)
  except AgentError as e:
   assert e.code=='EXISTING_FL_SESSION' and not e.details['launched'];report['checks'].append('existing_session_refused_before_spawn')
  else:raise AssertionError('Normal start should not launch')
  try:
   launched=sessions.start(independent=True,timeout=a.timeout);report['startup']=launched
   pid=launched['pid'];identity=launched['process_created_filetime']
  except AgentError as e:
   report['startup_error']=e.as_dict();pid=e.details.get('pid');identity=e.details.get('process_created_filetime');raise
  assert pid not in initial and pid!=a.protected_pid
  report['checks'].append('new_pid_native_project_and_matching_bridge_verified')
  channels=client.rpc(pid,'channel.list');assert channels.get('ok'),channels
  report['checks'].append('independent_channel_readback')
  idx=client.rpc(pid,'channel.add')['result']['channel']['index']
  try:
   pool=client.rpc(pid,'notes.read',{'pattern':1,'channel':idx});assert pool.get('ok'),pool
   wrote=client.rpc(pid,'notes.write',{'pattern':1,'channel':idx,'expected_fingerprint':pool['result']['fingerprint'],'notes':[{'position_ticks':0,'length_ticks':96,'key':60}]});assert wrote.get('ok'),wrote
   observed=client.rpc(pid,'notes.read',{'pattern':1,'channel':idx});assert observed['result']['notes'][0]['key']==60
   cleared=client.rpc(pid,'notes.write',{'pattern':1,'channel':idx,'expected_fingerprint':observed['result']['fingerprint'],'notes':[]});assert cleared.get('ok'),cleared
   report['checks'].append('owned_session_native_note_edit_and_restoration')
  finally:
   removed=client.rpc(pid,'channel.remove',{'index':idx});assert removed.get('ok'),removed
 finally:
  report['foreground_unchanged']=u.GetForegroundWindow()==focus
  after=client.rpc(a.protected_pid,'project.info');scene=client.rpc(a.protected_pid,'project.scene')
  report['protected_after']=after.get('result');report['protected_project_preserved']=after.get('result')==before['result']
  report['protected_scene_preserved']=scene.get('result')==protected_scene['result']
  atomic_json(root/'artifacts/session-start-verification.json',report)
  # Terminate only the process this script started, using recorded birth identity;
  # production session.start itself never terminates on failure.
  if pid and identity and pid not in initial and pid!=a.protected_pid and win32.alive(pid):
   if win32.process_created_filetime(pid)==identity:
    try:client.detach(pid,timeout=5)
    except AgentError:pass
    k=win32.kernel();k.TerminateProcess.argtypes=[W.HANDLE,W.UINT];k.TerminateProcess.restype=W.BOOL
    h=k.OpenProcess(0x101001,False,pid)
    if h:
     try:
      k.GetProcessTimes.argtypes=[W.HANDLE,C.POINTER(W.FILETIME),C.POINTER(W.FILETIME),C.POINTER(W.FILETIME),C.POINTER(W.FILETIME)];k.GetProcessTimes.restype=W.BOOL
      stamps=[W.FILETIME() for _ in range(4)]
      assert k.GetProcessTimes(h,*(C.byref(x) for x in stamps))
      actual=(stamps[0].dwHighDateTime<<32)|stamps[0].dwLowDateTime
      assert actual==identity,'Process identity changed; refusing cleanup'
      assert k.TerminateProcess(h,0);assert k.WaitForSingleObject(h,10000)==0;report['owned_test_process_cleaned']=True
     finally:k.CloseHandle(h)
  atomic_json(root/'artifacts/session-start-verification.json',report)
  print(json.dumps(report,ensure_ascii=False),flush=True)
 assert report['protected_project_preserved'] and report['protected_scene_preserved']
if __name__=='__main__':main()
