import re
import time
from collections import OrderedDict, deque
from dataclasses import asdict, dataclass, fields


@dataclass(frozen=True)
class GuardRules:
    quiet_hours_enabled: bool = False
    quiet_start: str = "23:00"
    quiet_end: str = "08:00"
    group_trigger_mode: str = "all"
    group_trigger_keywords: tuple[str, ...] = ("/ai", "助手")
    allow_quote_bot: bool = True
    rate_limit_per_min: int = 0
    exempt_filehelper: bool = True

    def __post_init__(self):
        for key in ("quiet_hours_enabled", "allow_quote_bot", "exempt_filehelper"):
            if not isinstance(getattr(self, key), bool):
                raise ValueError(f"{key} 必须是布尔值")
        for key in ("quiet_start", "quiet_end"):
            value = getattr(self, key)
            if not isinstance(value, str) or not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value):
                raise ValueError(f"{key} 必须是 24 小时制 HH:MM")
        if self.group_trigger_mode not in ("all", "mention_only", "keyword"):
            raise ValueError("无效的 group_trigger_mode")
        keywords = self.group_trigger_keywords
        if not isinstance(keywords, (list, tuple)) or not all(isinstance(k, str) for k in keywords):
            raise ValueError("group_trigger_keywords 必须是字符串数组")
        object.__setattr__(self, "group_trigger_keywords", tuple(k.strip() for k in keywords if k.strip()))
        limit = self.rate_limit_per_min
        if type(limit) is not int or not 0 <= limit <= 1000:
            raise ValueError("rate_limit_per_min 必须是 0 到 1000 之间的整数")

    @classmethod
    def from_dict(cls, data: dict | None) -> "GuardRules":
        if data is None:
            return cls()
        if not isinstance(data, dict):
            raise ValueError("guard_rules 必须是 JSON 对象")
        return cls(**{f.name: data[f.name] for f in fields(cls) if f.name in data})

    def to_dict(self) -> dict:
        result = asdict(self)
        result["group_trigger_keywords"] = list(self.group_trigger_keywords)
        return result


class GuardEvaluator:
    def __init__(self):
        self._windows: OrderedDict[str, deque[float]] = OrderedDict()

    def evaluate(self, rules: GuardRules, *, thread_id: str, is_group: bool, text: str = "",
                 mentioned_self: bool = False, quoted_bot: bool = False,
                 now_ts: float | None = None, local_hhmm: int | None = None) -> tuple[bool, str]:
        if thread_id == "filehelper" and rules.exempt_filehelper:
            return True, "filehelper_exempt"

        if rules.quiet_hours_enabled:
            if local_hhmm is None:
                local = time.localtime()
                local_hhmm = local.tm_hour * 100 + local.tm_min
            start = int(rules.quiet_start.replace(":", ""))
            end = int(rules.quiet_end.replace(":", ""))
            if start <= end:
                quiet = start <= local_hhmm < end
            else:
                quiet = local_hhmm >= start or local_hhmm < end
            if quiet:
                return False, "quiet_hours"

        if is_group and not mentioned_self:
            if rules.group_trigger_mode == "mention_only" and not (rules.allow_quote_bot and quoted_bot):
                return False, "trigger_mention_required"
            if rules.group_trigger_mode == "keyword":
                folded = text.casefold()
                if not any(k.casefold() in folded for k in rules.group_trigger_keywords):
                    return False, "trigger_keyword_missed"

        if rules.rate_limit_per_min:
            now = time.monotonic() if now_ts is None else now_ts
            cutoff = now - 60
            # Ordered by last accepted message, so only the expired prefix needs a scan.
            while self._windows:
                oldest = next(iter(self._windows.values()))
                if oldest and oldest[-1] >= cutoff:
                    break
                self._windows.popitem(last=False)
            window = self._windows.setdefault(thread_id, deque())
            while window and window[0] < cutoff:
                window.popleft()
            if len(window) >= rules.rate_limit_per_min:
                return False, "rate_limited"
            window.append(now)
            self._windows.move_to_end(thread_id)

        return True, "allowed"
