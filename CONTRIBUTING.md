# Contributing

Glimmer EXL3 C++ focuses on single-GPU CUDA inference for Muse Glimmer 1.5, native video and DFlash2. Improvements to memory use, verified decoding, video correctness and reproducibility are welcome.

## Before opening a pull request

1. Follow the [build guide](docs/build.md) in a fresh checkout. Keep generated runtime files in `.work/`.
2. Change the smallest relevant component. Put new Tabby modules in `overlay/`. Keep changes to existing upstream files as unified diffs under `patches/` and update the corresponding verified hashes in `sources.json`.
3. Add a regression test that can reproduce the issue. Prefer tiny generated fixtures. For performance changes, record the baseline and candidate using identical settings and prompts.
4. Explain the behavior you verified and any hardware or software combinations you could not test.

## Checks

Use Python 3.12 or 3.13 and run these commands from the root. The formatter versions match the automated checks.

```text
uvx --from ruff==0.14.14 ruff check scripts tools tests overlay native/setup.py
uvx --from ruff==0.14.14 ruff format --check scripts tools tests overlay native/setup.py
```

Use clang-format 20.1.8 with the repository's `.clang-format` for C++ and CUDA. Keep upstream patch context and license texts intact. After preparing the sources, run `python -B tests/video_units.py` for layout changes. For native code, run the GPU checks in [the build guide](docs/build.md). Run `python -B tests/smoke.py` against a fresh server for inference changes.

## Performance reports

Include OS, GPU model and dedicated memory, driver, Python, Torch, CUDA, backend, quantization, context, prefill chunk, draft length, vision residency and cache state. Separate prompt processing from decoding. Give warm and cold measurements where relevant. Include checks for token correctness, rollback and ordering. Keep clips, account details, private prompts, API keys and raw logs out of issues and pull requests.

## Licensing

Submit original contributions under [AGPL-3.0-only](LICENSE). Retain attribution and licensing for third-party material and document its origin in [the source inventory](docs/sources.md). Do not submit weights or material you lack permission to redistribute.
