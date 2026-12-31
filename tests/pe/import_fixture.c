/* Import fixture: two KERNEL32 imports called through the IAT. */
__declspec(dllimport) void __stdcall Sleep(unsigned long);
__declspec(dllimport) unsigned long __stdcall GetLastError(void);

__declspec(dllexport) void nap(void) { Sleep(5); }
__declspec(dllexport) unsigned long err(void) { return GetLastError(); }
