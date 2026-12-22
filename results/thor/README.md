# Jetson AGX Thor tuning trials

The most repeatable improvement was on long inputs. With a 1,024-token scheduler budget, keeping BF16 copies of selected projections cut the 32,760-token retrieval request from 21.31 to 17.38 seconds. The model loader reported 45.51 GiB instead of 31.55 GiB, and loading took about 32 seconds instead of 16. This is additional memory on top of the mixed MLP configuration. KV remained BF16 throughout.

## Long conversation

One run per configuration on the edited 30B checkpoint, DFlash2 with 15 draft tokens, 64-row Marlin cutoff, 1,024 tokens per step, BF16 prefill, 32 GiB shared KV and four slots. The long test used one slot. The only intended change was packed decode for global attention. Runs took place at different times.

| Attention | Exact synthetic records | First request, 383,399 tokens in | Follow-up, 256 tokens out | Both requests |
|---|---:|---:|---:|---:|
| [FA2](fa2.json) | 4/4 | 511.9 s | 19.34 s | 531.24 s |
| [Packed FA2](packed.json) | 4/4 | 503.9 s | 11.14 s | 515.04 s |
| [FA4](fa4.json) | 4/4 | 271.0 s | 9.27 s | 280.27 s |

The follow-up went from 13.2 to 23.0 output tokens/s (1.74×). The whole exchange saved 16.2 seconds (3.0%). The first request includes generating the answer. The second includes a small additional prompt, with 383,469 total input tokens. The API omitted cache-hit counts. Both answers matched the four lines exactly on review. The follow-up forced 256 tokens for timing only. This test measures lookup in synthetic filler. It says little about reasoning over a large codebase or accuracy at a million tokens.

FA4 halved the first request and decoded at 27.6 tokens/s, 2.1x FA2. vLLM picks FA4 only for compute capability 10.x; the launcher passes `--attention-config.flash_attn_version=4` on Thor unless `FA4=0`. One global layer, kernel only, against a paged BF16 cache:

| Case | FA2 | Packed FA2 | FA4 |
|---|---:|---:|---:|
| Prefill chunk of 1,024 at 32,768 | 12.82 ms | n/a | 4.64 ms |
| Prefill chunk of 1,024 at 131,072 | 51.72 ms | n/a | 18.69 ms |
| Verify of 16 at 32,768 | 1.03 ms | 0.71 ms | 0.22 ms |
| Verify of 16 at 131,072 | 4.06 ms | 1.02 ms | 0.66 ms |

Maximum difference from FA2 was 0.0002. [Short checks with FA4](fa4-canaries.json) passed three times: once on a fresh server after a cold start, twice on the same running server (the second retrieval hit the prefix cache).

Quantized KV does not speed decode once heads are grouped. A Triton kernel with the same grouping took 1.19 ms with BF16 KV, 1.61 ms with FP8 and 4.09 ms with NVFP4 for one request at 131,072 tokens. Grouped verification is compute-bound at about 256 FLOPs per KV byte, so a smaller cache only adds capacity.

Packed decode groups the 16 query heads sharing each KV head, divides the prefix into 32,768-token segments, and merges their attention results with a causal tail. It covers the 13 global layers for the pinned FA2 layout. Sliding-window and draft layers keep their normal path. Contexts through 4,096 tokens retain FA2 outputs. The extra kernels still launch on short requests. An earlier version failed the coding check. The guarded version passed once after the long run. We need repeated short-session measurements before recommending it as a default.

## Short checks

Each series compares launches within that series. The chunk sweep used Marlin on W4A16 layers. The BF16 sweep kept 1,024 tokens per step and changed only those layers' prefill path. Both use the mixed MLP. Times are arithmetic means. Burst throughput divides all output tokens by summed wall time across four simultaneous 256-token outputs per burst.

| Series | Configuration | Runs | Retrieval | Two-turn Claude Code | First burst | Next two | All three |
|---|---|---:|---:|---:|---:|---:|---:|
| Chunk | 2,048 | 4 | 22.49 s | 20.85 s | 138.2 | 118.3 | 124.3 |
| Chunk | 1,024 | 4 | 21.22 s | 20.30 s | 104.1 | 135.3 | 123.0 |
| BF16 | off | 3 | 21.31 s | 20.75 s | 140.3 | 120.4 | 126.4 |
| BF16 | on | 3 | 17.38 s | 18.47 s | 111.3 | 139.4 | 128.6 |

BF16 prefill reduced retrieval latency 18.4% and the small agent task 11.0%. Its first burst lost 20.6%. Across all three bursts the gain was only 1.8%. With packed decode the last two bursts reached 125.1 tokens/s once after the long prompt. Those conditions differ from the fresh starts above.

[Trial data](canaries.json) contains timing and pass flags in order for Exercism dominoes, exact JSON retrieval, ledger arithmetic and a two-edit SQLite ticket inventory task. The latter checked unknown shows, repeated sales, unsold and sold-out shows, sorted results and file scope. The agent received explicit Read/Edit instructions and a shared limit of 12 calls and 4,096 output tokens. Coding answer lengths varied, so comparing their raw speed would conflate different outputs. All four checks passed in each run above, with zero preemptions. These small checks do not establish broad quality parity.

The data also includes a single 4,096-token chunk run and the initial 32 vs 64 row sweep. Both cutoff runs hit the older six-call budget with less prescriptive prompts. Their agent times measure failure. Neither changes the default. The [summary](summary.txt) can be rebuilt with `python3 benchmarks/thor_summary.py`. The short trials are observations from a separate lab harness. The long test and kernel comparison are reproducible below.

## Reproduce the long test

Follow the main installation steps for Thor and the edited model. Run `./prepare.sh thor` again after updating. Prepare the vision overlay before launching. Use a dedicated idle GPU and ample memory. Start each configuration from a fresh server, stopping the first before starting the second.

```bash
MODEL=abl PROFILE=parallel FA4=0 ./muse thor serve
# From a second shell after the server is ready
python3 benchmarks/long_recall.py baseline.json 400000

# After stopping the baseline
MODEL=abl PROFILE=parallel PACKED_DECODE=1 ./muse thor serve
# From a second shell
python3 benchmarks/long_recall.py candidate.json 400000
docker logs muse15-thor 2>&1 | grep 'Muse packed FA2 decode'

# FA4, after stopping the packed server
MODEL=abl PROFILE=parallel ./muse thor serve   # FA4, BF16 prefill and 1,024 chunks are the defaults
python3 benchmarks/long_recall.py fa4.json 400000
docker logs muse15-thor 2>&1 | grep 'FlashAttention version 4'
```

The target controls the number of filler records. Use the reported prompt length for comparisons. The benchmark now requires exactly four matching lines in order and a full follow-up. The public launcher adds layout guards and isolates compiled caches. BF16 initialization uses a separate seeded generator and rejects invalid reference norms and nonfinite errors. The timings above precede that packaging work.

After timing, the following numerical test uses extra GPU memory. Run it only when no other work is running on the device.

```bash
docker exec -i muse15-thor python3 - < benchmarks/check_packed.py
```

The [replay log](replay.txt) lists request count, table width, batches, maximum absolute error and maximum short-context error. Across 330 CUDA graph replays the maximum difference from FA2 was 0.0009765625 at BF16 precision and zero through 4,096 tokens. Cases covered 1–4 requests, padded rows, noncontiguous inputs, partial pages and boundaries through 65,553 tokens. The test compares attention outputs before sampling. Generated text can still change.
