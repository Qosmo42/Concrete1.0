# Changelog

## v1.1.0 — 2026-12-21

- Added automatic macOS, Linux and Windows builds for x86-64 and ARM64, with tests on all three operating systems.
- Added optional metadata prompts and a separate [TXT companion specification](TXT.md) with WAV import and export.
- Added `go run .` with an interactive file prompt, automatic output names and a first-run guide.
- Added two-way WAV conversion to the Go example using TapeDeck 99's renderer and recovery logic.
- Linked to [TapeDeck 99](https://m45software.com/TapeDeck99/) for free browser conversion.
- The .99tape v1 binary specification and field registry are unchanged.

## v1.0.0 — 2026-12-21

- Defined the `99TP` signature and fixed 64-byte header.
- Assigned payload types, hardware summary bits and metadata record ranges.
- Added compatibility evidence, preservation notes and relationships between files.
- Included valid and invalid test vectors and a Go reader, writer and command-line example.
