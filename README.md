# CRLF Log Check

Detect and repair the byte signature of repeated Windows newline translation in existing text logs. No dependencies. Requires Python 3.8+.

```sh
python crlf_log_check.py worker.log
python crlf_log_check.py worker.log --repair > worker-clean.log
```

The check reports one-based line numbers and zero-based byte offsets, where a line ends with LF, CRLF or repeated CR followed by LF. Exit codes: 0 clean (or repair succeeded), 1 malformed endings found, 2 unsupported input or read failure. It prints up to 20 locations and a total. Repair writes to stdout, never to the input path. **Redirect to a different file.** To preserve bytes when redirecting on Windows, use cmd.exe or PowerShell 7.4+.

Only a run of multiple CR bytes immediately before LF is collapsed. Genuine blank lines (CRLF CRLF), LF-only lines, bare CR progress updates, and encoding bytes are retained. A real CRLF CRLF pair cannot be distinguished from an unwanted blank line without more information, so the script never deletes it. Intended for ASCII-compatible text logs; the entire file is read into memory. This diagnoses existing bytes, not their origin.

Run the fixtures with `python -m unittest -v`. On Windows the suite also reproduces CR CR LF when a text writer receives text already ending in CRLF.
