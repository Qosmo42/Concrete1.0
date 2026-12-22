// Link in place of src/main.cpp with the other program objects.
#include "../src/main.cpp"
#include <cassert>
#include <cstdio>

int main(){
    static_assert(ClassicLightHover(19045,true));
    static_assert(!ClassicLightHover(19045,false));
    static_assert(!ClassicLightHover(22631,true));
    i18n::Init();
    i18n::PreviewLanguage(L"zh-CN");
    assert(!wcscmp(T(L"Export diagnostics (ZIP)..."),L"导出运行信息清单（ZIP）…"));
    auto& item=g_entries[L"SECRET_KEY"];
    item.st.key=L"SECRET_KEY";
    item.st.name=L"SECRET_NAME";
    item.st.detail=L"SECRET_DETAIL";
    item.st.via=L"SECRET_LINK";
    item.st.kind=DeviceKind::Mouse;
    item.st.percent=83;
    auto json=DiagnosticsJson();
    assert(json.find("SECRET")==std::string::npos);
    assert(json.find("\"kind\":\"mouse\"")!=std::string::npos);
    assert(json.find("83%")==std::string::npos);
    wchar_t target[96];
    swprintf_s(target,L"build\\test-%lu.zip",GetCurrentProcessId());
    assert(SaveDiagnostics(target));
    assert(!SaveDiagnostics(target));
    wprintf(L"%ls\n",target);
}
