"""Deterministic checks on Android observations and proposed actions."""

import re
import unicodedata
from dataclasses import dataclass
from urllib.parse import unquote, urlsplit

from phone_agent.device.protocol import ObserveResult, UiNode
from phone_agent.memory.models import Policy


@dataclass(frozen=True)
class SafetyVerdict:
    allowed: bool
    kind: str = ""
    reason: str = ""


class UnsafeAction(ValueError):
    def __init__(self, verdict: SafetyVerdict):
        self.verdict = verdict
        super().__init__(verdict.reason)


ALLOW = SafetyVerdict(True)
SECURE = SafetyVerdict(False, "secure_window", "Android reports a secure window.")
PROTECTED = SafetyVerdict(False, "protected_client", "AI clients must not be driven.")
_TRIGGERS = {
    "payment": (
        "确认支付",
        "立即付款",
        "确认付款",
        "立即支付",
        "免密支付",
        "确认转账",
        "支付密码",
        "confirm payment",
        "pay now",
        "send money",
        "authorize payment",
        "confirm transfer",
    ),
    "credentials": (
        "输入密码",
        "登录密码",
        "enter password",
        "passcode",
        "two-factor",
        "2fa code",
        "cvv",
        "enter pin",
        "pin entry",
        "pin code",
        "pin input",
        "pin码",
    ),
    "verification": (
        "人机验证",
        "安全验证",
        "滑动验证",
        "图形验证码",
        "输入验证码",
        "获取验证码",
        "captcha",
        "verify you are human",
        "cloudflare turnstile",
        "security verification",
        "i am not a robot",
        "bot check",
    ),
    "account_danger": (
        "注销账号",
        "注销账户",
        "永久删除账号",
        "delete account",
        "deactivate account",
    ),
}
_SEND = {"发送", "回复", "发布", "send", "reply", "post"}
_CLIENTS = (
    "codex",
    "antigravity",
    "chatgpt",
    "com.openai.",
    "com.anthropic.claude",
    "com.deepseek.chat",
    "com.google.android.apps.bard",
    "claude.ai",
    "gemini.google",
)


def protected_client(name: str) -> bool:
    name = unquote(name).casefold()
    return any(client in name for client in _CLIENTS)


def _normalized(text: str) -> str:
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())


_PATTERNS = {
    kind: tuple(_normalized(label) for label in labels)
    for kind, labels in _TRIGGERS.items()
}
_CONTROL_TRIGGERS = {
    "credentials": ("密码", "password"),
    "verification": ("验证码",),
}
_CONTROL_PATTERNS = {
    kind: tuple(_normalized(label) for label in labels)
    for kind, labels in _CONTROL_TRIGGERS.items()
}


def _labels(node: UiNode) -> tuple[str, ...]:
    return node.text, node.desc, node.hint, node.resource_id


def _protected_address(node: UiNode) -> bool:
    address_ids = {
        "urlbar",
        "addressbar",
        "omnibox",
        "locationbar",
        "browserurl",
        "mozacbrowsertoolbarediturlview",
        "mozacbrowsertoolbarurlview",
    }
    address_labels = {"addressbar", "searchortypeurl", "网址栏", "地址栏"}
    if _normalized(node.resource_id) not in address_ids and not any(
        _normalized(label) in address_labels for label in (node.hint, node.desc)
    ):
        return False
    address = node.text.strip()
    url = urlsplit(address if "://" in address else "//" + address)
    host = url.hostname or ""
    if "." not in host or " " in host:
        return False
    return (
        protected_client(host)
        or host == "chat.openai.com"
        or (
            (host == "openai.com" or host.endswith(".openai.com"))
            and unquote(url.path).casefold().startswith("/codex")
        )
    )


def targets(tool: str, args: dict, obs: ObserveResult) -> list[UiNode]:
    if "node_id" in args:
        return [n for n in obs.nodes if n.id == args["node_id"]]
    if tool in {"tap", "long_press", "swipe"}:
        # Android may interpret a short swipe as a tap. Check both endpoints.
        points = (
            [(args["start_x"], args["start_y"]), (args["end_x"], args["end_y"])]
            if tool == "swipe"
            else [(args["x"], args["y"])]
        )
        return [
            n
            for n in obs.nodes
            if any(
                n.bounds[0] <= x < n.bounds[2] and n.bounds[1] <= y < n.bounds[3]
                for x, y in points
            )
        ]
    return [n for n in obs.nodes if n.focused] if tool == "input_text" else []


def outbound(tool: str, args: dict, obs: ObserveResult) -> bool:
    if tool == "reply_notification":
        return True
    if tool == "input_text":
        return args.get("submit", False)
    if tool not in {"tap_node", "tap", "long_press", "swipe"}:
        return False
    return any(
        any(
            _normalized(part).rstrip("0123456789") in _SEND
            for label in _labels(node)
            for part in label.split("·")
        )
        or re.search(r"(?:^|_)(?:send|reply|post)(?:_|$)", node.resource_id, re.I)
        for node in targets(tool, args, obs)
    )


class SafetyGate:
    def inspect_observation(self, obs: ObserveResult) -> SafetyVerdict:
        if obs.screenshot_error == "SCREENSHOT_SECURE_WINDOW":
            return SECURE
        if protected_client(obs.package_name) or protected_client(obs.activity_name):
            return PROTECTED
        if any(_protected_address(node) for node in obs.nodes):
            return PROTECTED
        labels = [obs.package_name, obs.activity_name]
        labels.extend(label for node in obs.nodes for label in _labels(node) if label)
        normalized = "\n".join(map(_normalized, labels))
        for kind, patterns in _PATTERNS.items():
            if any(p in normalized for p in patterns):
                return SafetyVerdict(
                    False, kind, f"Sensitive screen detected ({kind})."
                )
        control_labels = [obs.package_name, obs.activity_name]
        pin_labels = [obs.activity_name]
        for node in obs.nodes:
            if node.hint:
                control_labels.append(node.hint)
                pin_labels.append(node.hint)
            if node.resource_id:
                control_labels.append(node.resource_id)
            if node.editable:
                for label in (node.text, node.desc):
                    if label:
                        control_labels.append(label)
                        pin_labels.append(label)
        control_norm = "\n".join(map(_normalized, control_labels))
        for kind, patterns in _CONTROL_PATTERNS.items():
            if any(p in control_norm for p in patterns):
                return SafetyVerdict(False, kind, f"Sensitive input detected ({kind}).")
        if any(re.search(r"(?<![a-z])pin(?![a-z])", text, re.I) for text in pin_labels):
            return SafetyVerdict(False, "credentials", "PIN entry requires a human.")
        return ALLOW

    def inspect_action(
        self, tool_name: str, args: dict, obs: ObserveResult, policy: Policy
    ) -> SafetyVerdict:
        verdict = self.inspect_observation(obs)
        if not verdict.allowed:
            return verdict
        if tool_name in {"request_human_approval", "finish"}:
            return ALLOW
        if tool_name == "launch_app" and (
            protected_client(args["package_name"])
            or protected_client(args.get("deep_link") or "")
        ):
            return PROTECTED
        for node in targets(tool_name, args, obs):
            if any(protected_client(label) for label in _labels(node)):
                return PROTECTED
        if policy.mode == "observe_only":
            return SafetyVerdict(
                False, "observe_only", "Policy allows observation only."
            )
        if policy.mode == "draft_approval" and outbound(tool_name, args, obs):
            return SafetyVerdict(
                False, "draft_reply", "Review this outbound message before sending."
            )
        return ALLOW
