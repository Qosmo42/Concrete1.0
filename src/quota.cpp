// Local readers and scheduling for GlanceBar. Account queries use the desktop client.
#define NOMINMAX
#include "quota.h"
#include "../build/version.h"
#include "i18n.h"
#include <windows.h>
#include <appmodel.h>
#include <atomic>
#include <winhttp.h>
#include <shellapi.h>
#include <shlobj.h>
#include <algorithm>
#include <array>
#include <cstdio>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <future>
#include <vector>
#include "../vendor/json.hpp"

namespace quota {
namespace {
using Json=nlohmann::json;
namespace fs=std::filesystem;
const wchar_t* prefs=L"Software\\AIQuotaBar";
int loadMask(){
    DWORD value=3,cb=sizeof(value);
    if(RegGetValueW(HKEY_CURRENT_USER,prefs,L"Platforms",RRF_RT_REG_DWORD,nullptr,&value,&cb)!=ERROR_SUCCESS || value>7)return 3;
    return (int)value;
}
int mask=loadMask();
bool paused=false;
bool showCacheDot=[]{
    DWORD value=1,cb=sizeof(value);
    return RegGetValueW(HKEY_CURRENT_USER,prefs,L"CacheDot",RRF_RT_REG_DWORD,nullptr,&value,&cb)!=ERROR_SUCCESS || value!=0;
}();
struct Provider {
    Reading data;
    std::future<Reading> pending;
    ULONGLONG due=1;
};
std::array<Provider,PlatformCount> providers;

// Persist only numeric values and timestamps, never a response or client identity.
const wchar_t* CacheName(int id){return id==2?L"ClaudeLastQuota":id?L"CodexLastQuota":L"GeminiLastQuota";}
std::string Encode(const Reading& r){
    Json rows=Json::array();
    for(auto a:{r.shortTerm,r.week,r.daily})rows.push_back({a.fraction,a.reset,a.observed});
    rows.push_back(r.unlimited?r.stamp:0);
    return rows.dump();
}
Reading Decode(const std::string& text){
    Reading r;
    try{
        auto rows=Json::parse(text);
        if(rows.size()>=4 && rows[3].get<time_t>()>0 && rows[3].get<time_t>()<=time(nullptr)+300){
            r.stamp=rows[3].get<time_t>();r.unlimited=true;r.failed=true;return r;
        }
        for(int i=0;i<3 && i<(int)rows.size();i++){
            auto& a=rows.at(i);
            Meter m{a.at(0).get<double>(),a.at(1).get<time_t>(),a.at(2).get<time_t>()};
            if(m.fraction<0 || m.fraction>1 || m.reset<0 || m.observed<=0 || m.observed>time(nullptr)+300)continue;
            (i==2?r.daily:i?r.week:r.shortTerm)=m;
            r.stamp=std::max(r.stamp,m.observed);
        }
    }catch(...){return {};}
    r.failed=r.stamp!=0;
    return r;
}
Reading LoadCache(int id){
    char bytes[512]{};DWORD n=sizeof(bytes);
    if(RegGetValueW(HKEY_CURRENT_USER,prefs,CacheName(id),RRF_RT_REG_BINARY,nullptr,bytes,&n)!=ERROR_SUCCESS)return {};
    return Decode(std::string(bytes,n));
}
void StoreCache(int id,const Reading& r){
    auto bytes=Encode(r);
    RegSetKeyValueW(HKEY_CURRENT_USER,prefs,CacheName(id),REG_BINARY,bytes.data(),(DWORD)bytes.size());
}
bool Merge(Reading& last,const Reading& sample){
    if(sample.stamp && sample.stamp<last.stamp) return false;
    if(!sample.stamp || (!sample.windows()&&!sample.unlimited)){
        last.failed=true;return false;
    }
    if(sample.unlimited || last.unlimited || sample.complete){
        auto before=Encode(last);
        last=sample;
        for(auto m:{&last.shortTerm,&last.daily,&last.week})if(m->fraction>=0)m->observed=sample.stamp;
        return before!=Encode(last);
    }
    bool changed=false, accepted=false;
    auto merge=[&](Meter& old,Meter next){
        if(next.fraction<0 || next.fraction>1 || !sample.stamp || sample.stamp<old.observed)return;
        next.observed=sample.stamp;
        if(next.reset==0 && old.reset>sample.stamp)next.reset=old.reset;
        if(old.fraction!=next.fraction || old.reset!=next.reset || old.observed!=next.observed)changed=true;
        old=next;
        accepted=true;
    };
    merge(last.shortTerm,sample.shortTerm);
    merge(last.week,sample.week);
    merge(last.daily,sample.daily);
    last.failed=!accepted;
    last.stamp=std::max({last.shortTerm.observed,last.week.observed,last.daily.observed});
    return changed;
}
fs::path Folder(int id){
    wchar_t buf[MAX_PATH]={};
    if(FAILED(SHGetFolderPathW(nullptr,id,nullptr,SHGFP_TYPE_CURRENT,buf)))throw std::runtime_error("Folder");
    return fs::path(buf);
}
std::array<fs::path,2> Roots(){
    return {Folder(CSIDL_LOCAL_APPDATA)/L"Programs"/L"Antigravity",Folder(CSIDL_PROGRAM_FILES)/L"Antigravity"};
}
time_t Date(const std::string& s){
    std::tm t{};
    if(s.size()<19||sscanf(s.c_str(),"%4d-%2d-%2dT%2d:%2d:%2d",&t.tm_year,&t.tm_mon,&t.tm_mday,&t.tm_hour,&t.tm_min,&t.tm_sec)!=6)return 0;
    t.tm_mon--;t.tm_year-=1900;
    auto result=_mkgmtime(&t);
    auto pos=s.find_first_of("+-",19);
    int h=0,m=0;
    if(pos!=std::string::npos && sscanf(s.c_str()+pos+1,"%2d:%2d",&h,&m)==2)
        result-=(s[pos]=='+'?1:-1)*(h*3600+m*60);
    return result;
}
Reading CodexEvent(const std::string& line){
    auto doc=Json::parse(line);
    if(doc.at("type")!="event_msg")return {};
    auto& p=doc.at("payload");
    if(p.at("type")!="token_count")return {};
    auto& limits=p.at("rate_limits");
    if(!limits.is_object() || (limits.contains("limit_id")&&!limits.at("limit_id").is_null()&&limits.at("limit_id")!="codex"))return {};
    Reading r;
    r.complete=true;
    for(auto name:{"primary","secondary"}){
        if(!limits.contains(name)||!limits.at(name).is_object())continue;
        const auto& w=limits.at(name);
        double used=w.at("used_percent").get<double>();
        if(used<0||used>100){r.complete=false;continue;}
        Meter a{(100.-used)/100,w.value("resets_at",time_t(0))};
        if(w.at("window_minutes")==300)r.shortTerm=a;
        if(w.at("window_minutes")==10080)r.week=a;
        if(w.at("window_minutes")==1440)r.daily=a;
    }
    // An unlimited credit wallet does not imply unlimited model use.
    r.unlimited=!r.windows() && limits.value("unlimited",false);
    if(r.windows()||r.unlimited)r.stamp=Date(doc.at("timestamp").get<std::string>());
    return r;
}
Reading LatestLog(const fs::path& root){
    // Resumed conversations stay under their original creation date.
    Reading best;
    std::error_code ec;
    std::vector<std::pair<fs::file_time_type,fs::path>> files;
    fs::recursive_directory_iterator it(root,fs::directory_options::skip_permission_denied,ec),endIt;
    for(;!ec && it!=endIt;it.increment(ec)){
        if(it.depth()>=3)it.disable_recursion_pending();
        if(it->path().extension()!=L".jsonl"||it->is_symlink(ec)||!it->is_regular_file(ec))continue;
        auto modified=it->last_write_time(ec);
        if(!ec)files.emplace_back(modified,it->path());
    }
    std::sort(files.rbegin(),files.rend());
    for(size_t i=0;i<files.size()&&i<8;i++){
        std::ifstream file(files[i].second,std::ios::binary|std::ios::ate);
        if(!file)continue;
        auto length=std::min<std::streamoff>(file.tellg(),524288);
        if(length<=0)continue;
        file.seekg(-length,std::ios::end);
        std::string data((size_t)length,'\0');
        file.read(&data[0],length);data.resize(file.gcount());
        size_t end=data.size();
        while(end>0){
            size_t pos=data.rfind('\n',end-1),begin=pos==std::string::npos?0:pos+1;
            if(end-begin<32768 && end>begin){
                std::string line=data.substr(begin,end-begin);
                if(line.find("\"type\":\"token_count\"")!=std::string::npos&&line.find("\"rate_limits\":{")!=std::string::npos){
                    try{
                        auto a=CodexEvent(line);
                        if(a.stamp>best.stamp)best=a;
                        if(a.stamp)break;
                    }catch(const std::exception&){}
                }
            }
            if(!begin)break;
            end=pos;
        }
    }
    return best;
}
Reading CodexLog(){return LatestLog(Folder(CSIDL_PROFILE)/L".codex"/L"sessions");}
#include "codex_account.h"

struct Http {
    HINTERNET h;
    explicit Http(HINTERNET p):h(p){if(!p)throw std::runtime_error("Local quota service");}
    ~Http(){WinHttpCloseHandle(h);}
    Http(const Http&)=delete;
};
Reading GeminiResponse(const Json& doc){
    Reading r;
    for(auto& g:doc.at("response").at("groups")){
        if(g.value("displayName","").find("Gemini")!=0)continue;
        r.complete=true;
        if(g.contains("buckets"))for(auto& b:g.at("buckets")){
            double left=b.value("remainingFraction",-1.);
            if(left<0||left>1){r.complete=false;continue;}
            Meter a{left,Date(b.value("resetTime",""))};
            if(b.at("window")=="5h")r.shortTerm=a;
            if(b.at("window")=="weekly")r.week=a;
            if(b.at("window")=="daily"||b.at("window")=="24h")r.daily=a;
        }
        r.unlimited=!r.windows() && g.value("unlimited",false);
        if(r.windows()||r.unlimited){r.stamp=time(nullptr);return r;}
    }
    return {};
}
Reading Gemini(){
    auto dir=Folder(CSIDL_PROFILE)/L".gemini"/L"antigravity"/L"daemon";
    std::vector<std::pair<fs::file_time_type,fs::path>> files;
    for(auto& f:fs::directory_iterator(dir))
        if(f.path().filename().wstring().find(L"hub_")==0 && f.path().extension()==L".json" && !f.is_symlink() && f.file_size()<=8192)
            files.emplace_back(f.last_write_time(),f.path());
    std::sort(files.rbegin(),files.rend());
    for(auto& f:files)try{
        auto d=Json::parse(std::ifstream(f.second));
        int port=d.at("httpPort").get<int>();
        if(port<=0||port>65535||f.second.filename()!=L"hub_"+std::to_wstring(port)+L".json")continue;
        HANDLE proc=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,d.at("pid").get<DWORD>());
        if(!proc)continue;
        wchar_t path[2048]={};DWORD count=2048;
        BOOL ok=QueryFullProcessImageNameW(proc,0,path,&count);
        CloseHandle(proc);
        bool trusted=false;
        if(ok)for(auto& root:Roots())if(!_wcsicmp(path,(root/L"resources"/L"bin"/L"language_server.exe").c_str()))trusted=true;
        if(!trusted)continue;
        auto token=d.at("csrfToken").get<std::string>();
        if(token.empty()||token.find_first_of("\r\n")!=std::string::npos)continue;
        Http session(WinHttpOpen(L"GlanceBar/" WB_VERSION_WSTRING,WINHTTP_ACCESS_TYPE_NO_PROXY,nullptr,nullptr,0));
        WinHttpSetTimeouts(session.h,2000,2000,4000,9000);
        Http conn(WinHttpConnect(session.h,L"127.0.0.1",(INTERNET_PORT)port,0));
        Http req(WinHttpOpenRequest(conn.h,L"POST",L"/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",nullptr,nullptr,nullptr,0));
        DWORD opts=WINHTTP_DISABLE_REDIRECTS|WINHTTP_DISABLE_COOKIES;
        if(!WinHttpSetOption(req.h,WINHTTP_OPTION_DISABLE_FEATURE,&opts,sizeof(opts)))continue;
        std::wstring headers=L"Content-Type: application/json\r\nConnect-Protocol-Version: 1\r\nx-codeium-csrf-token: "+std::wstring(token.begin(),token.end())+L"\r\n";
        char body[]="{}";
        if(!WinHttpSendRequest(req.h,headers.c_str(),(DWORD)-1,body,2,2,0)||!WinHttpReceiveResponse(req.h,nullptr))continue;
        DWORD status=0,n=sizeof(status);
        if(!WinHttpQueryHeaders(req.h,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,nullptr,&status,&n,nullptr)||status!=200)continue;
        std::string json;
        char block[8192];
        while(json.size()<524288 && WinHttpReadData(req.h,block,sizeof(block),&n)&&n)json.append(block,n);
        return GeminiResponse(Json::parse(json));
    }catch(const std::exception&){}
    return {};
}
Reading ClaudeResponse(const Json& doc){
    Reading r;
    if(!doc.contains("rate_limits")||!doc.at("rate_limits").is_object())return r;
    const auto& limits=doc.at("rate_limits");
    r.complete=true;
    for(auto key:{"five_hour","seven_day"}){
        if(!limits.contains(key)||limits.at(key).is_null())continue;
        const auto& b=limits.at(key);
        if(!b.is_object()||!b.contains("used_percentage")||!b.at("used_percentage").is_number()){r.complete=false;continue;}
        double used=b.at("used_percentage").get<double>();
        if(used<0||used>100){r.complete=false;continue;}
        auto reset=b.contains("resets_at")&&b.at("resets_at").is_number()?b.at("resets_at").get<time_t>():0;
        Meter a{(100.-used)/100,reset};
        if(key[0]=='f')r.shortTerm=a;else r.week=a;
    }
    if(r.windows())r.stamp=time(nullptr);
    return r;
}
Reading Read(int id){try{
    if(id==2){auto r=LoadCache(2);r.failed=false;r.complete=true;return r;}
    return id==0?Gemini():CodexLog();}catch(...){return {};}}
std::wstring TipRow(int i,const Reading& r){
    std::wstring line=i==2?T(L"Claude·Claude Code:"):i?T(L"GPT·Codex:"):T(L"Gemini·Antigravity:");
    if(r.cached())line+=std::wstring(L" ")+T(r.week.expired()||r.shortTerm.expired()||r.daily.expired()?L"[Cached, reset time passed]":L"[Cached]");
    if(i==1 && r.stamp){
        std::tm local{}; wchar_t stamp[32]{};
        if(!localtime_s(&local,&r.stamp) && wcsftime(stamp,32,L"%m-%d %H:%M:%S",&local))
            line+=L" "+TF(L"Updated {time}",{{L"time",stamp}});
    }
    auto add=[&](const std::wstring& row){line+=L"\n\u3000\u3000"+row;};
    if(!r.stamp)add(T(i==2?L"Waiting for Claude Code":r.failed?L"No data yet":L"Syncing..."));
    else if(r.unlimited)add(T(L"Unlimited"));
    else {
        if(r.shortTerm.fraction>=0)add(TF(L"5-hour limit · {value} left",{{L"value",r.shortTerm.percent()}}));
        if(r.daily.fraction>=0)add(TF(L"Daily limit · {value} left",{{L"value",r.daily.percent()}}));
        if(r.week.fraction>=0)add(TF(L"Weekly limit · {value} left",{{L"value",r.week.percent()}}));
    }
    return line;
}
}
std::wstring Meter::percent() const {
    if(fraction<0)return L"—";
    if(fraction>0 && fraction<.01)return L"<1%";
    return std::to_wstring((int)std::floor(fraction*100+1.e-7))+L"%";
}
int AcceptClaude(bool dryRun){
    // Claude Code passes a single JSON object over stdin. Retain only usage windows.
    try{
        std::string input;
        char buf[8192];DWORD got=0;
        while(input.size()<1024*1024 && ReadFile(GetStdHandle(STD_INPUT_HANDLE),buf,sizeof(buf),&got,nullptr)&&got)
            input.append(buf,got);
        auto r=ClaudeResponse(Json::parse(input));
        if(!r.stamp)return 0;
        Reading last=dryRun?Reading{}:LoadCache(2);
        if(Merge(last,r)&&!dryRun)StoreCache(2,last);
        std::wstring line=L"Claude";
        if(last.shortTerm.fraction>=0)line+=L"  5h "+last.shortTerm.percent();
        if(last.week.fraction>=0)line+=L"  7d "+last.week.percent();
        std::string out(line.begin(),line.end());out+='\n';
        DWORD written=0;
        WriteFile(GetStdHandle(STD_OUTPUT_HANDLE),out.data(),(DWORD)out.size(),&written,nullptr);
        return 0;
    }catch(...){return 0;}
}
void CopyClaudeConfig(){
    wchar_t path[32768]={};
    if(!GetModuleFileNameW(nullptr,path,32768))return;
    std::wstring exe(path);
    std::replace(exe.begin(),exe.end(),L'\\',L'/');
    std::wstring json=L"{\n  \"statusLine\": {\n    \"type\": \"command\",\n    \"command\": \"\\\""+exe+L"\\\" --claude-statusline\"\n  }\n}";
    HWND owner=FindWindowW(L"WirelessBatteryWnd",nullptr);
    bool ok=false;
    if(OpenClipboard(owner)){
        size_t n=(json.size()+1)*sizeof(wchar_t);
        HGLOBAL mem=GlobalAlloc(GMEM_MOVEABLE,n);
        if(mem){
            if(auto dest=GlobalLock(mem)){
                memcpy(dest,json.c_str(),n);GlobalUnlock(mem);
                if(EmptyClipboard() && SetClipboardData(CF_UNICODETEXT,mem))ok=true;
            }
            if(!ok)GlobalFree(mem);
        }
        CloseClipboard();
    }
    MessageBoxW(owner,ok?T(L"Claude settings copied. Merge the statusLine field into ~/.claude/settings.json. If you already use a status line, keep your existing command and forward the same input to GlanceBar."):T(L"Could not copy settings."),T(L"Claude Code setup"),MB_OK|MB_ICONINFORMATION);
}
bool Enabled(int i){return (mask&(1<<i))!=0;}
int Count(){return Enabled(0)+Enabled(1)+Enabled(2);}
int At(int slot){for(int i=0;i<PlatformCount;i++)if(Enabled(i)&&slot--==0)return i;return -1;}
const Reading& Get(int i){
    static const bool loaded=[](){
        for(int j=0;j<PlatformCount;j++)providers[j].data=LoadCache(j);
        return true;
    }();
    (void)loaded;
    return providers[i].data;
}
void Toggle(int i){
    mask^=1<<i;
    DWORD saved=mask;
    RegSetKeyValueW(HKEY_CURRENT_USER,prefs,L"Platforms",REG_DWORD,&saved,sizeof(saved));
    providers[i].due=0;
    if(i==1)accountDue=0;
}
bool ShowCacheDot(){return showCacheDot;}
void ToggleCacheDot(){
    DWORD value=showCacheDot=!showCacheDot;
    RegSetKeyValueW(HKEY_CURRENT_USER,prefs,L"CacheDot",REG_DWORD,&value,sizeof(value));
}
bool Paused(){return paused;}
void Pause(){paused=!paused;if(!paused)Refresh();}
const char* AccountStatus(){return accountStatus.load();}
void Stop(){stopping=true;}
void Refresh(){accountDue=0;for(auto& p:providers)p.due=0;}
bool Tick(bool automatic){
    (void)Get(0);
    bool changed=false;
    auto now=GetTickCount64();
    // Keep slow account requests independent of the local activity feed.
    auto& codex=providers[1].data;
    if(accountTask.valid() && accountTask.wait_for(std::chrono::milliseconds(0))==std::future_status::ready){
        auto r=accountTask.get();
        if(r.stamp){
            if(Merge(codex,r))StoreCache(1,codex);
        }else{
            if(!codex.stamp || time(nullptr)-codex.stamp>60)codex.failed=true;
            if(accountDue && !strcmp(AccountStatus(),"request_failed"))
                accountDue=std::min<ULONGLONG>(accountDue,now+20000);
        }
        changed=true;
    }
    if(Enabled(1)&&!accountTask.valid()&&(!accountDue||(automatic&&!paused&&now>=accountDue))){
        accountDue=now+60000;
        try{accountTask=std::async(std::launch::async,SafeAccount);}
        catch(...){accountStatus="start_failed";}
    }
    for(int i=0;i<PlatformCount;i++){
        auto& p=providers[i];
        if(p.pending.valid()&&p.pending.wait_for(std::chrono::milliseconds(0))==std::future_status::ready){
            auto r=p.pending.get();
            // Re-reading an old log must not clear a failed query or replace an account snapshot.
            if(i!=1 || r.stamp>p.data.stamp){
                if(Merge(p.data,r)&&i!=2)StoreCache(i,p.data);
                changed=true;
            }
        }
        if(Enabled(i)&&!p.pending.valid()&&(!p.due||(automatic&&!paused&&now>=p.due))){
            p.due=now+(i==2?5000:i?20000:90000);
            try{p.pending=std::async(std::launch::async,Read,i);}catch(...){p.data.failed=true;}
        }
    }
    return changed;
}
void Open(int i){
    if(i==2){ShellExecuteW(nullptr,L"open",L"https://claude.ai/settings/usage",nullptr,nullptr,SW_SHOWNORMAL);return;}
    if(i==0)for(auto& root:Roots()){
        auto exe=root/L"Antigravity.exe";
        if(GetFileAttributesW(exe.c_str())!=INVALID_FILE_ATTRIBUTES){
            ShellExecuteW(nullptr,L"open",exe.c_str(),nullptr,root.c_str(),SW_SHOWNORMAL);return;
        }
    }
    auto explorer=Folder(CSIDL_WINDOWS)/L"explorer.exe";
    ShellExecuteW(nullptr,L"open",explorer.c_str(),i?L"shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App":L"shell:AppsFolder\\electron.app.Antigravity",nullptr,SW_SHOWNORMAL);
}
std::wstring Tip(){
    std::wstring out;
    for(int i=0;i<PlatformCount;i++)if(Enabled(i)){
        const auto& r=Get(i);
        if(!out.empty())out+=L"\n";
        out+=TipRow(i,r);
    }
    return out;
}
void Check(const std::wstring& path){
    std::ofstream out{fs::path(path)};
    for(int i=0;i<PlatformCount;i++){
        auto r=i==1?SafeAccount():Read(i);
        if(i==1&&!r.stamp)r=Read(i);
        Reading last=LoadCache(i);
        bool disk=last.stamp!=0;
        Merge(last,r);
        auto line=TipRow(i,last);
        std::string text(4*line.size()+1,0);
        int len=WideCharToMultiByte(CP_UTF8,0,line.c_str(),-1,text.data(),(int)text.size(),nullptr,nullptr);
        if(len>0)out<<text.c_str()<<" diskCache="<<disk<<"\n";
        out<<(i==2?"Claude":i?"Codex":"Gemini")<<" primary="<<(r.shortTerm.left()>=0)<<" weekly="<<(r.week.left()>=0)<<"\n";
    }
}
}
