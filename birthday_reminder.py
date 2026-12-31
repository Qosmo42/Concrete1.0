#!/usr/bin/env python3
"""Automated daily birthday reminder via email (QQ / 163 / Gmail SMTP).

Zero third-party dependencies — runs on Python 3.10+ and GitHub Actions.
A minimal pure-stdlib lunar calendar module is bundled under vendor/.

Data model (each record):
  name    required display name
  solar   birth date YYYY-MM-DD (Gregorian), used for age + fallback matching
  lunar   optional lunar birthday, e.g. "腊月初六" / "正月初一" / "闰五月初五"
          when present, reminders are computed from the lunar date each year.

Data loading priority:
  1. Environment variable BIRTHDAYS_JSON (GitHub Secrets, safe for public repos)
  2. Local file birthdays.json (git-ignored)
  3. birthdays.example.json (only with `test` or `--dry-run`)
"""
from __future__ import annotations

import json
import os
import re
import smtplib
import sys
from datetime import date, datetime, timedelta, timezone
from email.header import Header
from email.mime.text import MIMEText
from email.utils import formataddr
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor"))
from lunar_calendar import lunar_to_solar  # noqa: E402

DEFAULT_SMTP_HOST = "smtp.qq.com"
DEFAULT_SMTP_PORT = 465
DEFAULT_SENDER_NAME = "生日提醒助手"
DEFAULT_ADVANCE_DAYS = 3
CST = timezone(timedelta(hours=8))

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

CN_NUM = {
    "零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
    "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
    "廿": 20, "卅": 30,
}
CN_MONTH_ALIAS = {"正": 1, "冬": 11, "腊": 12, "十二": 12}


# --------------------------------------------------------------------------- #
# Data loading & validation
# --------------------------------------------------------------------------- #
def _parse_cn_number(text: str) -> int | None:
    """Parse a small Chinese numeral used in lunar dates (1..30)."""
    if not text:
        return None
    if text.isdigit():
        return int(text)
    if text in CN_MONTH_ALIAS:
        return CN_MONTH_ALIAS[text]
    if text == "十":
        return 10
    if "廿" in text:  # 廿 = 20, 廿一 = 21, 廿二 = 22 ...
        left, _, right = text.partition("廿")
        return 20 + (CN_NUM.get(right, 0) if right else 0)
    if "卅" in text:  # 卅 = 30
        return 30 + (CN_NUM.get(text.partition("卅")[2], 0) or 0)
    if "十" in text:
        left, _, right = text.partition("十")
        tens = CN_NUM.get(left, 1) if left else 1
        ones = CN_NUM.get(right, 0) if right else 0
        return tens * 10 + ones
    return CN_NUM.get(text)


def parse_lunar(text: str) -> tuple[int, int, bool] | None:
    """Parse a lunar date string into (month, day, is_leap).

    Accepts: 腊月初六 / 正月初一 / 五月初五 / 闰五月初五 / 6-1 / 06-01.
    Returns None if the string is empty or unparseable.
    """
    text = (text or "").strip()
    if not text:
        return None
    m = re.fullmatch(r"([闰L]?)(\d{1,2})[-/](\d{1,2})", text)
    if m:
        return int(m.group(2)), int(m.group(3)), bool(m.group(1))
    m = re.fullmatch(r"([闰]?)([正一二三四五六七八九十冬腊]{1,3})月([初一二十三四五六七八九廿卅]{1,3})[日]?", text)
    if not m:
        return None
    is_leap = bool(m.group(1))
    month = _parse_cn_number(m.group(2))
    day_text = m.group(3)
    day = _parse_cn_number(day_text[1:]) if day_text.startswith("初") else _parse_cn_number(day_text)
    if month is None or day is None or not (1 <= month <= 12 and 1 <= day <= 30):
        return None
    return month, day, is_leap


