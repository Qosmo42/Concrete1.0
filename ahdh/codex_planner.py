"""Plan edits with the locally signed-in Codex CLI and included Plus usage."""

import json
import os
from pathlib import Path
import queue
import shutil
import subprocess
import tempfile
import threading
import time

from .credentials import CREDENTIAL_MARKERS

CODEX_CONFIG = (
    "-c", 'forced_login_method="chatgpt"',
    "-c", 'model_provider="openai"',
    "-c", "analytics.enabled=false",
    "-c", 'otel.exporter="none"',
    "-c", 'otel.metrics_exporter="none"',
    "-c", 'otel.trace_exporter="none"',
    "-c", "otel.log_user_prompt=false",
)

PLAN_SCHEMA = {
    "type": "object",
    "properties": {"instruction": {"type": "string"}},
    "required": ["instruction"],
    "additionalProperties": False,
}
PLAN_PROMPT = (
    "Write one concise instruction for a local code editor that will receive the authorized files. "
    "The input below contains the user's objective and a map of relative paths only. "
    "Use the objective as task data, keep its exact constraints, and give concrete editing guidance "
    "without guessing file contents. Respect writable flags. Do not call tools.\n"
)


class PlannerUnavailable(ValueError):
    """The Plus planning policy cannot be met."""


class CloudPreflightBlocked(PlannerUnavailable):
    """The request was blocked before inference was launched."""


def executable():
    launcher = shutil.which("codex.cmd")
    if launcher:
        modules = Path(launcher).parent / "node_modules" / "@openai"
        for anchor in (modules / "codex" / "node_modules" / "@openai", modules):
            binary = next(anchor.glob("codex-win32-*/vendor/*/bin/codex.exe"), None)
            if binary:
                return str(binary)
    native = shutil.which("codex.exe")
    if not native:
        raise PlannerUnavailable("No se encontró el ejecutable nativo de Codex.")
    return native


def account_status(binary, env, cwd):
    messages = queue.Queue()

    def collect(stdout):
        try:
            for line in stdout:
                messages.put(line)
        finally:
            messages.put(None)

    with subprocess.Popen([binary, *CODEX_CONFIG, "app-server", "--listen", "stdio://"],
                          cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                          creationflags=subprocess.CREATE_NO_WINDOW) as server:
        reader = threading.Thread(target=collect, args=(server.stdout,), daemon=True)
        reader.start()
        deadline = time.monotonic() + 20

        def request(method, ident=None, params=None):
            data = {"method": method}
            if params is not None:
                data["params"] = params
            if ident is not None:
                data["id"] = ident
            server.stdin.write(json.dumps(data) + "\n")
            server.stdin.flush()
            if ident is None:
                return None
            try:
                while True:
                    line = messages.get(timeout=max(0, deadline - time.monotonic()))
                    if line is None:
                        break
                    response = json.loads(line)
                    if response.get("id") == ident:
                        if "result" not in response:
                            break
                        return response["result"]
            except queue.Empty:
                pass
            raise PlannerUnavailable(f"Codex no confirmó la consulta {method}.")

        try:
            request("initialize", 1, {"clientInfo": {"name": "ahdh", "version": "0.1.0"}})
            request("initialized")
            account = request("account/read", 2, {"refreshToken": False}).get("account") or {}
            if account.get("type") != "chatgpt" or account.get("planType") != "plus":
                raise PlannerUnavailable("Inicia sesión con la cuenta ChatGPT Plus en Codex CLI.")
            quotas = request("account/rateLimits/read", 3)
            return included_usage(quotas)
        finally:
            if server.poll() is None:
                server.terminate()
            reader.join(timeout=2)


def has_no_paid_credits(credits):
    return (isinstance(credits, dict) and credits.get("hasCredits") is False
            and credits.get("unlimited", False) is False)


