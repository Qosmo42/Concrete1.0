// SPDX-License-Identifier: AGPL-3.0-only
// Native console entry point for the in-process Python scheduler and C++/CUDA core.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <Python.h>
#include <filesystem>
#include <iostream>
#include <vector>
#include <fstream>
#include <string>
#include <stdexcept>
namespace fs = std::filesystem;
template <class T> T symbol(HMODULE h, const char* name) {
    auto f = GetProcAddress(h, name);
    if (!f)
        throw std::runtime_error(name);
    return reinterpret_cast<T>(f);
}
#define API_FN(fn) symbol<decltype(&fn)>(module, #fn)
int wmain(int argc, wchar_t** argv) try {
    wchar_t file[32768];
    DWORD len = GetModuleFileNameW(nullptr, file, 32768);
    if (!len || len == 32768)
        return 2;
    auto root = fs::path(file).parent_path();
    auto override_dir = _wgetenv(L"GLIMMER_VENV");
    auto venv = override_dir ? fs::absolute(override_dir) : root / L".venv";
    auto python = venv / L"Scripts" / L"python.exe";
    std::ifstream config(venv / L"pyvenv.cfg");
    std::string line;
    fs::path home;
    while (std::getline(config, line)) {
        if (line.rfind("home = ", 0) == 0) {
            home = fs::u8path(line.substr(7));
            break;
        }
    }
    if (!home.is_absolute())
        throw std::runtime_error("Check .venv or GLIMMER_VENV (CPython 3.12)");
    auto script = root / L"scripts" / L"serve.py";
    if (!fs::exists(python) || !fs::exists(script))
        throw std::runtime_error("Cannot locate the Glimmer runtime");
    HMODULE module =
        LoadLibraryExW((home / L"python312.dll").c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!module)
        throw std::runtime_error("Cannot load the project CPython 3.12 runtime");
    _wputenv_s(L"GLIMMER_HTTP", L"1");
    _wputenv_s(L"PYTHONUTF8", L"1");
    _wputenv_s(L"PYTHONHOME", L"");
    _wputenv_s(L"PYTHONPATH", L"");
    std::vector<std::wstring> args{python.wstring(), L"-B", L"-u", L"-s", script.wstring()};
    for (int i = 1; i < argc; ++i)
        args.emplace_back(argv[i]);
    std::vector<wchar_t*> raw;
    for (auto& s : args)
        raw.push_back(s.data());
    PyConfig cfg;
    API_FN(PyConfig_InitPythonConfig)(&cfg);
    auto check = [&](PyStatus status) {
        if (API_FN(PyStatus_Exception)(status)) {
            std::string error = status.err_msg ? status.err_msg : "initialization failed";
            API_FN(PyConfig_Clear)(&cfg);
            throw std::runtime_error(error);
        }
    };
    check(API_FN(PyConfig_SetString)(&cfg, &cfg.program_name, python.c_str()));
    check(API_FN(PyConfig_SetString)(&cfg, &cfg.executable, python.c_str()));
    check(API_FN(PyConfig_SetString)(&cfg, &cfg.base_executable, (home / L"python.exe").c_str()));
    check(API_FN(PyConfig_SetArgv)(&cfg, static_cast<Py_ssize_t>(raw.size()), raw.data()));
    check(API_FN(Py_InitializeFromConfig)(&cfg));
    API_FN(PyConfig_Clear)(&cfg);
    return API_FN(Py_RunMain)();
} catch (const std::exception& error) {
    std::cerr << "glimmer-exl3-cpp: " << error.what() << std::endl;
    return 1;
}
