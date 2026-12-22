"""Verify native Messages tool use with an offline tool and a follow-up."""

import json
import os
import urllib.request

base = "http://127.0.0.1:" + os.environ.get("PORT", "18003")
model = json.load(urllib.request.urlopen(base + "/v1/models", timeout=15))["data"][0]
print(model["id"], model["max_model_len"])
messages = [
    {
        "role": "user",
        "content": "Call lookup with item 47, then repeat only the tool result.",
    }
]
tool = {
    "name": "lookup",
    "description": "Look up an item by number.",
    "input_schema": {
        "type": "object",
        "properties": {"item": {"type": "integer"}},
        "required": ["item"],
    },
}


def ask():
    body = {
        "model": model["id"],
        "messages": messages,
        "tools": [tool],
        "max_tokens": 1024,
        "temperature": 0,
        "chat_template_kwargs": {"reasoning_effort": "low"},
    }
    req = urllib.request.Request(
        base + "/v1/messages",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "anthropic-version": "2023-06-01"},
    )
    return json.load(urllib.request.urlopen(req, timeout=300))["content"]


parts = ask()
calls = [p for p in parts if p["type"] == "tool_use"]
if len(calls) != 1 or calls[0]["name"] != "lookup" or calls[0]["input"] != {"item": 47}:
    raise RuntimeError("Model did not request the expected item")
messages.append({"role": "assistant", "content": calls})
receipt = "KESTREL-825"
messages.append(
    {
        "role": "user",
        "content": [
            {"type": "tool_result", "tool_use_id": calls[0]["id"], "content": receipt}
        ],
    }
)
if "".join(p["text"] for p in ask() if p["type"] == "text").strip() != receipt:
    raise RuntimeError("Model did not return the receipt")
print("PASS: lookup(47) and receipt")
