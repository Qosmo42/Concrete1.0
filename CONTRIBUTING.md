# Contributing

Issues and pull requests are welcome.

## Development

1. Create a virtual environment and install the dependencies:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   ```

   On Linux or macOS, activate with `source .venv/bin/activate` instead.

2. Before opening a pull request, at least run the syntax check:

   ```powershell
   python -m compileall -q src
   ```

3. Keep the runtime and training entry points working from the repository root (`python -m src.testing.main ...` and `python -m src.training...`).

## Reporting Issues

Please include:

- the Python and PyTorch versions;
- whether the issue is in `src/training` or `src/testing`;
- the exact command used;
- relevant log output and, when possible, a minimal reproduction.

## Pull Requests

- Keep changes focused.
- Update the relevant README or the alignment report when behavior changes.
- Do not commit flight records, generated datasets, or local caches.
