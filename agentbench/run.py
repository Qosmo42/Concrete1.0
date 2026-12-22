"""Time complete coding sessions in network-isolated containers."""

import asyncio
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import native
from aiohttp import ClientSession, ClientTimeout, TCPConnector, web

root = Path(__file__).resolve().parent
label, agent = sys.argv[1:3]
assert label in ("qwen", "stock", "abl", "marlin") and agent in (
    "pi",
    "freehand",
    "codex",
    "claude",
)
translated = agent in ("claude", "codex")
temperature = float(os.environ.get("BENCH_TEMPERATURE", "0"))
port = int(os.getenv("BENCH_PORT", "18002" if label == "qwen" else "18003"))
url = f"http://127.0.0.1:{port}"
base = "http://127.0.0.1:18000/v1"
tag = os.environ.get("BENCH_TAG") or f"{label}-{agent}"
# A suite directory holds base/ (starting files) and tasks.json (user turns).
suite = Path(os.environ.get("BENCH_SUITE", root / "suites/boxoffice"))
turn_timeout = float(os.environ.get("BENCH_TURN_TIMEOUT", "420"))
out = Path(os.getenv("RESULTS_DIR", str(root / "results"))).resolve() / tag
bounded = "--bounded" in sys.argv[3:]
out.mkdir(parents=True)
work = out / "work"
shutil.copytree(suite / "base", work)
home = out / "home"
(home / ".pi/agent").mkdir(parents=True)
tasks = json.loads((suite / "tasks.json").read_text())
name = "bench-" + re.sub(r"[^a-zA-Z0-9_.-]", "-", tag)
calls = []
times = []
interruptions = []
turn = 0


def log(data):
    with (out / "events.jsonl").open("a") as f:
        print(json.dumps(data), file=f)
    print(json.dumps(data)[:320], flush=True)


async def relay(req):
    endpoint = {"claude": "/v1/messages", "codex": "/v1/responses"}.get(
        agent, "/v1/chat/completions"
    )
    if req.path != endpoint or req.method != "POST":
        log({"unexpected": req.path})
        raise web.HTTPNotFound()
    payload = await req.json()
    if translated:
        original = payload
        payload, custom = native.convert(original, agent)
        if not calls:
            log(
                {
                    "protocol": agent,
                    "tools": [t["function"]["name"] for t in payload.get("tools", [])],
                    "custom": sorted(custom),
                }
            )
    limit = 25 if bounded else 75
    used = sum(r["turn"] == turn for r in calls) if bounded else len(calls)
    if used >= limit:
        log({"limit": "request budget", "requests": len(calls)})
        raise web.HTTPBadRequest(text="session request budget")
    payload.update(
        model=model,
        temperature=temperature,
        max_tokens=8192,
        chat_template_kwargs={"enable_thinking": False, "reasoning_effort": "off"}
        if label == "qwen"
        else {"reasoning_effort": "low"},
    )
    for key in [
        "max_completion_tokens",
        "reasoning_effort",
        "store",
        "prompt_cache_key",
        "stream_options",
        "parallel_tool_calls",
    ]:
        payload.pop(key, None)
    if payload.get("stream"):
        payload["stream_options"] = {"include_usage": True}
    row = {
        "turn": turn,
        "index": len(calls) + 1,
        "messages": len(payload["messages"]),
        "tools": [],
        "chars": sum(len(str(x.get("content", ""))) for x in payload["messages"]),
    }
    calls.append(row)
    start = time.monotonic()
    if translated:
        async with client.post(url + "/v1/chat/completions", json=payload) as r:
            raw = await r.json(content_type=None)
            row.update(status=r.status, elapsed=round(time.monotonic() - start, 3))
            if r.status != 200:
                log(row)
                return web.json_response(raw, status=r.status)
            usage = raw["usage"]
            choice = raw["choices"][0]
            tc = choice["message"].get("tool_calls") or []
            row.update(
                prompt=usage["prompt_tokens"],
                output=usage["completion_tokens"],
                finish=choice["finish_reason"],
                tools=[t["function"]["name"] for t in tc],
            )
            log(row)
            return native.reply(original, raw, agent, custom)
    async with client.post(url + req.path, json=payload) as r:
        row["status"] = r.status
        rep = web.StreamResponse(
            status=r.status,
            headers={"Content-Type": r.headers.get("Content-Type", "application/json")},
        )
        await rep.prepare(req)
        chunks = []
        async for line in r.content:
            await rep.write(line)
            if not line.strip():
                continue
            row.setdefault("first", round(time.monotonic() - start, 3))
            if line.startswith(b"data:"):
                chunks.append(line[5:].strip())
            else:
                chunks.append(line)
        await rep.write_eof()
    row["elapsed"] = round(time.monotonic() - start, 3)
    if r.status != 200:
        row["error"] = b"".join(chunks)[:300].decode(errors="replace")
    for part in chunks if payload.get("stream") else [b"".join(chunks)]:
        if part == b"[DONE]":
            continue
        try:
            data = json.loads(part)
        except ValueError:
            continue
        if u := data.get("usage"):
            row.update(
                prompt=u.get("prompt_tokens"),
                output=u.get("completion_tokens"),
                cached=(u.get("prompt_tokens_details") or {}).get("cached_tokens"),
            )
        for c in data.get("choices", []):
            if c.get("finish_reason"):
                row["finish"] = c["finish_reason"]
            for tool in (c.get("delta") or c.get("message") or {}).get(
                "tool_calls"
            ) or []:
                if fn := tool.get("function", {}).get("name"):
                    row["tools"].append(fn)
    log(row)
    return rep


