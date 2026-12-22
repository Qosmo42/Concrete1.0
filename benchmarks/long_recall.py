"""Long-context canary: exact recall at ~400K tokens and decode speed on top of it.

Runs on Thor against the server on 127.0.0.1:18003.
usage: python3 long_recall.py OUT.json [TARGET_TOKENS]
"""

import json
from pathlib import Path
import random
import sys
import time
import urllib.request

URL = "http://127.0.0.1:18003"
MODEL = "muse-glimmer-1.5-30b-abl-nvfp4"
out = Path(sys.argv[1])
if out.exists():
    sys.exit(f"Output already exists: {out}")
target = int(sys.argv[2]) if len(sys.argv) > 2 else 400_000

rng = random.Random(4242)
colours = ["red", "green", "blue", "amber", "violet", "teal", "ochre", "slate"]
needles = {
    "Halcyon": "7Q-4482-ZK",
    "Marrow": "B9-1037-TX",
    "Quillon": "M2-8810-PE",
    "Sorrel": "K5-2264-WD",
}
# About 19 tokens per filler record (measured from the server's prompt count).
records = [
    f"Record {i}: item code {rng.randrange(10**5, 10**6)}, colour {rng.choice(colours)}, shelf {rng.randrange(1, 400)}."
    for i in range(target // 19)
]
for j, (name, code) in enumerate(needles.items()):
    pos = (j * 2 + 1) * len(records) // 8  # 1/8, 3/8, 5/8, 7/8 of the document
    records.insert(pos, f"Vault note: the access key for project {name} is {code}.")
doc = "\n".join(records)
question = (
    "List the access key for each of the projects Halcyon, Marrow, Quillon and Sorrel. "
    "Answer with exactly four lines in the form NAME: KEY and nothing else."
)


def chat(messages, max_tokens, ignore_eos=False):
    body = {
        "model": MODEL,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0,
        "ignore_eos": ignore_eos,
        "chat_template_kwargs": {"reasoning_effort": "low"},
    }
    req = urllib.request.Request(
        URL + "/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    t = time.perf_counter()
    res = json.loads(urllib.request.urlopen(req, timeout=3600).read())
    return res, time.perf_counter() - t


user = {"role": "user", "content": doc + "\n\n" + question}
res, t_first = chat([user], 400)
answer = res["choices"][0]["message"]["content"] or ""
found = {n: (f"{n}: {c}" in answer) for n, c in needles.items()}
# Same prefix, cached: decode 256 tokens on top of the long context.
follow = [
    user,
    {"role": "assistant", "content": answer},
    {
        "role": "user",
        "content": "Now describe, in prose, how such a vault ledger could be organised.",
    },
]
res2, t_decode = chat(follow, 256, ignore_eos=True)
u2 = res2["usage"]
cached = (u2.get("prompt_tokens_details") or {}).get("cached_tokens")
result = {
    "prompt_tokens": res["usage"]["prompt_tokens"],
    "first_request_s": round(t_first, 1),
    "recall": found,
    "passed": answer.strip().splitlines() == [f"{n}: {c}" for n, c in needles.items()]
    and u2["completion_tokens"] == 256,
    "answer": answer[:400],
    "decode_request_s": round(t_decode, 2),
    "decode_tokens": u2["completion_tokens"],
    "decode_prompt_tokens": u2["prompt_tokens"],
    "decode_cached_tokens": cached,
    # Includes the small uncached suffix prefill; cache counts may be unavailable.
    "decode_tps": round(u2["completion_tokens"] / t_decode, 1),
}
with out.open("x") as stream:
    json.dump(result, stream, indent=1)
print(json.dumps(result))
if not result["passed"]:
    sys.exit(1)
