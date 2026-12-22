# Line Endings Sandbox

A disposable GitHub workflow sandbox for a Python utility that detects carriage returns in files.

```bash
python3 linecheck.py path/to/file.txt
python3 -m unittest -v
```

Exit codes are 0 for no carriage returns, 1 when found, and 2 for input errors.

Use `python3 linecheck.py --details path/to/file.txt` for separate LF, CRLF, and bare CR counts.
