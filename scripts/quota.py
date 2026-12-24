"""Read plan metadata through local clients. Never emit raw configuration, CLI screens or account objects."""

import json
import os
import re
import shutil
import subprocess
import threading
import time
import tomllib
from concurrent import futures
from pathlib import Path
from urllib.parse import urlsplit

import pexpect
import pyte
import yaml

HOME = Path.home()
ROOT = HOME / ".local/share/ai-team"
CHECKS = ROOT / "checks"
REGION_BLOCK = ROOT / "gemini-location-blocked"
MODEL_KIMI = "kimi-code/kimi-for-coding"
MODEL_GOOGLE = "gemini-4-hydrogen-medium"
AGY_SETTINGS = '{"useG1Credits":false}'
MIN_LEFT = 10
ENV = {
    k: v
    for k, v in os.environ.items()
    if k
    in (
        "HOME",
        "USER",
        "LOGNAME",
        "SHELL",
        "LANG",
        "LC_ALL",
        "TMPDIR",
        "TZ",
        "HTTPS_PROXY",
        "HTTP_PROXY",
        "ALL_PROXY",
        "NO_PROXY",
        "https_proxy",
        "http_proxy",
        "all_proxy",
        "no_proxy",
        "SSL_CERT_FILE",
        "SSL_CERT_DIR",
        "NODE_EXTRA_CA_CERTS",
        "__CF_USER_TEXT_ENCODING",
        "XPC_FLAGS",
    )
}
ENV.update(
    TERM="xterm-256color",
    NO_COLOR="1",
    PATH=f"{HOME}/.kimi-code/bin:{HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
)
_bundled = Path(os.environ.get("CODEX_APP_RUNTIME_CLI_PATH", ""))
CLI = {
    "codex": str(_bundled)
    if _bundled.is_absolute() and _bundled.name == "codex" and _bundled.is_file()
    else "codex",
    "kimi": "kimi",
    "antigravity": "agy",
    "minimax-code": "mcode",
}


class Blocked(RuntimeError):
    pass


def require(ok, msg):
    if not ok:
        raise Blocked(msg)


def output(*command):
    return subprocess.check_output(
        command,
        stdin=subprocess.DEVNULL,
        cwd=CHECKS,
        env=ENV,
        timeout=36,
        stderr=subprocess.DEVNULL,
        text=True,
    )


