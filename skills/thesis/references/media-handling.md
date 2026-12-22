# media-handling — images and charts in reports

## Rules
- Every image/chart needs a caption (e.g. "Figure 1: …") + source attribution.
- Cite the source of any image, chart, or dataset; don't reuse figures without attribution/permission.
- Prefer original plots from user's own data; for existing figures, note the source.

## Charts and figures
- Generate locally (matplotlib) from real data; label axes, units, legends accurately.
- Plots alone don't establish statistical significance or causal claims.
- Keep data local; no external services without consent.

## Media files (images/video/audio)
- Extract frames/text with `ffmpeg`/`tesseract` as needed; output `.digest.md|.srt|.vtt|.clip-*.mp4` beside source.
- Never overwrite source; report output filename + path.

## PDF export
Ensure images render in final PDF; validate per [`export.md`](export.md).
