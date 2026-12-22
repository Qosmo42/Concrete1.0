# Step 4: model calls and generated code of task M2U-B

This solve of M2U-B is the one used for the correction example of task M2U-B in Section V-C of the paper.

## Files

| Path | Content |
|---|---|
| `call_llm.py` | Sends one prompt to an OpenAI-compatible chat completions endpoint with the recorded parameters and extracts the program from the reply. It serves both examples. |
| `model_calls/reqN_*/prompt.md` | Where the prompt of the request is in this repository, with its SHA-256. |
| `model_calls/reqN_*/response_raw.txt` | The model's reply as received, unchanged. |
| `versions/v0`, `v1`, `v2` | The programs of each version, unchanged. |

## Requests

All four requests used temperature 0.1, max_tokens 8192, thinking disabled, a 180 s timeout and one attempt. None of the requests needed a retry. Tokens and durations are those of `api_requests` in `../5_verification/run_record.json`.

| Request | Purpose | Prompt | Prompt / completion / total tokens | Duration | Program written |
|---|---|---|---|---|---|
| req1 | initial converter | `../3_prompt/prompt_converter.txt` | 15497 / 2261 / 17758 | 41.089 s | `versions/v0/converter.py` |
| req2 | initial target server | `../3_prompt/prompt_target_server.txt` | 9121 / 1677 / 10798 | 28.372 s | `versions/v0/storage_server.py` |
| req3 | correction of the target server after v0 | `../5_verification/rounds/v1/correction_prompt_storage_server.txt` | 12670 / 1685 / 14355 | 31.705 s | `versions/v1/storage_server.py` |
| req4 | correction of the converter after v1 | `../5_verification/rounds/v2/correction_prompt_converter.txt` | 21000 / 2121 / 23121 | 40.125 s | `versions/v2/converter.py` |

Total: 58288 prompt tokens, 7744 completion tokens, 66032 tokens.

A version that was not corrected keeps the program of the previous version: `versions/v1/converter.py` is the same file as `versions/v0/converter.py`, and `versions/v2/storage_server.py` is the same file as `versions/v1/storage_server.py`. Why each correction was made is in `../5_verification/rounds/`.

Each program file equals the code extracted from its reply by `extract_code` in `call_llm.py`, byte for byte; `../../check_trace.py` checks this.

The prompt files of req1 and req2 are the prompts as sent. The prompt files of req3 and req4 differ from the prompts as sent only in local file paths inside a quoted traceback; `prompt.md` of these two requests gives both hashes.

## Call the model yourself

```bash
export LLM_BASE_URL=<chat completions URL or base URL> LLM_API_KEY=<key> LLM_MODEL=<model>
python call_llm.py --prompt ../3_prompt/prompt_converter.txt --out my_calls/converter
python call_llm.py --prompt ../3_prompt/prompt_target_server.txt --out my_calls/server
```

Each call writes `request_body.json` (without the key), `response.json`, `response_raw.txt` and the program (`converter.py` or `storage_server.py`) into the folder given by `--out`. `--no-thinking-field` leaves out the `thinking` field for endpoints that do not accept it. A new call gives a new program; to run it, see `../6_run/README.md` (option `--suite`).
