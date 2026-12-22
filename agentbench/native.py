"""Route isolated CLI sessions to the same Chat Completions backends as Pi."""

import json
import time
import uuid

from aiohttp import web

BIN = (
    "/opt/native/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/bin/codex"
)


def config(home, agent, model, base):
    if agent == "codex":
        path = home / ".codex"
        path.mkdir()
        (path / "config.toml").write_text(f'''model = "{model}"
model_provider = "thor"
model_context_window = 409600
check_for_update_on_startup = false
[features]
multi_agent = false
[model_providers.thor]
name = "Thor"
base_url = "{base}"
wire_api = "responses"
requires_openai_auth = false
request_max_retries = 0
stream_max_retries = 0
supports_websockets = false
''')
        return ["-e", "CODEX_HOME=/home/runner/.codex"]
    return [
        v
        for env in [
            "CLAUDE_CONFIG_DIR=/home/runner/.claude",
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1",
            "DISABLE_AUTOUPDATER=1",
            "DISABLE_TELEMETRY=1",
            "ANTHROPIC_BASE_URL=" + base.removesuffix("/v1"),
            "ANTHROPIC_AUTH_TOKEN=local",
            "ANTHROPIC_MODEL=" + model,
            "ANTHROPIC_DEFAULT_HAIKU_MODEL=" + model,
            "ANTHROPIC_DEFAULT_SONNET_MODEL=" + model,
            "ANTHROPIC_DEFAULT_OPUS_MODEL=" + model,
            "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=1",
            "ENABLE_TOOL_SEARCH=false",
            "MAX_THINKING_TOKENS=0",
        ]
        for v in ["-e", env]
    ]


def command(agent, model, turn, prompt):
    if agent == "codex":
        cmd = [BIN, "exec"]
        if turn > 1:
            cmd.extend(["resume", "--last"])
        return cmd + [
            "--json",
            "--dangerously-bypass-approvals-and-sandbox",
            "--model",
            model,
            prompt,
        ]
    cmd = [
        "/opt/native/.bin/claude",
        "--print",
        "--output-format",
        "stream-json",
        "--verbose",
        "--model",
        model,
        "--dangerously-skip-permissions",
        "--disallowedTools",
        "Agent",
        "Task",
        "WebSearch",
        "WebFetch",
        "--strict-mcp-config",
    ]
    if turn > 1:
        cmd.append("--continue")
    return cmd + [prompt]


def text_of(data):
    if isinstance(data, str):
        return data
    return "\n".join(part["text"] for part in (data or []) if "text" in part)


def tool_call(cid, name, args):
    return {
        "id": cid,
        "type": "function",
        "function": {
            "name": name,
            "arguments": args if isinstance(args, str) else json.dumps(args),
        },
    }


def convert(data, agent):
    tools = []
    custom = set()
    for tool in data.get("tools", []):
        if tool.get("type") == "custom":
            custom.add(tool["name"])
            params = {
                "type": "object",
                "properties": {
                    "input": {
                        "type": "string",
                        "description": "The full raw tool input as text.",
                    }
                },
                "required": ["input"],
            }
        elif (
            tool.get("type", "function") in ("function", "custom_client_tool")
            or "input_schema" in tool
        ):
            params = tool.get(
                "parameters",
                tool.get("input_schema", {"type": "object", "properties": {}}),
            )
        else:
            continue
        tools.append(
            {
                "type": "function",
                "function": {
                    "name": tool["name"],
                    "description": tool.get("description", ""),
                    "parameters": params,
                },
            }
        )
    messages = []
    system = [text_of(data.get("system") or data.get("instructions"))]
    if agent == "codex":
        for part in data["input"]:
            kind = part.get("type", "message")
            if kind == "message":
                role = part["role"]
                content = text_of(part["content"])
                if role in ("system", "developer"):
                    system.append(content)
                elif content:
                    messages.append({"role": role, "content": content})
            elif kind in ("function_call", "custom_tool_call"):
                args = (
                    part["arguments"]
                    if kind == "function_call"
                    else {"input": part["input"]}
                )
                call = tool_call(part["call_id"], part["name"], args)
                if messages and messages[-1]["role"] == "assistant":
                    messages[-1].setdefault("tool_calls", []).append(call)
                else:
                    messages.append(
                        {"role": "assistant", "content": "", "tool_calls": [call]}
                    )
            elif kind in ("function_call_output", "custom_tool_call_output"):
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": part["call_id"],
                        "content": text_of(part["output"]),
                    }
                )
    else:
        for turn in data["messages"]:
            parts = turn["content"]
            if isinstance(parts, str):
                parts = [{"type": "text", "text": parts}]
            for part in parts:
                if part["type"] == "tool_result":
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": part["tool_use_id"],
                            "content": text_of(part.get("content")),
                        }
                    )
            message = {"role": turn["role"], "content": text_of(parts)}
            tc = [
                tool_call(p["id"], p["name"], p["input"])
                for p in parts
                if p["type"] == "tool_use"
            ]
            if tc:
                message["tool_calls"] = tc
            if message["content"] or tc:
                messages.append(message)
    if any(system):
        messages.insert(
            0, {"role": "system", "content": "\n\n".join(filter(None, system))}
        )
    body = {"messages": messages, "stream": False}
    if tools:
        body["tools"] = tools
    return body, custom