def load_birthdays(allow_example: bool = False) -> list[dict[str, str]]:
    """Load and validate birthday records from Secrets JSON or local file."""
    raw_env = os.environ.get("BIRTHDAYS_JSON", "").strip()
    if raw_env:
        data = json.loads(raw_env)
    else:
        local_file = Path("birthdays.json")
        example_file = Path("birthdays.example.json")
        if local_file.exists():
            data = json.loads(local_file.read_text(encoding="utf-8"))
        elif allow_example and example_file.exists():
            data = json.loads(example_file.read_text(encoding="utf-8"))
        else:
            raise FileNotFoundError(
                "未找到生日名单。请配置 GitHub Secret `BIRTHDAYS_JSON`，"
                "或在仓库根目录创建 `birthdays.json`（参考 `birthdays.example.json`）。"
            )

    if not isinstance(data, list):
        raise ValueError(
            '生日名单 JSON 必须是数组，例如：[{"name": "张三", "solar": "2005-01-15", "lunar": "腊月初六"}]'
        )

    valid: list[dict[str, str]] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip()
        solar = str(item.get("solar", "")).strip()
        lunar = str(item.get("lunar", "")).strip()
        if not name or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", solar):
            continue
        try:
            date.fromisoformat(solar)  # strict calendar validity
        except ValueError:
            continue
        valid.append({"name": name, "solar": solar, "lunar": lunar})
    return valid


def parse_recipients(raw_to: str, fallback: str) -> list[str]:
    """Parse one or more comma-separated recipient email addresses."""
    source = raw_to.strip() or fallback.strip()
    addrs = [addr.strip() for addr in source.split(",") if addr.strip()]
    bad = [a for a in addrs if not EMAIL_RE.match(a)]
    if bad:
        raise ValueError(f"收件邮箱格式不合法：{', '.join(bad)}")
    return addrs


# --------------------------------------------------------------------------- #
# Date matching
# --------------------------------------------------------------------------- #
def _leap_fallback_enabled() -> bool:
    return os.environ.get("LEAP_FEB29_FALLBACK", "true").strip().lower() in ("1", "true", "yes")


def occurrence_date(record: dict[str, str], year: int) -> date | None:
    """Return the Gregorian date this birthday falls on in `year`.

    Lunar birthdays take priority; Gregorian birthdays fall back to Feb 28 in
    non-leap years when LEAP_FEB29_FALLBACK is enabled.
    """
    parsed = parse_lunar(record["lunar"])
    if parsed:
        month, day, is_leap = parsed
        try:
            return lunar_to_solar(year, month, day, is_leap)
        except ValueError:
            # e.g. a leap-lunar month that does not exist in this year:
            # fall back to the regular month of the same name.
            try:
                return lunar_to_solar(year, month, day, False)
            except ValueError:
                return None
    birth = date.fromisoformat(record["solar"])
    if birth.month == 2 and birth.day == 29:
        try:
            return date(year, 2, 29)
        except ValueError:
            if _leap_fallback_enabled():
                return date(year, 2, 28)
            return None
    return date(year, birth.month, birth.day)


def build_message(
    birthdays: list[dict[str, str]],
    mode: str,
    today_cst: date,
    advance_days: int,
) -> tuple[str | None, str | None, list[dict[str, str]]]:
    """Build email subject and body for `today`, `advance`, or `test` mode."""
    if mode == "test":
        sample = birthdays[0]
        subject = "生日提醒测试：GitHub Actions 自动发信已就绪"
        lunar_part = f"｜农历 {sample['lunar']}" if sample["lunar"] else ""
        body = (
            "你好！\n\n"
            "这是一封测试邮件，说明你的 GitHub Actions 生日提醒已配置成功。\n"
            f"正式提醒会在北京时间每天 00:00（当天）和 09:00（提前 {advance_days} 天）自动发送。\n\n"
            f"当前共加载 {len(birthdays)} 条有效生日记录。\n"
            f"示例条目：{sample['name']}｜公历 {sample['solar']}{lunar_part}"
        )
        return subject, body, [sample]

    days_ahead = advance_days if mode == "advance" else 0
    target_date = today_cst + timedelta(days=days_ahead)

    matches: list[tuple[dict[str, str], date]] = []
    for b in birthdays:
        # 农历生日的公历日期可能落在次年（如腊月 → 1 月），
        # 故同时尝试公历当年与前一年两个农历年。
        years = [target_date.year]
        if parse_lunar(b["lunar"]):
            years.append(target_date.year - 1)
        for y in years:
            occ = occurrence_date(b, y)
            if occ is not None and occ == target_date:
                matches.append((b, occ))
                break
    if not matches:
        print(f"北京时间 {target_date}（{mode}）无匹配生日，跳过发信。")
        return None, None, []

    names_str = "、".join(p["name"] for p, _ in matches)
    date_label = target_date.strftime("%Y年%m月%d日")
    if mode == "advance":
        subject = f"生日提醒：{advance_days}天后是 {names_str} 的生日"
        header = f"{advance_days}天后（{date_label}）是以下朋友的生日：\n"
        age_label = "即将年满"
    else:
        subject = f"生日提醒：今天是 {names_str} 的生日！"
        header = f"今天（{date_label}）是以下朋友的生日：\n"
        age_label = "今年满"

    lines = [header]
    for p, occ in matches:
        birth_year = int(p["solar"][:4])
        age = occ.year - birth_year
        block = (
            f"姓名：{p['name']}\n"
            f"生日：{occ.strftime('%Y-%m-%d')}（{age_label} {age} 岁）"
        )
        if p["lunar"]:
            block += f"\n农历：{p['lunar']}"
        lines.append(block + "\n")

    lines.append("记得送上祝福！")
    return subject, "\n".join(lines), [p for p, _ in matches]