async def metrics():
    async with client.get(url + "/metrics") as r:
        body = await r.text()
    return {
        line.split("{")[0][5:]: int(float(line.split()[-1]))
        for line in body.splitlines()
        if re.match(
            r"^vllm:(prefix_cache_(hits|queries)_total|prompt_tokens_total|generation_tokens_total|num_requests_running|num_requests_waiting|num_preemptions_total|spec_decode_num_(?:drafts|draft_tokens|accepted_tokens)_total)\{",
            line,
        )
    }


async def main():
    global turn, client, model
    async with ClientSession(
        connector=TCPConnector(force_close=True)
        if translated
        else TCPConnector(keepalive_timeout=2),
        timeout=ClientTimeout(total=300),
        trust_env=False,
    ) as client:
        async with client.get(url + "/v1/models") as r:
            r.raise_for_status()
            info = (await r.json())["data"][0]
            model = info["id"]
            (out / "model.json").write_text(json.dumps(info, indent=2))
        expected = {
            "stock": "muse-glimmer-1.5-30b-nvfp4",
            "marlin": "muse-glimmer-1.5-30b-nvfp4",
            "abl": "muse-glimmer-1.5-30b-abl-nvfp4",
            "qwen": "qwen4-35b-a3b-huihui-nvfp4",
        }[label]
        if model != expected:
            raise RuntimeError(f"Expected {expected}, got {model}")
        app = web.Application(client_max_size=20 * 1024**2)
        app.router.add_route("*", "/{p:.*}", relay)
        runner = web.AppRunner(app)
        await runner.setup()
        sock = route / "agent.sock"
        await web.UnixSite(runner, str(sock)).start()
        sock.chmod(0o600)
        provider = {
            "baseUrl": base,
            "api": "openai-completions",
            "apiKey": "THOR_OFFLINE",  # pragma: allowlist secret (local dummy variable name)
            "compat": {
                "supportsDeveloperRole": False,
                "supportsStore": False,
                "maxTokensField": "max_tokens",
                "supportsReasoningEffort": False,
            },
            "models": [
                {
                    "id": model,
                    "name": model,
                    "contextWindow": info.get("max_model_len", 409600),
                    "maxTokens": 8192,
                    "input": ["text"],
                    "reasoning": False,
                }
            ],
        }
        (home / ".pi/agent/models.json").write_text(
            json.dumps({"providers": {"thor": provider}})
        )
        uid = f"{os.getuid()}:{os.getgid()}"
        args = [
            "docker",
            "run",
            "-d",
            "--rm",
            "--name",
            name,
            "--network=none",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--cpus=2",
            "--pids-limit=160",
            "--memory=2g",
            "--user",
            uid,
            "-e",
            "HOME=/home/runner",
            "-e",
            "THOR_OFFLINE=local",
            "-e",
            "PI_SKIP_VERSION_CHECK=1",
            "-e",
            "PI_OFFLINE=1",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-e",
            "PATH=/opt/node_modules/node/bin:/usr/local/bin:/usr/bin:/bin",
            "-w",
            "/work",
        ]
        if agent == "freehand":
            libs = root / ".deps/freehand"
            if not (libs / "freehand").is_dir():
                raise RuntimeError("Install the optional FreeHand libraries first")
            args += ["-e", "PYTHONPATH=/opt/libs", "-v", str(libs) + ":/opt/libs:ro"]
        if translated:
            args += native.config(home, agent, model, base)
            packages = root / (
                ".deps/codex/node_modules" if agent == "codex" else "node_modules"
            )
            if not packages.is_dir():
                raise RuntimeError("Missing CLI dependencies")
            args += ["-v", str(packages) + ":/opt/native:ro"]
        for src, dest in [
            (work, "/work"),
            (home, "/home/runner"),
            (route, "/route:ro"),
            (root / "node_modules", "/opt/node_modules:ro"),
            (root / "bridge.py", "/bridge.py:ro"),
        ]:
            args += ["-v", str(src) + ":" + dest]
        await asyncio.to_thread(
            subprocess.run,
            args + ["thor-agentbench:1", "python", "/bridge.py"],
            check=True,
        )
        before = None
        try:
            await asyncio.to_thread(
                subprocess.run,
                [
                    "docker",
                    "exec",
                    name,
                    "sh",
                    "-c",
                    "git init -q && git add . && git -c user.name=Fixture -c user.email=test@example.invalid commit -qm starter",
                ],
                check=True,
            )
            before = await metrics()
            shared = os.environ.get("BENCH_SHARED") == "1"
            if not shared and (
                before["num_requests_running"] or before["num_requests_waiting"]
            ):
                before = None
                raise RuntimeError("server is busy")
            (out / "before.json").write_text(json.dumps(before))
            t = time.monotonic()
            for turn, prompt in enumerate(tasks, 1):
                cmd = (
                    [
                        "node",
                        "/opt/node_modules/@earendil-works/pi-coding-agent/dist/cli.js",
                        "--provider",
                        "thor",
                        "--model",
                        model,
                        "--mode",
                        "json",
                        "--thinking",
                        "off",
                    ]
                    if agent == "pi"
                    else [
                        "python",
                        "-m",
                        "freehand",
                        "--provider",
                        "openai-chat",
                        "--model",
                        model,
                        "--api-base",
                        base,
                        "--api-key-env",
                        "THOR_OFFLINE",
                        "--json",
                    ]
                )
                if turn > 1:
                    cmd += ["-c"]
                cmd = (
                    native.command(agent, model, turn, prompt)
                    if translated
                    else cmd + ["-p", prompt]
                )
                firstcall = len(calls)
                t = time.monotonic()
                with (out / f"turn{turn}.log").open("wb") as f:
                    proc = await asyncio.create_subprocess_exec(
                        "docker",
                        "exec",
                        name,
                        *cmd,
                        stdout=f,
                        stderr=subprocess.STDOUT,
                    )
                    await asyncio.wait_for(proc.wait(), turn_timeout)
                elapsed = round(time.monotonic() - t, 3)
                times.append(elapsed)
                log(
                    {
                        "done": turn,
                        "seconds": elapsed,
                        "returncode": proc.returncode,
                        "requests": len(calls) - firstcall,
                    }
                )
                if bounded and len(calls) - firstcall == 25 and proc.returncode:
                    interruptions.append(turn)
                elif (
                    proc.returncode
                    or len(calls) == firstcall
                    or any(x["status"] != 200 for x in calls[firstcall:])
                ):
                    raise RuntimeError("inspect turn log")
                elif calls[-1].get("finish") == "tool_calls":
                    raise RuntimeError("no final response")
                shutil.copytree(
                    work,
                    out / f"step{turn}",
                    symlinks=True,
                    ignore=shutil.ignore_patterns(".git", "__pycache__"),
                )
            # vLLM publishes counters asynchronously; this wait is outside task timing.
            await asyncio.sleep(11)
            after = await metrics()
            result = {
                "model": model,
                "agent": agent,
                "temperature": temperature,
                "times": times,
                "interrupted_turns": interruptions,
                "delta": {} if shared else {k: after[k] - v for k, v in before.items()},
                "calls": calls,
            }
            (out / "session.json").write_text(json.dumps(result, indent=2))
            log({"completed": tag, "times": times, "delta": result["delta"]})
        finally:
            failed = before is not None and not (out / "session.json").exists()
            if failed:
                wall = sum(times)
                if len(times) < turn:
                    wall += time.monotonic() - t
                (out / "failed").write_text(f"wall={wall:.3f}\n")
            await asyncio.to_thread(subprocess.run, ["docker", "rm", "-f", name])
            await runner.cleanup()
            if failed and not shared:
                await asyncio.sleep(11)
                after = await metrics()
                if not (after["num_requests_running"] or after["num_requests_waiting"]):
                    delta = {k: after[k] - v for k, v in before.items()}
                    if all(v >= 0 for v in delta.values()):
                        (out / "failure_delta.json").write_text(json.dumps(delta))


# A result path containing an exercise name can exceed the Unix socket limit.
with tempfile.TemporaryDirectory(prefix="muse-", dir="/tmp") as tmp:
    route = Path(tmp)
    asyncio.run(main())
