// SPDX-License-Identifier: AGPL-3.0-only
// Embed the same Python ABI used by the native modules at build time.
#include <Python.h>
#include <filesystem>
#include <cstdlib>
#include <vector>
#include <iostream>
#include <string>
namespace fs = std::filesystem;

int main(int argc, char** argv) try {
    const auto root = fs::read_symlink("/proc/self/exe").parent_path();
    const auto script = root / "scripts" / "serve.py";
    const auto override_dir = std::getenv("GLIMMER_VENV");
    const auto py =
        override_dir ? fs::absolute(override_dir) / "bin" / "python" : fs::path(GLIMMER_PYTHON);
    if (!fs::is_regular_file(script) || !fs::is_regular_file(py))
        throw std::runtime_error("Check the build directory and GLIMMER_VENV");
    unsetenv("PYTHONHOME");
    unsetenv("PYTHONPATH");
    setenv("PYTHONUTF8", "1", 1);
    std::vector<std::string> args{py.string(), "-B", "-u", "-s", script.string()};
    for (int i = 1; i < argc; ++i)
        args.emplace_back(argv[i]);
    std::vector<char*> raw;
    for (auto& arg : args)
        raw.push_back(arg.data());
    int count = static_cast<int>(raw.size());
    raw.push_back(nullptr);
    return Py_BytesMain(count, raw.data());
} catch (const std::exception& e) {
    std::cerr << "glimmer-exl3-cpp: " << e.what() << std::endl;
    return 1;
}
