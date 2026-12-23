@echo off
setlocal

where zig >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] zig compiler not found in PATH.
    echo Install Zig 0.13.0 or edit this script to use i686-w64-mingw32-gcc.
    exit /b 1
)

echo Building MercsKillCounter.dll...
zig cc -target x86-windows-gnu -O2 -Wall -Wextra -shared -o MercsKillCounter.dll mercs_counter.c -lgdi32 -luser32 -lm
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to build MercsKillCounter.dll
    exit /b 1
)

echo Building MercsLoadout.dll...
zig cc -target x86-windows-gnu -O2 -Wall -Wextra -shared -o MercsLoadout.dll mercs_loadout.c -lgdi32 -luser32 -lm
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to build MercsLoadout.dll
    exit /b 1
)

echo [OK] Build complete: MercsKillCounter.dll, MercsLoadout.dll
exit /b 0
