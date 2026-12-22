#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <sddl.h>
#include <bcrypt.h>
#include <string>
#include <mutex>
#include <vector>
#include <fstream>

static HMODULE selfModule;
static HHOOK messageHook;
static DWORD uiThread;
static HANDLE completeEvent;
static std::string request, response;
static std::mutex stateMutex;
static UINT wakeMessage;
static bool pending = false;
static volatile LONG stopped = 0;

using Obj = void;
using Ensure = int (*)();
using Release = void (*)(int);
using Run = int (*)(const char*);
using Import = Obj* (*)(const char*);
using GetAttr = Obj* (*)(Obj*, const char*);
using FromString = Obj* (*)(const char*);
using Call = Obj* (*)(Obj*, ...);
using AsUTF8 = const char* (*)(Obj*);
using DecRef = void (*)(Obj*);
static std::string quote(const char* text) { std::string out="\""; for(const unsigned char* p=(const unsigned char*)text;*p;p++){ if(*p=='"'||*p=='\\')out+='\\'; if(*p<32){const char* h="0123456789abcdef";out+="\\u00";out+=h[*p>>4];out+=h[*p&15];}else out+=(char)*p;}return out+"\"";}
static std::string error(const char* code) { return std::string("{\"ok\":false,\"error\":{\"code\":\"") + code + "\"}}"; }


static std::string fileHash(const wchar_t* path) {
 HANDLE file=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);if(file==INVALID_HANDLE_VALUE)return "";
 BCRYPT_ALG_HANDLE alg=nullptr;BCRYPT_HASH_HANDLE hash=nullptr;DWORD objSize=0,n=0;std::string result;
 if(BCryptOpenAlgorithmProvider(&alg,BCRYPT_SHA256_ALGORITHM,nullptr,0)>=0&&BCryptGetProperty(alg,BCRYPT_OBJECT_LENGTH,(PUCHAR)&objSize,sizeof(objSize),&n,0)>=0) {
  std::vector<unsigned char> obj(objSize),buf(65536);unsigned char digest[32];
  if(BCryptCreateHash(alg,&hash,obj.data(),objSize,nullptr,0,0)>=0) {
   bool reads=true;for(;;){DWORD count=0;if(!ReadFile(file,buf.data(),(DWORD)buf.size(),&count,nullptr)){reads=false;break;}if(!count)break;if(BCryptHashData(hash,buf.data(),count,0)<0){reads=false;break;}}
   if(reads&&BCryptFinishHash(hash,digest,32,0)>=0){const char* digits="0123456789abcdef";for(unsigned char c:digest){result+=digits[c>>4];result+=digits[c&15];}}
   BCryptDestroyHash(hash);
  }BCryptCloseAlgorithmProvider(alg,0);
 }CloseHandle(file);return result;
}
static bool engineMatches(HMODULE engine) {
 wchar_t path[32768];return GetModuleFileNameW(engine,path,32768)&&fileHash(path)=="b2c64da40921cf262c15c5b25c2b0422e4d1851e953c87e0bc38ed2c19f9496d";
}
#include "notes.hpp"
#include "loading.hpp"
#include "song.hpp"

