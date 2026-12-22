# Changelog

## Unreleased

- Compare two subtitle tracks against the same recording. Hide the picture and text for a blind replay. Track A stays intact while you edit and export B.
- Replace the generated tones with credited human voices. The offline demo includes a short film scene and eight seconds of Apollo 13 audio in a portable HTML file.
- Use `demo --english` or switch languages inside the editor. The translation target remains Simplified Chinese.

## 0.4.0

- Install the `cue-direct` command or run the checkout directly. The synthetic demo works offline with Python alone.
- Review and edit Chinese subtitles in a local browser. Export SRT, WebVTT or corrected JSON. Nonzero offsets produce a second pair of source-clock subtitle files.
- Inspect candidate names and quantities in a separate blind listening page. The new reading prompt groups short fragments and preserves changes of mind.
- Derive picture slots from the audio clock, retain display aspect ratio, and handle late or short video tracks. Reject invisible lines and ambiguous formatting.
- Stage local output as a complete directory. Use `recover` to export an existing completed response after an interruption.

**Upgrade note.** The two previous confirmation flags are retired. Use `inspect` to review the exact request and `--confirm-request-sha256` for the optional paid operation. Existing 0.3 jobs can still be inspected locally. The original `python cue_direct.py` entry point remains in source distributions.

## 0.3.0

Added picture sheets, a reading prompt and selective WAV exports.

## 0.2.0

Added public name hints and overlapping-speech guidance.

## 0.1.0

Introduced direct audio preparation, structured caption import, SRT comparison and guarded optional requests.