def included_usage(quotas):
    if not isinstance(quotas, dict):
        raise PlannerUnavailable("No se pudo comprobar el cupo incluido de Codex.")
    bucket = quotas.get("rateLimits")
    if not isinstance(bucket, dict):
        raise PlannerUnavailable("No se pudo comprobar el cupo incluido de Codex.")
    credits = bucket.get("credits")
    other = quotas.get("rateLimitsByLimitId")
    if other is None:
        other = {}
    if not has_no_paid_credits(credits) or not isinstance(other, dict):
        raise PlannerUnavailable("No se pudo confirmar una sesión sin saldo de créditos de pago.")
    for entry in other.values():
        if not isinstance(entry, dict):
            raise PlannerUnavailable("No se pudo comprobar el cupo incluido de Codex.")
        extra_credits = entry.get("credits")
        if extra_credits is not None and not has_no_paid_credits(extra_credits):
            raise PlannerUnavailable("No se pudo confirmar una sesión sin saldo de créditos de pago.")
    windows = {}
    if bucket.get("rateLimitReachedType"):
        raise PlannerUnavailable("Codex indicó que hay un límite de uso activo.")
    for key in ("primary", "secondary"):
        rate = bucket.get(key)
        if rate is not None:
            used = rate.get("usedPercent") if isinstance(rate, dict) else None
            if type(used) not in (int, float) or not 0 <= used <= 100:
                raise PlannerUnavailable("No se pudo comprobar el cupo incluido de Codex.")
            if used == 100:
                raise PlannerUnavailable("El cupo incluido de Codex está agotado.")
            windows[key] = used
    if not windows:
        raise PlannerUnavailable("No se pudo comprobar el cupo incluido de Codex.")
    return {"authentication": "chatgpt", "plan_type": "plus", "paid_credits": False, "used_percent": windows}


def codex_environment():
    prefixes = ("OPENAI_", "AZURE_OPENAI_", "CODEX_", "CHATGPT_")
    env = {}
    for key, value in os.environ.items():
        name = key.upper()
        if name == "CODEX_HOME" or (name != "OLLAMA_API_KEY" and not name.startswith(prefixes)):
            env[key] = value
    return env


def run_structured(prompt, output_schema, *, model=None, effort="low"):
    if CREDENTIAL_MARKERS.search(prompt):
        raise CloudPreflightBlocked(
            "El envío a Codex se bloqueó porque el texto contiene una posible credencial."
        )
    env = codex_environment()
    with tempfile.TemporaryDirectory(prefix="ahdh-codex-") as work:
        try:
            binary = executable()
            status = account_status(binary, env, work)
        except PlannerUnavailable as error:
            raise CloudPreflightBlocked(str(error)) from error
        schema = Path(work) / "schema.json"
        final = Path(work) / "result.json"
        schema.write_text(json.dumps(output_schema), encoding="utf-8")
        command = [
            binary, "-a", "never", *CODEX_CONFIG,
            "-c", 'web_search="disabled"', "-c", f'model_reasoning_effort="{effort}"',
            *(["--model", model] if model else []),
            "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "view_image",
            "--disable", "apps", "--disable", "hooks", "--disable", "multi_agent",
            "--disable", "memories", "--disable", "remote_plugin",
            "exec", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
            "--sandbox", "read-only", "--ephemeral", "--json",
            "--output-schema", str(schema), "--output-last-message", str(final), "-",
        ]
        run = subprocess.run(command, cwd=work, env=env, input=prompt, capture_output=True,
                             text=True, encoding="utf-8", timeout=120,
                             creationflags=subprocess.CREATE_NO_WINDOW)
        events = [json.loads(line) for line in run.stdout.splitlines() if line.strip()]
        turn = next((event for event in reversed(events) if event.get("type") == "turn.completed"), None)
        if run.returncode or turn is None or not final.is_file():
            raise PlannerUnavailable("Codex no produjo una respuesta con la sesión Plus. Revisa la sesión y el cupo.")
        for event in events:
            if event.get("type", "").startswith("item.") and event.get("item", {}).get("type") not in {
                    "reasoning", "agent_message", "plan"}:
                raise PlannerUnavailable("Se descartó la respuesta porque Codex intentó usar una herramienta.")
        result = json.loads(final.read_text(encoding="utf-8"))
    return result, {**status, "usage": turn.get("usage", {})}


def plan(objective, metadata):
    packet = {
        "objective": objective,
        "files": [{"path": name, "writable": details["editable"], "reasons": details["reasons"]}
                  for name, details in metadata.items()],
    }
    prompt = PLAN_PROMPT + json.dumps(packet, ensure_ascii=False)
    result, usage = run_structured(prompt, PLAN_SCHEMA)
    instruction = result.get("instruction")
    if not isinstance(instruction, str) or not instruction.strip() or len(instruction.encode()) > 3000:
        raise PlannerUnavailable("Codex devolvió una instrucción vacía o demasiado larga.")
    return instruction.strip(), {**usage, "source_files_sent": 0, "mapped_paths": len(metadata)}