static bool registerPrivate(HMODULE py) {
 static bool installed=false;if(installed)return true;
 HMODULE engine=GetModuleHandleW(L"FLEngine_x64.dll");if(!engine||!engineMatches(engine))return false;
 struct Method {const char* name;void* fn;int flags;const char* doc;};
 struct Entry{const char* name;size_t table;size_t fn;int flags;};
 const Entry entries[]={
  {"getBrowserNames",0x1122448,0x99b510,1},
  {"addChannel",0x1122408,0x99b140,1},
  {"removeChannel",0x1122428,0x99b290,1},
  {"addEffect",0x1122488,0x99b930,1},
 };
 auto modNew=(Obj*(*)(const char*))GetProcAddress(py,"PyModule_New");
 auto funcNew=(Obj*(*)(Method*,Obj*,Obj*))GetProcAddress(py,"PyCFunction_NewEx");
 auto add=(int(*)(Obj*,const char*,Obj*))GetProcAddress(py,"PyModule_AddObject");
 auto dict=(Obj*(*)())GetProcAddress(py,"PyImport_GetModuleDict");
 auto set=(int(*)(Obj*,const char*,Obj*))GetProcAddress(py,"PyDict_SetItemString");
 auto dec=(DecRef)GetProcAddress(py,"Py_DecRef");
 if(!modNew||!funcNew||!add||!dict||!set||!dec)return false;
 for(const auto& e:entries){auto method=(Method*)((char*)engine+e.table);if(strcmp(method->name,e.name)||method->fn!=(void*)((char*)engine+e.fn)||method->flags!=e.flags)return false;}
 Obj* mod=modNew("fl_agent_private_mcp");if(!mod)return false;
 noteEngine=engine;
 for(const auto& e:entries){auto method=(Method*)((char*)engine+e.table);Obj* fn=funcNew(method,nullptr,nullptr);if(!fn||add(mod,e.name,fn)<0){if(fn)dec(fn);dec(mod);return false;}}
 static Method ownMethods[]={ {"read_notes",(void*)nativeReadNotes,1,"Read the actual native pattern note pool, with pagination."}, {"write_notes",(void*)nativeWriteNotes,1,"Replace one channel in a real native note pool with optimistic concurrency."}, {"add_sampler",(void*)nativeAddSampler,4,"Create an empty native sampler without selecting it or opening its editor."}, {"inspect_channel",(void*)nativeInspectChannel,1,"Read the native channel class and loader identity."}, {"sample_info",(void*)nativeSampleInfo,1,"Read the actual sampler file binding."}, {"load_file",(void*)nativeLoadFile,1,"Load a native channel file with editor/selection disabled."}, {"inspect_arrangement",(void*)nativeInspectArrangement,4,"Inspect native arrangement pools."}, {"save_project",(void*)nativeSaveProject,1,"Serialize the actual FL project using the native FLP writer."}, {"project_info",(void*)nativeProjectInfo,4,"Read the current native project filename and dirty state."}, {"read_clips",(void*)nativeReadClips,1,"Read native playlist clips."}, {"edit_clip",(void*)nativeEditClip,1,"Edit an existing native playlist clip with fingerprint checks."} };
 for(auto& method:ownMethods){Obj* fn=funcNew(&method,nullptr,nullptr);if(!fn||add(mod,method.name,fn)<0){if(fn)dec(fn);dec(mod);return false;}}
 bool okay=set(dict(),"fl_agent_private_mcp",mod)==0;dec(mod);installed=okay;return okay;
}

static void execute() {
    std::string input;
    { std::lock_guard<std::mutex> lock(stateMutex); if (!pending) return; input = request; pending = false; }
    HMODULE py = GetModuleHandleW(L"python312.dll");
    std::string output = error("PYTHON_NOT_LOADED");
    if (py) {
        auto ensure = (Ensure)GetProcAddress(py,"PyGILState_Ensure");
        auto release = (Release)GetProcAddress(py,"PyGILState_Release");
        auto run = (Run)GetProcAddress(py,"PyRun_SimpleString");
        auto imp = (Import)GetProcAddress(py,"PyImport_ImportModule");
        auto attr = (GetAttr)GetProcAddress(py,"PyObject_GetAttrString");
        auto from = (FromString)GetProcAddress(py,"PyUnicode_FromString");
        auto call = (Call)GetProcAddress(py,"PyObject_CallFunctionObjArgs");
        auto utf8 = (AsUTF8)GetProcAddress(py,"PyUnicode_AsUTF8");
        auto dec = (DecRef)GetProcAddress(py,"Py_DecRef");
        if (ensure && release && run && imp && attr && from && call && utf8 && dec) {
            int gil = ensure();
            registerPrivate(py);
            wchar_t filename[32768]; GetModuleFileNameW(selfModule,filename,32768);
            std::wstring directory(filename); directory = directory.substr(0,directory.find_last_of(L"\\/"));
            int len = WideCharToMultiByte(CP_UTF8,0,directory.c_str(),-1,nullptr,0,nullptr,nullptr);
            std::string dir(len,'\0'); WideCharToMultiByte(CP_UTF8,0,directory.c_str(),-1,dir.data(),len,nullptr,nullptr); dir.pop_back();
            std::string escaped; for(char c:dir) { if(c=='\\'||c=='\'') escaped+='\\'; escaped+=c; }
            std::wstring runtimeFile=std::wstring(filename);runtimeFile=runtimeFile.substr(0,runtimeFile.find_last_of(L"\\/"))+L"\\fl_agent_runtime.py";
            std::string bootstrap = "import sys, importlib\nimportlib.invalidate_caches()\n_p='"+escaped+"'\nif _p in sys.path: sys.path.remove(_p)\nsys.path.insert(0,_p)\nfor _m in ('fl_agent_contract','fl_agent_note_codec'):\n    if _m in sys.modules: importlib.reload(sys.modules[_m])\nsys._fl_agent_bridge_path=_p+'/fl-agent-control-v1.dll'\nsys._fl_agent_runtime_sha256='"+fileHash(runtimeFile.c_str())+"'\nsys._fl_agent_bridge_sha256='"+fileHash(filename)+"'\nsys._fl_agent_ui_thread="+std::to_string(uiThread)+"\n";
            bootstrap += "sys._fl_agent_note_codec_sha256='"+fileHash((directory+L"\\fl_agent_note_codec.py").c_str())+"'\nsys._fl_agent_contract_sha256='"+fileHash((directory+L"\\fl_agent_contract.py").c_str())+"'\n";
            if (run(bootstrap.c_str()) == 0) {
                Obj* mod = imp("fl_agent_runtime");
                if(mod){auto reload=(Obj*(*)(Obj*))GetProcAddress(py,"PyImport_ReloadModule");if(reload){Obj* newer=reload(mod);dec(mod);mod=newer;}}
                Obj* fn = mod ? attr(mod,"dispatch_json") : nullptr;
                Obj* arg = fn ? from(input.c_str()) : nullptr;
                Obj* result = arg ? call(fn,arg,nullptr) : nullptr;
                const char* text = result ? utf8(result) : nullptr;
                output = text ? text : error("HOST_DISPATCH_FAILED");
                if(!text) { auto fetch=(Obj*(*)())GetProcAddress(py,"PyErr_GetRaisedException"); auto str=(Obj*(*)(Obj*))GetProcAddress(py,"PyObject_Str"); Obj* ex=fetch?fetch():nullptr; Obj* desc=ex&&str?str(ex):nullptr; const char* t=desc?utf8(desc):nullptr; if(t)output="{\"ok\":false,\"error\":{\"code\":\"HOST_DISPATCH_FAILED\",\"message\":"+quote(t)+"}}"; if(desc)dec(desc);if(ex)dec(ex); }
                if(result)dec(result); if(arg)dec(arg); if(fn)dec(fn); if(mod)dec(mod);
            } else output = error("HOST_BOOTSTRAP_FAILED");
            release(gil);
        } else output = error("PYTHON_ABI_MISMATCH");
    }
    { std::lock_guard<std::mutex> lock(stateMutex); response = output; }
    SetEvent(completeEvent);
}

