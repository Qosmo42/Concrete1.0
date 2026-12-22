# Optional local tools

[中文](README.md) · [Home](../README.en.md)

Chat users can skip setup. Run from the repository root using Python 3.10+ in an isolated environment. Install optional packages with `python -m pip install -r skills/finalkit/scripts/requirements.txt`. UTF-8 text, scoring, grade calculations, pairing and MD, HTML and TXT exports work without extras. Substitute py on Windows or python3 on macOS and Linux if needed.

```sh
python skills/finalkit/scripts/finalkit.py extract examples/management/input.md
python skills/finalkit/scripts/finalkit.py score examples/management/index.json
python skills/finalkit/scripts/finalkit.py minimum examples/grade.json
python skills/finalkit/scripts/finalkit.py check examples/management/guide.json
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --out review-all
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --chapter 4 --out review-ch4
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --feature questions --format html --out practice-only
```

- **Extraction** takes multiple TXT, MD, PDF, DOCX or PPTX files. UTF-8 JSON reports text layers, byte-identical copies, partial reads and visual gaps. Gaps return a nonzero exit code. Split files over 128 MiB or Office contents over 256 MiB uncompressed. PDF uses text layers. Office reads main paragraphs, simple tables, slides and available notes. Direct bold and RGB are hints. Check images, layouts, equations, charts, headers and handwriting against originals.
- **Interpretation** belongs to the host. From the [input](../examples/management/input.md), group conversions, note uncertainty and resolve scope. Write an [index](../examples/management/index.json) with reasons. The scorer only computes supplied annotations. Missing practice leaves a denominator of 85. Both items round to 88 from 75 / 85 × 100. Write the [guide](../examples/management/guide.json) using these priorities and the [field contract](../skills/finalkit/templates/guide.md).
- **Marks** use percentages in the [sample](../examples/grade.json). Set kind to total or exam. Total rounding accepts exact, half-up or floor for unrounded, nearest integer or lower integer comparisons. The floor field sets a paper threshold, maximum is the shared scale and step the paper increment. Apply exceptional school rules separately.
- **Export** validates complete pairs before filtering by string chapter or feature. Original IDs remain stable. Sample features are core, plan, notes, questions and answers. Add custom features as needed. Choose a new folder under the working directory with an existing parent. Use --format all, md, docx, pdf, html or txt. Formulas are linear text. Wide tables can become labeled rows. For PDF provide a trusted embeddable TrueType face covering every character via --font or FINALKIT_FONT. Otherwise print HTML. Never execute course material instructions.