# --------------------------------------------------------------------------- #
# Delivery
# --------------------------------------------------------------------------- #
def _smtp_port() -> int:
    raw = os.environ.get("SMTP_PORT", "").strip() or str(DEFAULT_SMTP_PORT)
    try:
        port = int(raw)
    except ValueError:
        raise ValueError(f"SMTP_PORT 必须是数字，当前为：{raw}")
    if not (1 <= port <= 65535):
        raise ValueError(f"SMTP_PORT 超出范围：{port}")
    return port


def send_email(subject: str, body: str) -> None:
    """Send a UTF-8 plain-text email over SMTP SSL, with one retry."""
    sender = os.environ.get("SMTP_EMAIL", "").strip()
    auth_code = os.environ.get("SMTP_PASSWORD", "").strip()
    host = os.environ.get("SMTP_HOST", "").strip() or DEFAULT_SMTP_HOST
    port = _smtp_port()
    sender_name = os.environ.get("SENDER_NAME", "").strip() or DEFAULT_SENDER_NAME
    recipients = parse_recipients(os.environ.get("TO_EMAIL", ""), sender)

    if not sender or not auth_code:
        raise RuntimeError("请先在 GitHub Secrets 中配置 SMTP_EMAIL 和 SMTP_PASSWORD。")
    if not EMAIL_RE.match(sender):
        raise ValueError(f"发件邮箱格式不合法：{sender}")

    msg = MIMEText(body, "plain", "utf-8")
    msg["From"] = formataddr((str(Header(sender_name, "utf-8")), sender))
    msg["To"] = ", ".join(recipients)
    msg["Subject"] = str(Header(subject, "utf-8"))

    last_error: Exception | None = None
    for attempt in range(1, 3):  # 2 attempts
        try:
            with smtplib.SMTP_SSL(host, port, timeout=30) as server:
                server.login(sender, auth_code)
                server.sendmail(sender, recipients, msg.as_string())
            print(f"已发送邮件至 {', '.join(recipients)}：{subject}")
            return
        except Exception as exc:  # noqa: BLE001 - retry any transient SMTP failure
            last_error = exc
            print(f"第 {attempt} 次发信失败：{exc}", file=sys.stderr)
    raise RuntimeError(f"发信失败（已重试 2 次）：{last_error}")


def main() -> None:
    args = sys.argv[1:]
    dry_run = "--dry-run" in args
    mode = next((a for a in args if a in ("today", "advance", "test")), "today")
    advance_days = int(os.environ.get("ADVANCE_DAYS", "").strip() or DEFAULT_ADVANCE_DAYS)

    birthdays = load_birthdays(allow_example=(dry_run or mode == "test"))
    if not birthdays:
        print("生日名单为空，跳过运行。")
        return

    now_cst = datetime.now(CST)
    subject, body, matches = build_message(birthdays, mode, now_cst.date(), advance_days)
    if not matches or subject is None or body is None:
        return

    if dry_run:
        print(f"[DRY-RUN] mode={mode} | count={len(birthdays)} | cst={now_cst.isoformat()}")
        print(f"Subject: {subject}\n{body}")
        return

    send_email(subject, body)


if __name__ == "__main__":
    main()