def events_codex(model, msg, usage, custom):
    response = {
        "id": "resp_" + uuid.uuid4().hex,
        "object": "response",
        "created_at": int(time.time()),
        "model": model,
        "status": "in_progress",
        "output": [],
    }
    yield {"type": "response.created", "response": response.copy()}
    items = []
    if msg.get("content"):
        items.append(
            {
                "type": "message",
                "id": "msg_" + uuid.uuid4().hex,
                "status": "completed",
                "role": "assistant",
                "content": [
                    {"type": "output_text", "annotations": [], "text": msg["content"]}
                ],
            }
        )
    for tc in msg.get("tool_calls") or []:
        f = tc["function"]
        item = {
            "type": "function_call",
            "id": "fc_" + uuid.uuid4().hex,
            "call_id": tc["id"],
            "name": f["name"],
            "status": "completed",
            "arguments": f["arguments"],
        }
        if f["name"] in custom:
            item["type"] = "custom_tool_call"
            raw = item.pop("arguments")
            try:
                item["input"] = json.loads(raw)["input"]
            except (KeyError, ValueError, TypeError):
                item["input"] = raw
        items.append(item)
    for i, item in enumerate(items):
        key = {
            "message": "content",
            "custom_tool_call": "input",
            "function_call": "arguments",
        }[item["type"]]
        yield {
            "type": "response.output_item.added",
            "output_index": i,
            "item": {
                **item,
                key: [] if key == "content" else "",
                "status": "in_progress",
            },
        }
        if key == "content":
            yield {
                "type": "response.output_text.delta",
                "item_id": item["id"],
                "output_index": i,
                "content_index": 0,
                "delta": msg["content"],
            }
        yield {"type": "response.output_item.done", "output_index": i, "item": item}
    response.update(
        output=items,
        status="completed",
        usage={
            "input_tokens": usage["prompt_tokens"],
            "output_tokens": usage["completion_tokens"],
            "total_tokens": usage["total_tokens"],
        },
    )
    yield {"type": "response.completed", "response": response}


def events_claude(model, msg, usage, finish):
    block = []
    if msg.get("content"):
        block.append({"type": "text", "text": msg["content"]})
    for tc in msg.get("tool_calls") or []:
        f = tc["function"]
        try:
            args = json.loads(f["arguments"])
        except (ValueError, TypeError):
            args = {}
        block.append(
            {"type": "tool_use", "id": tc["id"], "name": f["name"], "input": args}
        )
    reason = (
        "tool_use"
        if msg.get("tool_calls")
        else "max_tokens"
        if finish == "length"
        else "end_turn"
    )
    message = {
        "type": "message",
        "id": "msg_" + uuid.uuid4().hex,
        "role": "assistant",
        "model": model,
        "content": [],
        "stop_reason": None,
        "stop_sequence": None,
        "usage": {"input_tokens": usage["prompt_tokens"], "output_tokens": 0},
    }
    yield {"type": "message_start", "message": message}
    for i, part in enumerate(block):
        if part["type"] == "text":
            blank = {**part, "text": ""}
            d = {"type": "text_delta", "text": part["text"]}
        else:
            blank = {**part, "input": {}}
            d = {"type": "input_json_delta", "partial_json": json.dumps(part["input"])}
        yield {"type": "content_block_start", "index": i, "content_block": blank}
        yield {"type": "content_block_delta", "index": i, "delta": d}
        yield {"type": "content_block_stop", "index": i}
    yield {
        "type": "message_delta",
        "delta": {"stop_reason": reason, "stop_sequence": None},
        "usage": {"output_tokens": usage["completion_tokens"]},
    }
    yield {"type": "message_stop"}


def reply(data, raw, agent, custom):
    choice = raw["choices"][0]
    msg = choice["message"]
    args = data["model"], msg, raw["usage"]
    if agent == "codex":
        events = list(events_codex(*args, custom))
        if not data.get("stream"):
            return web.json_response(events[-1]["response"])
    else:
        events = list(events_claude(*args, choice["finish_reason"]))
        if not data.get("stream"):
            m = events[0]["message"]
            for ev in events:
                if ev["type"] == "content_block_delta":
                    block = events[ev["index"] * 3 + 1]["content_block"]
                    if block["type"] == "text":
                        block["text"] = ev["delta"]["text"]
                    else:
                        block["input"] = json.loads(ev["delta"]["partial_json"])
                    m["content"].append(block)
            m.update(events[-2]["delta"])
            m["usage"].update(events[-2]["usage"])
            return web.json_response(m)
    body = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)
    return web.Response(text=body, content_type="text/event-stream")
