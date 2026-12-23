# Local model benchmark on Infra/ui

The original run used revision 4b466c7, 363 indexed files and eight questions about code behavior. It used a mix of Russian and English queries. The current [task list](test/tasks.json) uses English throughout, so a new inference run may produce different counts and answers.

## Running the benchmark

Use Node.js 24+, curl, ripgrep and a local checkout of Infra/ui. Run from the CodeAtlas repository root.

```sh
npm ci
npm run models:benchmark
npm run benchmark:inference -- /path/to/Infra/ui
```

The [harness](test/inference.js) uses local Qwen2.5-0.5B-Instruct q8 and its tokenizer. Each variant receives the same questions. The harness creates a temporary index and does not execute the target project's code. The [download script](scripts/models.js) pins model revisions.

## Historical results

| Variant | Input | Output | Total | Code found | Correct answer | Both |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ripgrep with model file selection | 7,549 | 16 | 7,565 | 1/8 | 4/8 | 1/8 |
| Known target file | 2,397 | 8 | 2,405 | 8/8 | 2/8 | 2/8 |
| Hybrid search, fixed context | 2,062 | 8 | 2,070 | 8/8 | 4/8 | 4/8 |
| Hybrid search, adaptive context | 2,014 | 8 | 2,022 | 8/8 | 4/8 | 4/8 |

Adaptive retrieval used **15.9% fewer Qwen tokens** than reading known files and **2.3% fewer** than fixed retrieval. File selection errors inflated the 73.3% difference against ripgrep. File selection alone used 852 input tokens and eight output tokens. In three cases the model selected a correct answer without retrieving the required evidence.

| Task | ripgrep | Known file | Fixed | Adaptive |
| --- | ---: | ---: | ---: | ---: |
| Delete archived notifications | 566 | 468 | 170 | 170 |
| Validate email | 1,373 | 134 | 144 | 134 |
| Input debounce delay | 1,169 | 191 | 181 | 181 |
| File size | 1,117 | 292 | 292 | 292 |
| Subscribe to a WebSocket channel | 340 | 384 | 348 | 348 |
| Paginated notification loading | 365 | 596 | 624 | 586 |
| Scroll to top after navigation | 1,228 | 141 | 122 | 122 |
| Round date to nearest half hour | 1,407 | 199 | 189 | 189 |

## Method and limitations

- Predefined ripgrep patterns produce a sorted list of paths. Qwen sees the question and chooses one file by number without retries. The known-file baseline skips selection.
- CodeAtlas receives the task title alone. Hybrid retrieval uses depth 2 and a 2,000-token cl100k_base budget. Each variant passes at most 1,200 Qwen tokens of source to the model. All eight known files fit.
- Counts include the chat template and one output token per choice. The harness selects the highest-scoring allowed token from the logits. It reuses identical inputs within a task but counts tokens separately for each variant.
- Retrieval requires the target path and two code markers. Each question offers three answers, so guesses can score points. The small sample, limited model accuracy and earlier tuning on these tasks restrict generalization to real editing sessions.
- For one eight-query cycle, multilingual-e5-small processed 40,129 tokens for 1,111 initial vectors and 91 query tokens, excluding padding. SQLite caches unchanged vectors. E5 and Qwen use different tokenizers and have different compute costs. The percentages above cover Qwen only.
- In a separate top-file check, semantic search ranked the target first in four of eight cases. Hybrid search did so in all eight. Keyword search already found the expected snippets, so this sample did not establish an advantage for embeddings over keyword search.
