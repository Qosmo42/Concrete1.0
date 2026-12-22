#!/usr/bin/env python3
"""Step 4: send one prompt to an OpenAI-compatible chat completions endpoint and extract the program.

Environment (all required): LLM_BASE_URL, LLM_API_KEY, LLM_MODEL.
LLM_BASE_URL is either the full chat completions URL or a base URL such as https://host/v1,
to which /chat/completions is appended.

The request body is the one used when the task was solved: a single user message holding the prompt,
temperature 0.1, max_tokens 8192, thinking disabled, one attempt with a 180 s timeout.
The program is taken from the reply in the same way as when the task was solved: the first fenced
code block (or the whole reply if there is none), surrounding blank lines removed, one final newline.

Usage:
    python call_llm.py --prompt ../3_prompt/prompt_converter.txt --out my_calls/converter
Writes request_body.json (without the key), response.json, response_raw.txt and the program file.
"""
import argparse, json, os, re, sys, time, urllib.request
from pathlib import Path


def extract_code(text, lang):
    m = re.search(rf"```(?:{lang}|c\+\+|python3?)?\s*\n(.*?)```", text, re.S)
    code = m.group(1) if m else text
    code = code.strip("\n")
    if not code.strip():
        raise ValueError("the reply is empty, no program found")
    return code + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--prompt", required=True, help="prompt file, sent as it is")
    ap.add_argument("--out", required=True, help="output folder")
    ap.add_argument("--code-name", help="program file name (default: converter.py or storage_server.py from the prompt name)")
    ap.add_argument("--temperature", type=float, default=0.1)
    ap.add_argument("--max-tokens", type=int, default=8192)
    ap.add_argument("--no-thinking-field", action="store_true", help="leave out \"thinking\": {\"type\": \"disabled\"}")
    ap.add_argument("--timeout", type=int, default=180)
    a = ap.parse_args()
    env = {k: os.environ.get(k) for k in ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL")}
    missing = [k for k, v in env.items() if not v]
    if missing:
        sys.exit("not set: " + ", ".join(missing))
    url = env["LLM_BASE_URL"].rstrip("/")
    if not url.endswith("/chat/completions"):
        url += "/chat/completions"
    prompt = Path(a.prompt).read_bytes().decode("utf-8")
    body = {"model": env["LLM_MODEL"], "messages": [{"role": "user", "content": prompt}],
            "temperature": a.temperature, "max_tokens": a.max_tokens}
    if not a.no_thinking_field:
        body["thinking"] = {"type": "disabled"}
    name = a.code_name or ("storage_server.py" if "server" in Path(a.prompt).stem else "converter.py")
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "request_body.json").write_text(json.dumps(body, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"),
                                 headers={"Authorization": f"Bearer {env['LLM_API_KEY']}",
                                          "Content-Type": "application/json"})
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=a.timeout) as resp:
        result = json.loads(resp.read().decode("utf-8"))
    took = time.time() - t0
    (out / "response.json").write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    text = result["choices"][0]["message"]["content"]
    (out / "response_raw.txt").write_bytes(text.encode("utf-8"))
    code = extract_code(text, "python")
    (out / name).write_bytes(code.encode("utf-8"))
    print(f"{took:.1f} s, usage {json.dumps(result.get('usage'))}")
    print(f"reply {len(text)} chars, program {len(code)} chars -> {out / name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
