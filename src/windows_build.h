#pragma once
#include <windows.h>
inline DWORD WindowsBuild() {
    static const DWORD build = []() -> DWORD {
        OSVERSIONINFOW v{sizeof(v)};
        auto get = reinterpret_cast<LONG (WINAPI*)(OSVERSIONINFOW*)>(
            GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion"));
        return get && get(&v) == 0 ? v.dwBuildNumber : 0;
    }();
    return build;
}
constexpr bool ClassicLightHover(DWORD build, bool light) {
    return light && build >= 10240 && build < 22000;
}
