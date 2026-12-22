// Included in quota.cpp. Use only the installed OpenAI desktop package, never a PATH lookup.
std::atomic<bool> stopping{false};
std::atomic<const char*> accountStatus{"not_checked"};
ULONGLONG accountDue=1;
std::future<Reading> accountTask;

fs::path DesktopCli() {
    constexpr auto family=L"OpenAI.Codex_2p2nqsd0c76g0";
    UINT32 count=0, size=0;
    if(GetPackagesByPackageFamily(family,&count,nullptr,&size,nullptr)!=ERROR_INSUFFICIENT_BUFFER)return {};
    std::vector<PWSTR> names(count);
    std::vector<wchar_t> buf(size);
    if(GetPackagesByPackageFamily(family,&count,names.data(),&size,buf.data())!=ERROR_SUCCESS)return {};
    for(auto name:names) {
        wchar_t root[4096]; UINT32 len=ARRAYSIZE(root);
        if(GetPackagePathByFullName(name,&len,root)!=ERROR_SUCCESS)continue;
        auto exe=fs::path(root)/L"app"/L"resources"/L"codex.exe";
        if(fs::is_regular_file(exe))return exe;
    }
    return {};
}

Reading AccountLimits(const Json& result) {
    Reading r;
    const Json* group=nullptr;
    if(result.contains("rateLimitsByLimitId") && result.at("rateLimitsByLimitId").is_object()){
        const auto& byId=result.at("rateLimitsByLimitId");
        if(byId.contains("codex"))group=&byId.at("codex");
    }
    if(!group && result.contains("rateLimits"))group=&result.at("rateLimits");
    if(!group || !group->is_object())return {};
    if(group->contains("limitId") && !group->at("limitId").is_null() && group->at("limitId")!="codex")return {};
    r.complete=true;
    for(auto key:{"primary","secondary"}){
        if(!group->contains(key)||group->at(key).is_null())continue;
        const auto& w=group->at(key);
        if(!w.is_object()||!w.contains("usedPercent")||!w.at("usedPercent").is_number()
            ||!w.contains("windowDurationMins")||!w.at("windowDurationMins").is_number_integer()){
            r.complete=false;continue;
        }
        double used=w.at("usedPercent").get<double>();
        if(!(used>=0 && used<=100)){r.complete=false;continue;}
        time_t reset=w.contains("resetsAt")&&w.at("resetsAt").is_number_integer()?w.at("resetsAt").get<time_t>():0;
        Meter m{(100-used)/100,reset};
        switch(w.at("windowDurationMins").get<int>()){
            case 300:r.shortTerm=m;break;
            case 1440:r.daily=m;break;
            case 10080:r.week=m;break;
            default:r.complete=false;
        }
    }
    if(r.windows())r.stamp=time(nullptr);
    return r;
}

struct ScopedHandle {
    HANDLE h=nullptr;
    void close(){if(h && h!=INVALID_HANDLE_VALUE)CloseHandle(h);h=nullptr;}
    ~ScopedHandle(){close();}
};
struct AccountProcess {
    ScopedHandle input,output,proc;
    ~AccountProcess(){
        input.close();
        if(proc.h && WaitForSingleObject(proc.h,900)==WAIT_TIMEOUT)TerminateProcess(proc.h,1);
    }
    bool start(const fs::path& exe){
        SECURITY_ATTRIBUTES sa{sizeof(sa),nullptr,TRUE};
        ScopedHandle in,out,err;
        if(!CreatePipe(&in.h,&input.h,&sa,0)||!CreatePipe(&output.h,&out.h,&sa,0))return false;
        err.h=CreateFileW(L"NUL",GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE,&sa,OPEN_EXISTING,0,nullptr);
        if(err.h==INVALID_HANDLE_VALUE)return false;
        STARTUPINFOEXW info{};
        info.StartupInfo.cb=sizeof(info);
        info.StartupInfo.dwFlags=STARTF_USESTDHANDLES;
        info.StartupInfo.hStdInput=in.h;info.StartupInfo.hStdOutput=out.h;info.StartupInfo.hStdError=err.h;
        HANDLE inherited[]={in.h,out.h,err.h};
        SIZE_T bytes=0;
        InitializeProcThreadAttributeList(nullptr,1,0,&bytes);
        std::vector<BYTE> storage(bytes);
        info.lpAttributeList=(LPPROC_THREAD_ATTRIBUTE_LIST)storage.data();
        std::wstring cmd=L"\""+exe.wstring()+L"\" app-server --listen stdio:// -c analytics.enabled=false";
        if(!InitializeProcThreadAttributeList(info.lpAttributeList,1,0,&bytes))return false;
        PROCESS_INFORMATION pi{};
        bool ok=UpdateProcThreadAttribute(info.lpAttributeList,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,inherited,sizeof(inherited),nullptr,nullptr)
            && CreateProcessW(exe.c_str(),cmd.data(),nullptr,nullptr,TRUE,CREATE_NO_WINDOW|EXTENDED_STARTUPINFO_PRESENT,
                nullptr,exe.parent_path().c_str(),&info.StartupInfo,&pi);
        DeleteProcThreadAttributeList(info.lpAttributeList);
        if(!ok)return false;
        CloseHandle(pi.hThread);proc.h=pi.hProcess;
        return true;
    }
    bool send(const std::string& msg){
        DWORD written=0;
        return WriteFile(input.h,msg.data(),(DWORD)msg.size(),&written,nullptr)&&written==msg.size();
    }
};

Reading QueryAccount(){
    auto exe=DesktopCli();
    if(exe.empty()){accountStatus="client_missing";return {};}
    AccountProcess child;
    accountStatus="start_failed";
    if(!child.start(exe))return {};
    if(!child.send("{\"id\":1,\"method\":\"initialize\",\"params\":{\"clientInfo\":{\"name\":\"glancebar\",\"version\":\"" WB_VERSION_STRING "\"}}}\n"))return {};
    std::string pending;
    accountStatus="querying";
    for(auto until=GetTickCount64()+20000;!stopping && GetTickCount64()<until;){
        DWORD ready=0,got=0;
        if(!PeekNamedPipe(child.output.h,nullptr,0,nullptr,&ready,nullptr))break;
        if(!ready){Sleep(50);continue;}
        char buf[8192];
        if(!ReadFile(child.output.h,buf,sizeof(buf),&got,nullptr)||!got)break;
        pending.append(buf,got);
        if(pending.size()>1048576)break;
        size_t eol;
        while((eol=pending.find('\n'))!=std::string::npos){
            auto doc=Json::parse(pending.begin(),pending.begin()+eol,nullptr,false);
            pending.erase(0,eol+1);
            if(!doc.is_object()||!doc.contains("id")||doc.contains("method"))continue;
            if(doc.at("id")==1 && doc.contains("result")){
                if(!child.send("{\"method\":\"initialized\"}\n{\"id\":2,\"method\":\"account/rateLimits/read\",\"params\":null}\n")){
                    accountStatus="pipe_closed";return {};
                }
            }else if(doc.at("id")==2 && doc.contains("result")){
                auto r=AccountLimits(doc.at("result"));
                accountStatus=r.stamp?"ok":"no_windows";
                return r;
            }else if(doc.contains("error")){
                accountStatus="request_failed";return {};
            }
        }
    }
    accountStatus="timeout_or_exit";
    return {};
}

Reading SafeAccount(){
    try{return QueryAccount();}
    catch(...){accountStatus="client_error";return {};}
}
