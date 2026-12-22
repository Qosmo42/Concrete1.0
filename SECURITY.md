# Data handling

Use trusted local files, a trusted FFmpeg installation and a private job directory you control. Treat a downloaded job or HTML page as untrusted. Inspect your own outputs before sharing them.

The optional standalone demo embeds both credited excerpts. The default demo references the files in the demo folder. Neither fetches external media. Attribution links open only on request. Private jobs continue to use a separate local WAV, and their HTML contains private caption text. Keep both local unless you have permission to share them.

- Local commands do not initiate network requests. The review page has no analytics or remote assets. It contains the proposed subtitles and a waveform. Audio comes from the local job. A file selected in the browser stays in that tab.
- A job can contain voices, identifiable images, chat messages, a cast list, answers and request receipts. Blind-check WAVs remain sensitive. Exclude all job data from commits, bug reports and shared screenshots.
- The optional `send` command uses a fixed HTTPS destination and requires confirmation of the serialized request. It can incur charges. A digest catches accidental changes. It cannot establish who prepared a folder. Account permissions and the provider's data policy apply independently.
- Keep API keys out of source and shell history. Use an environment variable or secret manager. Revoke exposed credentials through the provider.

## Reporting

Use GitHub's private vulnerability reporting option when enabled. If unavailable, open a minimal issue requesting a private channel without including sensitive details. Never include keys, user content or real jobs. Use synthetic fixtures for ordinary bug reports.
