# FinalKit

[简体中文](README.md) · v0.5.0 public beta

FinalKit helps university students revise one course at a time. Give your AI assistant the slides, exam scope and exercises. Start with answers you can write from memory, then practise and correct mistakes by chapter.

## Quick start

1. Download the [universal instructions](https://github.com/Morris233/FinalKit/releases/download/v0.5.0/finalkit-instructions-v0.5.0.zip) from the [v0.5.0 release](https://github.com/Morris233/FinalKit/releases/tag/v0.5.0). Unpack and paste all of `FinalKit.txt` into a fresh chat. For native skill hosts choose the [skill archive](https://github.com/Morris233/FinalKit/releases/download/v0.5.0/finalkit-skill-v0.5.0.zip).
2. Upload redacted course materials or paste excerpts. For batches say “I’m still uploading.”
3. Try this request.

> My closed-book management exam is the day after tomorrow. I’m aiming for 75. The lecturer highlighted chapters 2 and 4. Expect definitions, short answers and cases. I uploaded slides, board notes and last year's paper. Give me a guide I can memorize and some exercises with answers at the end.

Or ask for “Chapter 4 flashcards”, “Just the open-book index” or “Let me try first and hold back the answers.”

## Inputs and outputs

Provide slides, PDF, Word, textbook details, board photos, handwriting, maps, message screenshots, past papers, homework, quizzes or text. Image reading, browsing and attachment support vary. Convert legacy PPT or DOC locally to modern Office or PDF. Supply clear screenshots for scans and complex formulas.

One guide combines essential answers, a brief study order, chapters, distinctions, practice and explanations. Export all, a chapter or one feature as Markdown, DOCX, PDF, HTML or TXT. Copyable text is the fallback.

## Features

- Sprint, regular and advanced modes. Priorities use teacher direction, independent repetition, past papers, assessed practice and textbook or syllabus emphasis. Grades S/A/B/C and scores out of 100 indicate study order only.
- Combine humanities and education, economics and management, math, computing, engineering, medical coursework and political theory by chapter.
- Request feedback, retries, spaced recall, maps, comparisons, answer frames, formula sheets, a final 30-minute review or open-book lookup. Supply weights and school rules to estimate a minimum paper mark.

## Installation and platforms

Ordinary use needs no Python setup, separate FinalKit account or API key. In Codex place the whole `finalkit/` folder under `.agents/skills/` and invoke `$finalkit`. ChatGPT and Claude.ai skill access depends on permissions. Gemini and DeepSeek can use the universal instructions. See [platform steps, official references and test status](adapters/README.en.md).

Start with [SKILL.md](skills/finalkit/SKILL.md). Run `python tools/package.py` at the project root to build both archives, the plain instructions and ZIP checksums. See [local commands](tools/README.en.md).

## Examples

- [Management input](examples/management/input.md) → [complete expected guide](examples/management/expected.md) in Chinese. Two extra textbook steps remain separate from the three required steps. [English walkthrough](examples/management/English.md).
- [Calculus and a variation](examples/math.md). Check applicability before using L'Hôpital's rule.

## Limits

No exam predictions, full mock papers, multi-course planning, lecture scraping or transcription. Check important formulas and citations against originals. Progress lives in the current conversation. No reminders are created. See [validation notes](tests/RESULTS.md).

## Privacy

Remove names, student IDs and chat identifiers. Hosts may retain inputs and files. See [privacy](PRIVACY.md).

## Related project

[StudentWrite](https://github.com/Morris233/student-write) helps organize arguments and edit coursework. FinalKit focuses on revision and practice feedback.

## Contributing and license

Fictional cases and subject improvements are welcome. See [contributing](CONTRIBUTING.md), [changelog](CHANGELOG.md) and the [MIT license](LICENSE).
