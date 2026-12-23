/comparisons/codeatlas-vs-codegraph/
CodeAtlas vs CodeGraph
Compare CodeAtlas 0.5.0 and CodeGraph 1.6.7 on the same Memos and Outline changes in Codex.

## Two applications, eight tasks per tool

The CLI was frozen before we chose the projects. The same agent received four sequential requests on each fresh copy, without function names or paths.

| Tool | Total tokens | Excluding cached input | Session time |
| --- | ---: | ---: | ---: |
| CodeAtlas | 372,037 | 29,138 | 105.449 s |
| CodeGraph | 419,430 | 33,823 | 121.065 s |

CodeAtlas used 11.3% fewer total tokens and 12.9% less session time. Both agents passed all eight behavioral checks. On Memos, CodeGraph returned more expected file paths (7 of 9 versus 6). On Outline, CodeAtlas returned 5 of 8 versus 2.

## What to take away

Each pairing ran once. Different cache states, prompts and projects can change these numbers. The [benchmarks](/benchmarks/) include raw measurements and a separate repeat on earlier tasks.
