"""Measure streamed chat or direct completions on the two local Thor ports.

Include answer in the run label for a prefilled reply and long for 512 tokens.
A direct label selects Qwen's thinking-off chat template. Other chat runs use
low reasoning. Streamed reasoning text is counted and discarded.
"""

import concurrent.futures
import json
import pathlib
import re
import sys
import threading
import time

import requests

label = sys.argv[1]
if not re.fullmatch(r"(muse|qwen)[a-zA-Z0-9_-]*", label):
    raise ValueError("Choose a new qwen or muse run label")
qwen = label.startswith("qwen")
base = "http://127.0.0.1:" + ("18002" if qwen else "18003")
model = requests.get(base + "/v1/models", timeout=5).json()["data"][0]["id"]
path = pathlib.Path("runs/" + label + ".jsonl")
path.parent.mkdir(exist_ok=True)
out = path.open("x")


def save(row):
    print(json.dumps(row, ensure_ascii=False), file=out, flush=True)
    print(
        {
            k: (round(v, 3) if isinstance(v, float) else v)
            for k, v in row.items()
            if k not in ["answer", "prompt", "usage"]
        },
        row.get("answer", "")[:90],
        flush=True,
    )


def metrics(
    pattern=r"vllm:spec_decode_num_(drafts|draft_tokens|accepted_tokens)_total\{",
):
    return {
        s.split("{")[0]: float(s.split()[-1])
        for s in requests.get(base + "/metrics").text.splitlines()
        if re.match(pattern, s)
    }


def run(case, prompt, limit=192, barrier=None):
    body = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0,
        "max_tokens": limit,
        "stream": True,
        "stream_options": {"include_usage": True},
        "chat_template_kwargs": (
            {"enable_thinking": False, "reasoning_effort": "off"}
            if qwen and "direct" in label
            else {"reasoning_effort": "low"}
        ),
    }

    raw = False
    if "long" in label:
        if limit == 192:
            limit = 512
        prompt = "Test B. " + prompt
        body["messages"][0]["content"] = prompt
        body["max_tokens"] = limit
    if "answer" in label:
        raw = True
        kw = (
            {"enable_thinking": False, "reasoning_effort": "off"}
            if qwen
            else {"reasoning_effort": "low"}
        )
        tok = requests.post(
            base + "/tokenize",
            json={
                "model": model,
                "messages": body.pop("messages"),
                "add_generation_prompt": True,
                "chat_template_kwargs": kw,
            },
            timeout=20,
        ).json()["tokens"]
        if not qwen:
            tok += requests.post(
                base + "/tokenize",
                json={
                    "model": model,
                    "prompt": " to=user<|message|>",
                    "add_special_tokens": False,
                },
                timeout=20,
            ).json()["tokens"]
        del body["chat_template_kwargs"]
        body.update(prompt=tok, add_special_tokens=False)
    if barrier:
        barrier.wait()
    t = time.perf_counter()
    first = vis = last = finish = usage = None
    answer = ""
    thinking = 0
    done = False
    with requests.post(
        base + ("/v1/completions" if raw else "/v1/chat/completions"),
        json=body,
        stream=True,
        timeout=240,
    ) as r:
        if not r.ok:
            raise RuntimeError(r.text[:800])
        for line in r.iter_lines(chunk_size=1):
            if not line.startswith(b"data:"):
                continue
            stamp = time.perf_counter()
            if line[5:].strip() == b"[DONE]":
                done = True
                break
            data = json.loads(line[5:])
            if "error" in data:
                raise RuntimeError(data["error"])
            if data.get("usage"):
                usage = data["usage"]
            for c in data.get("choices", []):
                d = c.get("delta", {})
                a = c.get("text") or d.get("content") or ""
                h = d.get("reasoning") or d.get("reasoning_content") or ""
                if a or h:
                    first = first or stamp
                    last = stamp
                if a:
                    vis = vis or stamp
                thinking += len(h)
                answer += a
                finish = c.get("finish_reason") or finish
    end = time.perf_counter()
    assert done and usage and first and finish
    n = usage["completion_tokens"]
    row = {
        "t0": t,
        "t1": end,
        "case": case,
        "model": model,
        "prompt": prompt,
        "usage": usage,
        "answer": answer,
        "reasoning_chars": thinking,
        "finish": finish,
        "input": usage["prompt_tokens"],
        "tokens": n,
        "ttft": first - t,
        "visible": vis - t if vis else None,
        "elapsed": end - t,
        "decode": (n - 1) / (last - first) if last > first else None,
        "wall": n / (end - t),
        "chars": len(answer) / (end - t),
    }
    save(row)
    return row


topics = [
    "how a canal lock lifts a barge upstream",
    "how a heat pump warms an apartment in winter",
    "how fiber optic cables carry data between cities",
    "why tides vary along the coast",
    "how a mechanical clock keeps time",
    "how a grain mill turns wheat into flour",
    "how municipal water towers maintain pressure",
]


def essay(i):
    return f"Assignment {i + 1}. Write a 700 word feature for a general audience explaining {topics[i]}. Begin with a concrete example. Include a worked calculation and one common failure mode. Give the article directly."


stations = ["east", "south", "west", "north"]
ledger = "".join(
    f"Row {i:04}: station {stations[i % 4]} recorded {i * 17 % 823} items after the morning inspection.\n"
    for i in range(386)
)
if "reuse" in label:
    # Keep the document first. Change the question at the very end on each turn.
    doc = "Audit file 612. Give just the requested station name and count.\n" + ledger
    pattern = r"vllm:prefix_cache_(hits|queries)_total\{"
    before = metrics(pattern)
    for index, i in enumerate([385, 384, 381, 383, 382]):
        result = run(
            f"lookup{index}",
            doc + f"What are the station and count for row {i:04}?",
            32,
        )
        gold = f"{stations[i % 4]} {i * 17 % 823}"
        save(
            {
                "case": f"check{index}",
                "expected": gold,
                "correct": " ".join(re.findall(r"\w+", result["answer"].lower()))
                == gold,
            }
        )
    time.sleep(6)
    save(
        dict(
            case="prefix",
            **{k: v - before.get(k, 0) for k, v in metrics(pattern).items()},
        )
    )
    sys.exit()

run("warmup", essay(6), 64)
before = metrics()
for i in range(3):
    run("solo" + str(i), essay(i))
run(
    "code",
    "Implement a Python LRU cache from scratch using a dict and a doubly linked list. Include type hints, docstrings and tests. Start with the code.",
)
if "--solo-only" in sys.argv:
    sys.exit()
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    b = threading.Barrier(2)
    rows = list(pool.map(lambda i: run("pair" + str(i), essay(i), 192, b), [3, 4]))
    save(
        {
            "case": "pair_total",
            "wall": sum(x["tokens"] for x in rows)
            / (max(x["t1"] for x in rows) - min(x["t0"] for x in rows)),
        }
    )
prompt = (
    "Ledger audit. Return just the final station name and the final count.\n"
    + ledger
    + "What are the final station and count?"
)
run("ledger", prompt, 128)
run(
    "math",
    "Give only the number. A warehouse has 17 bins containing 24 bolts each. It ships 93 bolts. How many remain?",
    128,
)
time.sleep(6)
save(dict(case="spec", **{k: v - before.get(k, 0) for k, v in metrics().items()}))