static LRESULT CALLBACK hookProc(int code, WPARAM wp, LPARAM lp) {
    if (code >= 0 && wp == PM_REMOVE) {
        MSG* msg = reinterpret_cast<MSG*>(lp);
        if(msg->message == wakeMessage) { bool waiting; {std::lock_guard<std::mutex>lock(stateMutex); waiting=pending;} if(waiting){msg->message=WM_NULL;execute();} }
    }
    return CallNextHookEx(messageHook,code,wp,lp);
}
static BOOL CALLBACK findWindow(HWND window, LPARAM ptr) {
    DWORD pid; DWORD tid=GetWindowThreadProcessId(window,&pid);
    if(pid==GetCurrentProcessId() && GetWindow(window,GW_OWNER)==nullptr) {
        wchar_t name[128]; GetClassNameW(window,name,128);
        if(std::wstring(name).find(L"TFruityLoopsMainForm")!=std::wstring::npos) { *(DWORD*)ptr=tid; return FALSE; }
    } return TRUE;
}
static bool transfer(HANDLE pipe, void* data, DWORD length, bool writing) {
    DWORD position=0; ULONGLONG deadline=GetTickCount64()+30000;
    while(position<length) {
        OVERLAPPED ov{};ov.hEvent=CreateEventW(nullptr,TRUE,FALSE,nullptr);if(!ov.hEvent)return false;
        DWORD n=0;BOOL ok=writing ? WriteFile(pipe,(char*)data+position,length-position,&n,&ov) : ReadFile(pipe,(char*)data+position,length-position,&n,&ov);
        if(!ok&&GetLastError()==ERROR_IO_PENDING) {
            ULONGLONG now=GetTickCount64();DWORD timeout=now<deadline?(DWORD)(deadline-now):0;
            if(WaitForSingleObject(ov.hEvent,timeout)==WAIT_OBJECT_0)ok=GetOverlappedResult(pipe,&ov,&n,FALSE);
            else {CancelIoEx(pipe,&ov);GetOverlappedResult(pipe,&ov,&n,TRUE);ok=FALSE;}
        }
        CloseHandle(ov.hEvent);if(!ok||!n)return false;position+=n;
    } return true;
}
static DWORD WINAPI serve(void*) {
    wakeMessage=RegisterWindowMessageW(L"fl-agent.runtime.v1.main-thread-dispatch");
    EnumWindows(findWindow,(LPARAM)&uiThread);
    if(!uiThread)return 1;
    completeEvent=CreateEventW(nullptr,TRUE,FALSE,nullptr);
    messageHook=SetWindowsHookExW(WH_GETMESSAGE,hookProc,selfModule,uiThread);
    if(!messageHook)return 2;
    HANDLE token; std::wstring sddl;
    if(OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&token)) {
        DWORD bytes=0;GetTokenInformation(token,TokenUser,nullptr,0,&bytes);std::vector<char>buf(bytes);
        if(GetTokenInformation(token,TokenUser,buf.data(),bytes,&bytes)) {
            LPWSTR sid=nullptr;ConvertSidToStringSidW(((TOKEN_USER*)buf.data())->User.Sid,&sid);
            if(sid){sddl=L"D:P(A;;GA;;;"+std::wstring(sid)+L")";LocalFree(sid);}
        }CloseHandle(token);
    }
    PSECURITY_DESCRIPTOR sd=nullptr;
    if(sddl.empty()||!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(),SDDL_REVISION_1,&sd,nullptr))return 3;
    SECURITY_ATTRIBUTES sa{sizeof(sa),sd,FALSE};
    std::wstring name=L"\\\\.\\pipe\\fl-agent-control-v1-"+std::to_wstring(GetCurrentProcessId());
    HANDLE pipe=CreateNamedPipeW(name.c_str(),PIPE_ACCESS_DUPLEX|FILE_FLAG_FIRST_PIPE_INSTANCE|FILE_FLAG_OVERLAPPED,PIPE_TYPE_BYTE|PIPE_READMODE_BYTE|PIPE_WAIT|PIPE_REJECT_REMOTE_CLIENTS,1,1048576,1048576,0,&sa);
    LocalFree(sd);if(pipe==INVALID_HANDLE_VALUE)return 4;
    while(!InterlockedCompareExchange(&stopped,0,0)) {
        OVERLAPPED connection{};connection.hEvent=CreateEventW(nullptr,TRUE,FALSE,nullptr);
        BOOL connected=ConnectNamedPipe(pipe,&connection);DWORD connectionError=connected?0:GetLastError();
        if(connectionError==ERROR_IO_PENDING){WaitForSingleObject(connection.hEvent,INFINITE);DWORD ignored=0;connected=GetOverlappedResult(pipe,&connection,&ignored,FALSE);}
        else if(connectionError==ERROR_PIPE_CONNECTED)connected=TRUE;
        CloseHandle(connection.hEvent);if(!connected)break;
        ULONG clientPid=0;GetNamedPipeClientProcessId(pipe,&clientPid);
        DWORD size=0;std::string out=error("INVALID_FRAME");
        if(transfer(pipe,&size,4,false)&&size>0&&size<=1048576) {
            std::string in(size,'\0');
            if(transfer(pipe,in.data(),size,false)) {
                if(in=="{\"operation\":\"bridge.detach\"}"){out="{\"ok\":true,\"detached\":true,\"module_resident_until_fl_exit\":true}";InterlockedExchange(&stopped,1);}
                else {
                {std::lock_guard<std::mutex>lock(stateMutex);request=in;response.clear();pending=true;}
                ResetEvent(completeEvent);
                if(!PostThreadMessageW(uiThread,wakeMessage,0,0))out=error("HOST_SCHEDULING_FAILED");
                else if(WaitForSingleObject(completeEvent,120000)==WAIT_OBJECT_0) {std::lock_guard<std::mutex>lock(stateMutex);out=response;}
                else {out=error("HOST_TIMEOUT_INDETERMINATE");break;}
                }
            }
        }
        DWORD bytes=(DWORD)out.size();if(transfer(pipe,&bytes,4,true)&&transfer(pipe,out.data(),bytes,true)){unsigned char ack=0;transfer(pipe,&ack,1,false);}
        DisconnectNamedPipe(pipe);
    }
    DisconnectNamedPipe(pipe);CloseHandle(pipe);UnhookWindowsHookEx(messageHook);CloseHandle(completeEvent);
    return 0;
}
extern "C" BOOL WINAPI DllMain(HINSTANCE module,DWORD reason,LPVOID) {
    if(reason==DLL_PROCESS_ATTACH) {selfModule=module;DisableThreadLibraryCalls(module);HANDLE t=CreateThread(nullptr,0,serve,nullptr,0,nullptr);if(t)CloseHandle(t);}
    return TRUE;
}