def codex():
    # The quota check must inspect the coordinator's login, not a fallback profile.
    home = (HOME / ".codex").resolve()
    require(
        Path(os.environ.get("CODEX_HOME") or home).expanduser().resolve() == home,
        "Check the active Codex home: only the system ChatGPT login is supported",
    )
    require(
        not any(
            os.environ.get(k)
            for k in ("CODEX_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL")
        ),
        "Check Codex authentication overrides before dispatch",
    )
    config = home / "config.toml"
    cfg = tomllib.loads(config.read_text()) if config.exists() else {}
    require(
        cfg.get("model_provider", "openai") == "openai"
        and not cfg.get("openai_base_url")
        and not cfg.get("model_providers", {}).get("openai"),
        "Codex provider override",
    )
    p = subprocess.Popen(
        [CLI["codex"], "app-server"],
        env={**ENV, "CODEX_HOME": str(home)},
        cwd=CHECKS,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    timer = threading.Timer(32, p.kill)
    timer.start()

    def rpc(n, method, params):
        p.stdin.write(json.dumps({"id": n, "method": method, "params": params}) + "\n")
        p.stdin.flush()
        for line in p.stdout:
            msg = json.loads(line)
            if msg.get("id") == n:
                return msg["result"]
        raise Blocked("Codex account metadata missing")

    try:
        rpc(
            1, "initialize", {"clientInfo": {"name": "ai_team_usage", "version": "1.0"}}
        )
        p.stdin.write('{"method":"initialized"}\n')
        acct = rpc(2, "account/read", {"refreshToken": False})["account"]
        require(acct["type"] == "chatgpt", "ChatGPT login required")
        r = rpc(3, "account/rateLimits/read", {})["rateLimits"]
        require(
            r.get("planType") in ("plus", "pro", "prolite", "go", "pro_lite")
            and not r.get("reachedType"),
            "No confirmed personal plan window",
        )
        return "ChatGPT " + r["planType"], {
            {10080: "weekly", 300: "5h"}.get(
                w["windowDurationMins"], str(w["windowDurationMins"]) + "m"
            ): 100 - w["usedPercent"]
            for w in [r.get("primary"), r.get("secondary")]
            if w
        }
    finally:
        timer.cancel()
        p.terminate()
        try:
            p.wait(timeout=3)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()


def google():
    cfg = json.loads((HOME / ".gemini/antigravity-cli/settings.json").read_text())
    require(
        not any(
            re.search(
                r"api.?key|vertex|endpoint|auth.type|base.?url|gcloud", k, re.IGNORECASE
            )
            and v
            for k, v in cfg.items()
        ),
        "Check Antigravity login settings",
    )
    require(
        "Google OAuth" in output(CLI["antigravity"], "login", "--status"),
        "Google OAuth required",
    )
    info = json.loads(output(CLI["antigravity"], "usage", "--json"))
    group = next(
        g for g in info["command"]["data"]["groups"] if g["name"] == "Gemini Models"
    )
    left = {w["window"]: int(w["remaining_fraction"] * 100) for w in group["buckets"]}
    require("5h" in left and "weekly" in left, "Unknown Gemini windows")
    return "Google / Gemini (credits off)", left


def panel(agent, command, title, pattern):
    # Only issue a built-in status command in the dedicated empty directory.
    child = pexpect.spawn(
        shutil.which(agent, path=ENV["PATH"]),
        cwd=str(CHECKS),
        env=ENV,
        dimensions=(46, 120),
        encoding="utf-8",
        codec_errors="replace",
        echo=False,
    )
    screen = pyte.Screen(120, 46)
    stream = pyte.Stream(screen)

    def read(seconds):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            try:
                chunk = child.read_nonblocking(32768, timeout=0.2)
                if "\x1b[6n" in chunk:
                    child.send("\x1b[1;1R")
                stream.feed(re.sub(r"\x1b\[\?[0-9;]*n", "", chunk))
            except pexpect.TIMEOUT:
                pass
        return "\n".join(screen.display)

    try:
        s = read(4)
        require(
            not re.search(
                r"(?i)trust this|trust and continue|sign in to|login required|信任此|登录以",
                s,
            ),
            agent + " needs interactive setup",
        )
        child.send(command)
        read(0.6)
        child.send("\r")
        for _ in range(18):
            s = read(0.85)
            limits = {
                name.lower(): int(num)
                for name, num in re.findall(pattern, s, re.IGNORECASE)
            }
            if title in s and len(limits) >= 2:
                return limits
        raise Blocked(agent + " usage panel unavailable")
    finally:
        child.close(force=True)


def kimi():
    config = tomllib.loads((HOME / ".kimi-code/config.toml").read_text())
    pid = config["models"][MODEL_KIMI]["provider"]
    p = config["providers"][pid]
    require(
        pid == "managed:kimi-code"
        and bool(p.get("oauth"))
        and not p.get("api_key")
        and urlsplit(p["base_url"]).hostname == "api.kimi.com",
        "Kimi Code OAuth required",
    )
    used = panel(
        CLI["kimi"],
        "/usage",
        "Plan usage",
        r"(5h|Weekly|Monthly) limit[^\n]*?([0-9]+)% used",
    )
    require("5h" in used, "Kimi plan window missing")
    return "Kimi Code OAuth", {name: 100 - pct for name, pct in used.items()}


def mm_model():
    config = yaml.safe_load((HOME / ".minimax/config.yaml").read_text())
    url = urlsplit(config["provider"]["minimax"]["options"]["baseURL"])
    require(
        url.scheme == "https" and url.hostname == "agent.minimaxi.com",
        "MiniMax mainland endpoint required",
    )
    model = config["defaultModel"]
    require(
        re.fullmatch(r"minimax/MiniMax-M[0-9.]+(?:-Flash)?", model),
        "Choose an included MiniMax model",
    )
    return model


def minimax():
    mm_model()
    info = json.loads(output(CLI["minimax-code"], "provider", "list", "--json"))
    active = [p for p in info["providers"] if p["active"]]
    require(
        info["minimaxModelSource"] == "token_plan"
        and len(active) == 1
        and active[0]["providerId"] == "minimax_oauth"
        and not active[0]["hasApiKey"],
        "MiniMax Token Plan OAuth required",
    )
    limits = panel(
        CLI["minimax-code"],
        "/status",
        "Token Plan",
        r"(5-hour|Weekly|Monthly):[^\n]*?([0-9]+)% left",
    )
    require("5-hour" in limits, "MiniMax plan window missing")
    return "MiniMax CN Token Plan", limits


CHECKS_BY_ID = {
    "codex": codex,
    "kimi": kimi,
    "antigravity": google,
    "minimax-code": minimax,
}


def probe(name, recheck=False):
    try:
        require(
            shutil.which(CLI[name], path=ENV["PATH"]),
            f"Local executable missing: {CLI[name]}",
        )
        require(
            CHECKS.is_dir() and not CHECKS.is_symlink() and not any(CHECKS.iterdir()),
            "Check the dedicated empty directory",
        )
        auth, limits = CHECKS_BY_ID[name]()
        require(
            limits and all(0 <= p <= 100 for p in limits.values()),
            "No usable quota reading",
        )
        if name == "antigravity" and REGION_BLOCK.exists() and not recheck:
            return {
                "login": auth,
                "remaining_percent": limits,
                "ready": False,
                "reason": "Google rejected location on last request. Explicit retest needed.",
            }
        result = {
            "login": auth,
            "remaining_percent": limits,
            "ready": min(limits.values()) >= MIN_LEFT,
        }
        if not result["ready"]:
            result["reason"] = "Below 10% reserve"
        return result
    except Blocked as e:
        return {"ready": False, "reason": str(e)}
    except (
        AttributeError,
        KeyError,
        OSError,
        ValueError,
        TypeError,
        StopIteration,
        subprocess.SubprocessError,
        yaml.YAMLError,
        pexpect.ExceptionPexpect,
    ) as e:
        return {
            "ready": False,
            "reason": "Cannot verify " + name + " (" + type(e).__name__ + ")",
        }


def status(names, recheck=False):
    with futures.ThreadPoolExecutor(max_workers=4) as pool:
        return dict(zip(names, pool.map(lambda n: probe(n, recheck), names)))
