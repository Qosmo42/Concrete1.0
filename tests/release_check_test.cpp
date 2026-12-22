#include "../src/release_check.cpp"
#include <cassert>
#include <iostream>
int main(int argc,char**){
    using namespace releases;
    assert(Parse("v1.10.0")>Parse("v1.9.99"));
    assert(Parse("1.0.1")<Parse("1.0.2"));
    assert(Parse(WB_VERSION_STRING)==current);
    for(auto tag:{"v1.2.3-beta","","v1.0","v1.0.3/abc","v1.0.03"}){
        try{Parse(tag);return 1;}catch(...){}
    }
    auto data=R"({"draft":false,"prerelease":false,"tag_name":"v9.8.7","body":"one\ntwo","assets":[{"name":"GlanceBar-9.8.7-Setup-x64.exe","state":"uploaded","browser_download_url":"https://example.org"}]})";
    auto r=Decode(data);
    assert(r.installer==L"https://github.com/sunday1516/GlanceBar/releases/download/v9.8.7/GlanceBar-9.8.7-Setup-x64.exe");
    assert(r.notes==L"one\r\ntwo");
    auto doc=nlohmann::json::parse(data);
    doc["assets"]=nlohmann::json::array();
    assert(Decode(doc.dump()).installer.empty());
    doc["prerelease"]=true;
    try{Decode(doc.dump());return 2;}catch(...){}
    i18n::Init();i18n::PreviewLanguage(L"zh-CN");
    if(argc==1)query=std::async(std::launch::async,[r]{return r;});
    HWND h=CreateDialogW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(201),nullptr,Dialog);
    if(!h){std::cout<<"dialog error "<<GetLastError()<<std::endl;return 3;}
    query.wait();
    SendMessageW(h,WM_TIMER,1,0);
    wchar_t text[256]{};
    GetDlgItemTextW(h,102,text,256);
    std::wcout<<std::wstring(text).substr(std::wstring(text).rfind(L'v'))<<std::endl;
    if(argc==1){
        assert(!download.empty());
        GetDlgItemTextW(h,106,text,256);
        assert(std::wstring(text)==L"下载安装包");
        Finish(h,{});
        assert(download.empty() && IsWindowEnabled(GetDlgItem(h,105)));
    }else if(std::wstring(text).find(L'|')==std::wstring::npos)return 4;
    DestroyWindow(h);
    std::cout<<"OK"<<std::endl;
}
