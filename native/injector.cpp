#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <tlhelp32.h>
#include <string>
#include <iostream>
static HMODULE remoteModule(DWORD pid, const std::wstring& name) {
 HANDLE snap=CreateToolhelp32Snapshot(TH32CS_SNAPMODULE|TH32CS_SNAPMODULE32,pid);if(snap==INVALID_HANDLE_VALUE)return nullptr;
 MODULEENTRY32W e{};e.dwSize=sizeof(e);HMODULE result=nullptr;
 if(Module32FirstW(snap,&e))do {if(_wcsicmp(e.szModule,name.c_str())==0){result=e.hModule;break;}}while(Module32NextW(snap,&e));
 CloseHandle(snap);return result;
}
static bool remoteFile(DWORD pid,const wchar_t* path) {
 HANDLE snap=CreateToolhelp32Snapshot(TH32CS_SNAPMODULE|TH32CS_SNAPMODULE32,pid);if(snap==INVALID_HANDLE_VALUE)return false;
 MODULEENTRY32W e{};e.dwSize=sizeof(e);bool found=false;
 if(Module32FirstW(snap,&e))do{if(_wcsicmp(e.szExePath,path)==0){found=true;break;}}while(Module32NextW(snap,&e));CloseHandle(snap);return found;
}
int wmain(int argc,wchar_t**argv) {
 if(argc!=3){std::cerr<<"usage: fl-agent-injector PID DLL\n";return 2;}
 DWORD pid=wcstoul(argv[1],nullptr,10);wchar_t full[32768];if(!GetFullPathNameW(argv[2],32768,full,nullptr))return 2;
 HANDLE process=OpenProcess(PROCESS_CREATE_THREAD|PROCESS_QUERY_INFORMATION|PROCESS_VM_OPERATION|PROCESS_VM_WRITE|PROCESS_VM_READ,FALSE,pid);
 if(!process){std::cerr<<"OpenProcess: "<<GetLastError();return 3;}
 wchar_t exe[32768];DWORD exeSize=32768;
 if(!QueryFullProcessImageNameW(process,0,exe,&exeSize)||_wcsicmp(std::wstring(exe).substr(std::wstring(exe).find_last_of(L"\\")+1).c_str(),L"FL64.exe")){CloseHandle(process);return 4;}
 if(remoteFile(pid,full)){CloseHandle(process);return 0;}
 auto load=GetProcAddress(GetModuleHandleW(L"kernel32.dll"),"LoadLibraryW");HMODULE owner=nullptr;
 GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS|GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,(LPCWSTR)load,&owner);
 wchar_t ownPath[32768];GetModuleFileNameW(owner,ownPath,32768);std::wstring ownerName(ownPath);ownerName=ownerName.substr(ownerName.find_last_of(L"\\")+1);
 HMODULE remote=remoteModule(pid,ownerName);if(!remote){CloseHandle(process);return 5;}
 auto entry=(LPTHREAD_START_ROUTINE)((char*)remote+((char*)load-(char*)owner));
 SIZE_T bytes=(wcslen(full)+1)*sizeof(wchar_t);void* mem=VirtualAllocEx(process,nullptr,bytes,MEM_COMMIT|MEM_RESERVE,PAGE_READWRITE);
 if(!mem){CloseHandle(process);return 6;}
 SIZE_T written=0;if(!WriteProcessMemory(process,mem,full,bytes,&written)||written!=bytes){VirtualFreeEx(process,mem,0,MEM_RELEASE);CloseHandle(process);return 7;}
 HANDLE thread=CreateRemoteThread(process,nullptr,0,entry,mem,0,nullptr);
 if(!thread){VirtualFreeEx(process,mem,0,MEM_RELEASE);CloseHandle(process);return 8;}
 DWORD wait=WaitForSingleObject(thread,10000);DWORD result=0;if(wait==WAIT_OBJECT_0)GetExitCodeThread(thread,&result);
 CloseHandle(thread);if(wait==WAIT_OBJECT_0)VirtualFreeEx(process,mem,0,MEM_RELEASE);CloseHandle(process);
 if(wait!=WAIT_OBJECT_0){std::cerr<<"Injection timeout; state is indeterminate";return 9;}return result?0:10;
}
