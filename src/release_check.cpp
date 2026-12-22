#define NOMINMAX
#include "release_check.h"
#include "i18n.h"
#include "../build/version.h"
#include "../vendor/json.hpp"
#include <shellapi.h>
#include <winhttp.h>
#include <array>
#include <future>
#include <charconv>

namespace releases {
namespace {
using Version=std::array<unsigned,3>;
constexpr Version current{WB_VERSION_MAJOR,WB_VERSION_MINOR,WB_VERSION_PATCH};
constexpr auto page=L"https://github.com/sunday1516/GlanceBar/releases/latest";
struct Result {
    Version version{};
    std::wstring tag,notes,installer;
};
Version Parse(std::string tag){
    if(!tag.empty() && tag[0]=='v')tag.erase(0,1);
    Version version{};
    const char *p=tag.data(),*end=p+tag.size();
    for(int i=0;i<3;i++){
        auto r=std::from_chars(p,end,version[i]);
        if(r.ec!=std::errc{} || (r.ptr-p>1 && *p=='0'))throw std::runtime_error("version");
        p=r.ptr;
        if(i<2 && (p==end || *p++!='.'))throw std::runtime_error("separator");
    }
    if(p!=end)throw std::runtime_error("suffix");
    return version;
}
Result Decode(const std::string& bytes){
    auto doc=nlohmann::json::parse(bytes);
    if(doc.at("draft").get<bool>() || doc.at("prerelease").get<bool>())throw std::runtime_error("preview");
    Result result;
    auto tag=doc.at("tag_name").get<std::string>();
    result.version=Parse(tag);
    result.tag.assign(tag.begin(),tag.end());
    auto number=tag.front()=='v'?tag.substr(1):tag;
    auto file="GlanceBar-"+number+"-Setup-x64.exe";
    for(const auto& a:doc.at("assets")){
        if(a.value("name","")==file && a.value("state","")=="uploaded" && result.version>current){
            // Never launch an arbitrary URL from a release response.
            auto url="https://github.com/sunday1516/GlanceBar/releases/download/"+tag+"/"+file;
            result.installer.assign(url.begin(),url.end());
        }
    }
    if(doc.contains("body") && doc["body"].is_string()){
        auto body=doc["body"].get<std::string>();
        int n=MultiByteToWideChar(CP_UTF8,0,body.data(),(int)body.size(),nullptr,0);
        std::wstring wide(n,0);
        if(n)MultiByteToWideChar(CP_UTF8,0,body.data(),(int)body.size(),wide.data(),n);
        for(auto ch:wide){
            if(ch==L'\r'||ch==0)continue;
            if(ch==L'\n')result.notes+=L'\r';
            result.notes+=ch;
        }
    }
    return result;
}
void Require(bool ok){if(!ok)throw std::runtime_error("GitHub");}
struct Internet {
    HINTERNET h;
    explicit Internet(HINTERNET handle):h(handle){Require(h!=nullptr);}
    Internet(const Internet&)=delete;
    ~Internet(){WinHttpCloseHandle(h);}
};
Result Fetch(){
    Internet session(WinHttpOpen(L"GlanceBar",WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,nullptr,nullptr,0));
    Require(WinHttpSetTimeouts(session.h,5000,5000,5000,10000));
    Internet server(WinHttpConnect(session.h,L"api.github.com",INTERNET_DEFAULT_HTTPS_PORT,0));
    Internet request(WinHttpOpenRequest(server.h,L"GET",L"/repos/sunday1516/GlanceBar/releases/latest",
        nullptr,nullptr,nullptr,WINHTTP_FLAG_SECURE|WINHTTP_FLAG_REFRESH));
    DWORD off=WINHTTP_DISABLE_REDIRECTS|WINHTTP_DISABLE_COOKIES;
    Require(WinHttpSetOption(request.h,WINHTTP_OPTION_DISABLE_FEATURE,&off,sizeof(off)));
    Require(WinHttpSendRequest(request.h,nullptr,0,nullptr,0,0,0));
    Require(WinHttpReceiveResponse(request.h,nullptr));
    DWORD status=0,size=sizeof(status);
    Require(WinHttpQueryHeaders(request.h,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,
        nullptr,&status,&size,nullptr) && status==200);
    std::string data;
    for(;;){
        char buf[8192]; DWORD got=0;
        Require(WinHttpReadData(request.h,buf,sizeof(buf),&got));
        if(!got)break;
        Require(data.size()+got<=1024*1024);
        data.append(buf,got);
    }
    return Decode(data);
}
HWND window=nullptr;
std::future<Result> query;
std::wstring download;
void Finish(HWND h,const Result& r){
    KillTimer(h,1);
    const bool failed=r.tag.empty();
    auto status=failed?L"Update check failed":r.version>current?L"A new version is available":
        r.version==current?L"You are up to date":L"Your version is newer than the latest release";
    SetDlgItemTextW(h,101,T(status));
    auto versions=std::wstring(T(L"Installed version"))+L"  v" WB_VERSION_WSTRING;
    if(!failed)versions+=std::wstring(L"     |     ")+T(L"Latest release")+L"  "+r.tag;
    SetDlgItemTextW(h,102,versions.c_str());
    SetDlgItemTextW(h,104,failed?T(L"Check your connection and try again, or visit GitHub."):
        r.notes.empty()?T(L"No release notes provided."):r.notes.c_str());
    download=r.installer;
    SetDlgItemTextW(h,106,T(download.empty()?L"View on GitHub":L"Download installer"));
    EnableWindow(GetDlgItem(h,105),TRUE);
    EnableWindow(GetDlgItem(h,106),TRUE);
}
void Start(HWND h){
    SetDlgItemTextW(h,101,T(L"Checking GitHub for updates..."));
    SetDlgItemTextW(h,102,(std::wstring(T(L"Installed version"))+L"  v" WB_VERSION_WSTRING).c_str());
    SetDlgItemTextW(h,104,L"");
    SetDlgItemTextW(h,106,T(L"View on GitHub"));
    EnableWindow(GetDlgItem(h,105),FALSE);
    EnableWindow(GetDlgItem(h,106),FALSE);
    try{
        if(!query.valid())query=std::async(std::launch::async,Fetch);
        if(!SetTimer(h,1,100,nullptr))Finish(h,{});
    }catch(...){Finish(h,{});}
}
INT_PTR CALLBACK Dialog(HWND h,UINT msg,WPARAM wp,LPARAM){
    switch(msg){
        case WM_INITDIALOG:
            SetWindowTextW(h,(std::wstring(T(L"GlanceBar"))+L" · "+T(L"Software update")).c_str());
            SetDlgItemTextW(h,103,T(L"Release notes"));
            SetDlgItemTextW(h,105,T(L"Check again"));
            SetDlgItemTextW(h,IDCANCEL,T(L"Close"));
            Start(h);
            SetFocus(GetDlgItem(h,IDCANCEL));
            return FALSE;
        case WM_TIMER:
            if(wp!=1)return FALSE;
            if(query.valid() && query.wait_for(std::chrono::seconds(0))==std::future_status::ready){
                try{Finish(h,query.get());}catch(...){Finish(h,{});}
            }
            return TRUE;
        case WM_COMMAND:
            switch(LOWORD(wp)){
                case IDCANCEL:DestroyWindow(h);return TRUE;
                case 105:Start(h);return TRUE;
                case 106:
                    ShellExecuteW(h,L"open",download.empty()?page:download.c_str(),nullptr,nullptr,SW_SHOWNORMAL);
                    return TRUE;
            }
            return FALSE;
        case WM_CLOSE:DestroyWindow(h);return TRUE;
        case WM_DESTROY:window=nullptr;return TRUE;
    }
    return FALSE;
}
}
void Show(){
    // A check that finished after its dialog closed is stale on the next click.
    if(!window && query.valid() && query.wait_for(std::chrono::seconds(0))==std::future_status::ready)
        query=std::future<Result>{};
    if(!window)window=CreateDialogW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(201),nullptr,Dialog);
    if(window){ShowWindow(window,SW_SHOWNORMAL);SetForegroundWindow(window);}
    else MessageBoxW(nullptr,T(L"Update check failed"),T(L"GlanceBar"),MB_ICONERROR);
}
bool Handle(MSG& m){return window && IsDialogMessageW(window,&m);}
}
