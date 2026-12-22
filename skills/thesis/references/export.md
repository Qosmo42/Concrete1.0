# export — build and validate PDF/DOCX

Toolchain, build commands, validation for the final report.

## Tools
- `pandoc`: markdown → DOCX/PDF
- `xelatex` (TeX Live): PDF engine
- Vietnamese fonts: `ttf-dejavu`, `liberation-serif` (Times New Roman, Arial, DejaVu Sans)

Install (Arch): `sudo pacman -S pandoc tectonic ttf-dejavu liberation-serif`; full TeX Live if template needs it: `sudo pacman -S texlive-most`. Verify: `pandoc --version`, `xelatex --version`.

## Build
```bash
pandoc <file>.report.md -o <file>.pdf --standalone --pdf-engine=xelatex
```
Use pandoc + xelatex, not weasyprint.

## Validation
1. Page count matches agreed target (if any): `pdfinfo <file>.pdf`.
2. `pdftotext <file>.pdf -` gives non-empty correct text (no garbled Vietnamese diacritics).
3. Vietnamese tone marks render correctly.
4. Headings, tables, figures, references in right order; no broken links.
5. Every in-text citation matches a reference entry and vice versa.
6. All images/charts render, legible, with captions + sources.

Any failure: fix source `.report.md`, rebuild. Verify Vietnamese fonts installed: `sudo pacman -S ttf-dejavu liberation-serif`.

## DOCX
Use `pandoc` or `libreoffice --headless --convert-to pdf`; validate similarly. If a university template requires a specific LaTeX class/style, follow template instructions and keep it local to the project.
