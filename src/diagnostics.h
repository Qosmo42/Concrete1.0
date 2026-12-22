// Included by main.cpp. Keep exported data restricted to numbers and fixed strings.
// Never serialize DeviceStatus, provider replies, device keys or display names.
std::string DiagnosticsJson(){
    std::ostringstream out;
    HWND bar=FindWindowW(L"Shell_TrayWnd",nullptr);
    RECT rect{};
    if(bar)GetClientRect(bar,&rect);
    out<<std::boolalpha<<"{\n  \"version\":\"" WB_VERSION_STRING "\",\n"
       <<"  \"windows_build\":"<<WindowsBuild()<<", \"dpi\":"<<(bar?GetDpiForWindow(bar):GetDpiForSystem())
       <<", \"monitor_count\":"<<GetSystemMetrics(SM_CMONITORS)<<",\n"
       <<"  \"taskbar\":{\"requested\":"<<g_wantWidget<<",\"active\":"<<g_useWidget
       <<",\"height\":"<<rect.bottom<<",\"width\":"<<rect.right<<",\"light\":"<<g_lightTaskbar
       <<",\"classic_hover\":"<<ClassicLightHover(WindowsBuild(),g_lightTaskbar)
       <<",\"transparency\":"<<g_widgetBackground<<",\"stacked\":"<<g_stacked
       <<",\"brand_colors\":"<<g_brandColors<<"},\n"
       <<"  \"battery_poll_ms\":"<<g_pollIntervalMs.load()<<", \"history\":"<<g_recordHistory
       <<", \"paused\":"<<quota::Paused()<<",\n  \"providers\":{";
    const char* platforms[]={"gemini","codex","claude"};
    for(int i=0;i<quota::PlatformCount;i++){
        if(i)out<<",";
        out<<"\n    \""<<platforms[i]<<"\":{\"enabled\":"<<quota::Enabled(i);
        if(quota::Enabled(i)){
            const auto& r=quota::Get(i);
            out<<",\"has_reading\":"<<bool(r.stamp)<<",\"cached\":"<<r.cached()<<",\"failed\":"<<r.failed
               <<",\"has_5h\":"<<(r.shortTerm.left()>=0)<<",\"has_daily\":"<<(r.daily.left()>=0)
               <<",\"has_weekly\":"<<(r.week.left()>=0);
            if(i==1)out<<",\"account_query\":\""<<quota::AccountStatus()<<"\"";
        }
        out<<"}";
    }
    out<<"\n  },\n  \"devices\":[";
    bool first=true;
    for(const auto& pair:g_entries){
        const auto& entry=pair.second;
        const auto& d=entry.st;
        if(!first)out<<",";
        first=false;
        out<<"\n    {\"kind\":\""<<(d.kind==DeviceKind::Microphone?"microphone":DeviceKindName(d.kind))<<"\",\"visible\":"<<IsShown(entry)
           <<",\"connected\":"<<d.connected<<",\"asleep\":"<<d.asleep
           <<",\"battery_available\":"<<(d.percent>=0)<<",\"audio_icon\":"<<AudioIcon(d)<<"}";
    }
    out<<"\n  ]\n}\n";
    return out.str();
}

// Single uncompressed ZIP entry with a fixed name and a neutral DOS date.
std::string DiagnosticsZip(const std::string& body){
    const std::string name="runtime.json";
    std::string bytes;
    auto put16=[&](DWORD v){bytes.push_back(char(v));bytes.push_back(char(v>>8));};
    auto put32=[&](DWORD v){put16(v);put16(v>>16);};
    DWORD crc=0xffffffff;
    for(unsigned char b:body){
        crc^=b;
        for(int i=0;i<8;i++)crc=(crc>>1)^((crc&1)?0xedb88320u:0);
    }
    auto common=[&](){
        put16(20);put16(0);put16(0);put16(0);put16(33);
        put32(~crc);put32(body.size());put32(body.size());put16(name.size());put16(0);
    };
    put32(0x04034b50);common();bytes+=name;bytes+=body;
    DWORD offset=bytes.size();
    put32(0x02014b50);put16(20);common();put16(0);put16(0);put16(0);put32(0);put32(0);bytes+=name;
    DWORD length=bytes.size()-offset;
    put32(0x06054b50);put16(0);put16(0);put16(1);put16(1);put32(length);put32(offset);put16(0);
    return bytes;
}

bool SaveDiagnostics(const wchar_t* path){
    auto bytes=DiagnosticsZip(DiagnosticsJson());
    HANDLE file=CreateFileW(path,GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(file==INVALID_HANDLE_VALUE)return false;
    DWORD written=0;
    bool ok=WriteFile(file,bytes.data(),DWORD(bytes.size()),&written,nullptr)&&written==bytes.size();
    if(!CloseHandle(file))ok=false;
    if(!ok)DeleteFileW(path);
    return ok;
}
void ExportDiagnostics(){
    SYSTEMTIME t{};GetLocalTime(&t);
    wchar_t name[4096]{};
    swprintf_s(name,L"GlanceBar-%04d%02d%02d-%02d%02d%02d.zip",t.wYear,t.wMonth,t.wDay,t.wHour,t.wMinute,t.wSecond);
    OPENFILENAMEW dlg{sizeof(dlg)};
    dlg.hwndOwner=g_hwnd;
    dlg.lpstrTitle=T(L"Save diagnostics locally (no upload)");
    dlg.lpstrFile=name;dlg.nMaxFile=ARRAYSIZE(name);
    dlg.lpstrFilter=L"ZIP (*.zip)\0*.zip\0\0";dlg.lpstrDefExt=L"zip";
    dlg.Flags=OFN_PATHMUSTEXIST|OFN_NOCHANGEDIR|OFN_DONTADDTORECENT|OFN_EXPLORER;
    if(!GetSaveFileNameW(&dlg))return;
    bool ok=SaveDiagnostics(name);
    MessageBoxW(g_hwnd,ok?T(L"ZIP saved locally. Review runtime.json before sharing. Nothing was uploaded."):
        T(L"Could not save. Choose a new file name in a writable folder."),T(L"GlanceBar"),MB_OK|(ok?MB_ICONINFORMATION:MB_ICONERROR));
}
