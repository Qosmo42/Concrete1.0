# Build on Windows or Linux

> [!IMPORTANT]
> **RTX 50 series (Blackwell, SM120) — use `--backend src`.** The Windows and Linux examples below select this backend for the RTX 5070 Ti optimizations. On other GPUs, use `--backend release` for a shorter build.

Run commands from the project root. The build produces a local executable and Python extension modules. It also needs the Python environment, prepared sources and CUDA libraries at runtime. Keep the checkout and virtual environment together.

## Get the source

```text
git clone https://github.com/snirjhar-colab/glimmer-exl3-cpp.git
cd glimmer-exl3-cpp
```

See [checkpoints](models.md) to select a target and assistant after the weight-free tests.

## Choose a backend

| Feature | Source (`--backend src`) | Release (`--backend release`) |
|---|:---:|:---:|
| Blackwell M16 GEMM kernels | Yes | No |
| CUDA QKV pointer tables | Yes | No |
| Native C++ target loop | Yes | No |
| Native DFlash2 verification | Yes | Yes |
| Native temporal video | Yes | Yes |

The table shows the default native engine with one visible SM120 GPU, a compatible DFlash2 assistant and vision enabled. The C++ target loop runs on eligible verification rounds. Other cases fall back to EXL3.

[dev-gvs](https://github.com/dev-gvs) developed the Blackwell M16 GEMM kernels in [ExLlamaV3 PR #817](https://github.com/turboderp-org/exllamav3/pull/817). The source build fetches [the pinned revision](https://github.com/dev-gvs/exllamav3/commit/7304fe3df2c7d61881d5774115d79545abb439ce). The launcher defaults to `EXL3_REG_M16=1` in source mode. The project provides the CUDA QKV pointer builder and C++ target loop.

The release backend uses the official ExLlamaV3 1.7.5 wheel, avoiding compilation of the upstream extension. Both backends compile the project modules locally, apply the Glimmer video patch and prepare TabbyAPI. Compiling the project modules alone does not enable the three source-only optimizations.

## Requirements

- Windows x64 or Linux x86-64, Git, uv, and a CUDA-capable NVIDIA driver. Use CPython 3.12 on Windows. Linux release mode supports CPython 3.12 or 3.13.
- CUDA Toolkit **12.8** including nvcc and development headers. The instructions install PyTorch **2.10.0+cu128**. The GPU driver alone cannot compile CUDA extensions.
- Windows needs Visual Studio 2022 Build Tools with Desktop development with C++ and the Windows SDK. Linux needs a C++20 compiler, Python development headers and shared libpython for the chosen interpreter.
- For video, install FFmpeg and ffprobe on PATH. The synthetic test also needs the libx264 encoder. Set `GLIMMER_FFMPEG_DIR` to the directory with both programs if needed.
- Use a fresh checkout or a new build directory when changing the PyTorch or Python ABI. Do not mix native libraries from different builds.

The preparer downloads only upstream code and the optional wheel listed in [sources.json](../sources.json). It verifies the downloads and patched files. It does not install checkpoints. Repeat with `--offline` to use cached downloads. Keep generated files under `.work/` private.

## Windows x64 – PowerShell

Open the x64 Native Tools prompt and start PowerShell, or let `build.cmd` find VS 2022 with vswhere. Set `CUDA_PATH` to your CUDA 12.8 installation if multiple toolkits are installed.

```powershell
uv venv --python 3.12 .venv
$py = '.\.venv\Scripts\python.exe'
& "$env:CUDA_PATH\bin\nvcc.exe" --version
uv pip install --python $py torch==2.10.0 --index-url https://download.pytorch.org/whl/cu128
uv pip install --python $py -r requirements-win.txt
$env:TORCH_CUDA_ARCH_LIST = (& $py -c "import torch; print('%d.%d' % torch.cuda.get_device_capability())")
$env:MAX_JOBS = '2'
# RTX 50 series. For the wheel, replace src with release.
& $py -B tools\prepare.py --backend src
.\build.cmd
.\glimmer-exl3-cpp.exe --version
& $py -B tests\native_smoke.py
& $py -B tests\backend_smoke.py
& $py -B tests\video_units.py
```

If the venv lives elsewhere, set `GLIMMER_VENV` to its absolute directory and point `$py` at its Scripts interpreter. The Windows host loads python312.dll from the home in pyvenv.cfg. A Windows CPython 3.13 wheel alone does not change this host requirement.

## Linux x86-64 – Bash

Use a Python installation with its matching development package. For example, when using the distribution's Python on Ubuntu, install `build-essential python3-dev git ffmpeg` alongside the CUDA toolkit and uv. The following example uses the distribution interpreter. Check that it is 3.12 or 3.13 first.

```bash
python3 --version
uv venv --python "$(command -v python3)" .venv
source .venv/bin/activate
export CUDA_HOME=/usr/local/cuda-12.8
export PATH="$CUDA_HOME/bin:$PATH"
nvcc --version
uv pip install --python "$VIRTUAL_ENV/bin/python" torch==2.10.0 --index-url https://download.pytorch.org/whl/cu128
uv pip install --python "$VIRTUAL_ENV/bin/python" -r requirements-linux.txt
export TORCH_CUDA_ARCH_LIST="$(python -c "import torch; print('%d.%d' % torch.cuda.get_device_capability())")"
export MAX_JOBS=2
# RTX 50 series. For the wheel, replace src with release.
python -B tools/prepare.py --backend src
python -B tools/build_linux.py
./glimmer-exl3-cpp --version
python -B tests/native_smoke.py
python -B tests/backend_smoke.py
python -B tests/video_units.py
```

Adjust `CUDA_HOME` for your installation. Linux records the interpreter path at build time. Rebuild after moving the environment, or point `GLIMMER_VENV` to the matching environment before starting the host. If building without a visible GPU, set the architecture manually. T4 uses `7.5` and RTX 5070 Ti uses `12.0`. The CUDA architecture number is independent of the CUDA Toolkit version.

## Full source build and incremental builds

To switch backends, stop the server, rerun the preparation command with the desired `--backend` value, then rerun the normal build command for your platform. Allow substantially more time and RAM for `src`. Use `MAX_JOBS=1` if compilation exhausts RAM. Leave build outputs in place to resume a partial Ninja build. The source and release directories are separate. Preparation selects the active backend through `.work/backend`.

- Windows can rebuild project modules with `.\build.cmd --native-only` when a matching extension is already present.
- Linux supports `python tools/build_linux.py --native-only` to build project components alone and `--backend-only` for the source backend alone. A native-only build can run the synthetic native tests before EXL3 is ready.
- Use the patched source and extension as a matched pair. The development revision changes binding signatures. Do not copy an official release binary into the source tree.

## Verify and diagnose

1. Check `--version` after building. Look for `PR817` for the source backend or `release` for the wheel. This identifies the selected backend. It does not confirm that a specific kernel ran.
2. `tests/native_smoke.py` tests loopback HTTP, CUDA staging, acceptance and cache rollback across a page boundary, plus fused normalization against a PyTorch reference. It requires a CUDA GPU and no weights.
3. `tests/backend_smoke.py` checks the chosen EXL3 binary, Glimmer architecture, native round hook, Tabby request type, EXL3 CUDA RMSNorm and decoded frame order using two synthetic clips. `tests/video_units.py` checks temporal patch layout and pooling on CPU.
4. Follow [running and testing models](usage.md) for inference. A weight-free test cannot demonstrate model fit, token throughput or answer quality.

### Confirm the RTX 50 series optimizations

With one visible SM120 GPU, start the source build with the default native engine and a DFlash2 assistant. Look for `Glimmer native QKV enabled on SM 120.` during startup. Send a text request and look for `NATIVE target rounds` to confirm the C++ target loop ran. For M16 dispatch diagnostics, set `GLIMMER_DISPATCH=1` before launching and check the server's stderr for `DISPATCH` messages during inference.

### Troubleshooting

**Missing Python.h or libpython** — install the development files for the selected interpreter. **Wrong CUDA version** — compare `nvcc --version` with `python -c "import torch; print(torch.version.cuda)"`. **No kernel image** — verify device capability and the architectures supported by the toolkit, PyTorch and EXL3. **Patch or hash mismatch** — verify the checkout and inspect the cached download. Keep verification enabled.
