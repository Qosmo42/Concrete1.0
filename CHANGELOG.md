# Changelog

## Unreleased
- Detect audio files whose extensions are followed by trailing spaces or periods.
  Reports retain the exact filename ([#1](https://github.com/PecorinneMirai/sfx-path-check/issues/1)).
- Keep JSON output on root-folder scan errors and preserve exit code `2`
  ([#2](https://github.com/PecorinneMirai/sfx-path-check/issues/2)).

## 0.2.0 — First public release
- Optional relative-path length warnings with a configurable UTF-16 unit budget.
- Reports include the measured units and supplied threshold in text and JSON.
- Added edge-case and CLI tests. The core length checker came from Grok chat;
  ChatGPT integrated it into the existing scanner, adjusted the tests and verified it.
- No audio samples, personal data or private projects included.

## 0.1.0 — Local prototype
- Read-only checks for portable name collisions and incompatible Windows names.
- Relative text/JSON output and synthetic tests.
