#!/usr/bin/env python3
"""
shield_audit.py — Launch Shield Pro (Starlake)
Defensive pre-launch security auditor covering the 27-point web/app checklist.
Supports local files, folders, .zip archives, static .apk metadata checks,
and read-only HTTP security header self-checks for authorized apps you own.

Zero mandatory external dependencies (pure Python 3 stdlib).
Outputs structured JSON and clean formatted Arabic `ثغرات.txt` reports.
Copyright (c) 2026 Starlake (mrxmrx-gsheu3) — MIT License.
"""

from __future__ import annotations

import argparse
import json
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

CHECKLIST_27 = [
    (1, "Authentication & Login Hardening", "تأمين تسجيل الدخول ومنع المحاولات المتكررة"),
    (2, "Keep API Keys Server-Side", "إخفاء مفاتيح API على السيرفر فقط"),
    (3, "Database Least-Privilege Permissions", "قفل صلاحيات قاعدة البيانات"),
    (4, "Enforce HTTPS / TLS", "فرض اتصال HTTPS المشفّر"),
    (5, "Strong Password Hashing (Argon2id/bcrypt)", "تشفير كلمات المرور بخوارزمية قوية"),
    (6, "Server-Side Input Validation", "التحقق من المدخلات على السيرفر"),
    (7, "Prevent XSS & Unsafe HTML Sinks", "منع ثغرات XSS"),
    (8, "Security & Auth Event Logging", "تسجيل الأحداث والنشاط المشبوه"),
    (9, "Protect Admin Routes", "قفل صفحات الإدارة /admin للمسؤولين فقط"),
    (10, "Parameterized SQL Queries", "استخدام استعلامات SQL محمية (Parameterized)"),
    (11, "Review Environment Variables (.env)", "مراجعة متغيرات البيئة"),
    (12, "Rate Limiting on Auth & APIs", "تحديد عدد الطلبات (Rate Limiting)"),
    (13, "Restrict CORS Origins", "تقييد إعدادات CORS"),
    (14, "HTTP Security Headers (CSP/HSTS/XFO)", "إضافة ترويسات الأمان"),
    (15, "Secure Session Cookies", "تأمين الكوكيز (HttpOnly/Secure/SameSite)"),
    (16, "CSRF Protection", "إضافة حماية CSRF"),
    (17, "Short-Lived Password Reset Links", "تحديد صلاحية روابط الاستعادة"),
    (18, "File Upload Type & Size Limits", "تقييد نوع وحجم الملفات المرفوعة"),
    (19, "Server-Side Price & Amount Checks", "التحقق من الأسعار على السيرفر"),
    (20, "Disable DEBUG Mode in Production", "تعطيل وضع Debug في الإنتاج"),
    (21, "Update Vulnerable Dependencies", "تحديث المكتبات المصابة"),
    (22, "Remove Unused Packages", "حذف الحزم الزائدة"),
    (23, "Block Exposed Sensitive Files", "فحص وإخفاء الملفات المكشوفة (.env/.git/backup)"),
    (24, "Scan Git History for Secrets", "فحص سجل Git للأسرار"),
    (25, "Revoke & Rotate Leaked Keys", "إلغاء واستبدال المفاتيح المسرّبة"),
    (26, "Comprehensive Trust-Boundary Review", "مراجعة أمنية شاملة"),
    (27, "Verify Fixes & Export Audit Report", "اختبار كل إصلاح وتصدير التقرير"),
]

STATIC_RULES = [
    ("HIGH", "Hardcoded Secret / API Key", "مفتاح API أو سر برمجي مكشوف داخل الكود", re.compile(r"(?i)(sk_live_[0-9a-zA-Z]{10,}|AIza[0-9A-Za-z\-_]{20,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16}|api[_-]?key\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"])"), "انقل المفتاح إلى متغيرات البيئة (.env) على السيرفر وألغِ المفتاح المسرّب."),
    ("MEDIUM", "Debug Mode Enabled", "وضع التطوير (DEBUG) مفعّل في الكود", re.compile(r"(?i)\bdebug\s*[:=]\s*(true|1)\b|android:debuggable=\"true\""), "عطّل DEBUG في نسخة الإنتاج لمنع تسريب تفاصيل النظام."),
    ("MEDIUM", "Wildcard CORS Origin", "إعداد CORS يسمح لجميع النطاقات (*)", re.compile(r"(?i)(access-control-allow-origin['\"]?\s*[:=]\s*['\"]\*['\"]|origin\s*[:=]\s*['\"]\*['\"])"), "حدد النطاقات الموثوقة فقط بدلاً من *."),
    ("HIGH", "Unsafe Eval / Dynamic Execution", "استخدام دالة تنفيذ ديناميكي خطيرة (eval/exec)", re.compile(r"\b(eval|exec)\s*\("), "تجنّب تنفيذ النصوص الديناميكية واستبدلها بتحليل آمن (JSON / allow-list)."),
    ("HIGH", "DOM XSS Sink", "إدخال HTML خام قد يسبب ثغرة XSS", re.compile(r"\b(innerHTML\s*=|dangerouslySetInnerHTML|document\.write\s*\()"), "استخدم textContent أو مكتبة تعقيم موثوقة مثل DOMPurify."),
    ("MEDIUM", "Weak Hashing Algorithm", "استخدام خوارزمية تجزئة ضعيفة (MD5 / SHA1)", re.compile(r"(?i)\b(md5|sha1)\s*\("), "استخدم Argon2id أو bcrypt لكلمات المرور وSHA-256 للسلامة."),
    ("LOW", "Cleartext HTTP Endpoint", "رابط HTTP غير مشفر داخل الكود", re.compile(r"http://(?!localhost|127\.0\.0\.1|0\.0\.0\.0)[a-zA-Z0-9.\-]+"), "استخدم HTTPS بدلاً من HTTP لحماية البيانات أثناء النقل."),
    ("HIGH", "Possible SQL String Concatenation", "بناء استعلام SQL بدمج النصوص مباشرة", re.compile(r"(?i)(SELECT|INSERT|UPDATE|DELETE).*(\+\s*[a-zA-Z_]|f['\"].*\{)"), "استخدم استعلامات مهيأة (Parameterized Queries)."),
]

SENSITIVE_FILENAMES = (".env", ".git/config", "id_rsa", "backup.sql", "dump.sql", "credentials.json")
TEXT_EXTS = {".py", ".js", ".ts", ".jsx", ".tsx", ".html", ".css", ".json", ".yml", ".yaml", ".env", ".xml", ".md", ".txt", ".php", ".go", ".rb", ".java", ".kt", ".sh", ".config", ".ini"}
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build"}


def add_finding(findings: list[dict[str, str]], severity: str, title: str, title_ar: str, location: str, evidence: str, fix: str) -> None:
    findings.append({
        "severity": severity,
        "title": title,
        "title_ar": title_ar,
        "location": location,
        "evidence": evidence[:140].strip(),
        "fix": fix,
    })


def scan_text(text: str, location: str, findings: list[dict[str, str]]) -> None:
    for line_no, line in enumerate(text.splitlines(), 1):
        if len(line) > 500:
            continue
        for sev, title, title_ar, pat, fix in STATIC_RULES:
            if pat.search(line):
                add_finding(findings, sev, title, title_ar, f"{location}:{line_no}", line, fix)


def scan_archive(path: Path, findings: list[dict[str, str]]) -> int:
    count = 0
    with zipfile.ZipFile(path, "r") as zf:
        for info in zf.infolist():
            if info.is_dir() or info.file_size > 2_000_000:
                continue
            name = info.filename
            low = name.lower()
            count += 1
            if any(low.endswith(s) for s in SENSITIVE_FILENAMES):
                add_finding(
                    findings,
                    "HIGH",
                    "Sensitive File Inside Archive",
                    "ملف حساس مضغوط داخل الأرشيف",
                    f"{path.name}!/{name}",
                    f"Entry size: {info.file_size} bytes",
                    "احذف الملفات الحساسة (.env / النسخ الاحتياطية / المفاتيح) قبل المشاركة أو النشر.",
                )
            ext = Path(name).suffix.lower()
            if ext in TEXT_EXTS or low.endswith("androidmanifest.xml"):
                raw = zf.read(info.filename)
                text = raw.decode("utf-8", errors="ignore")
                if low.endswith("androidmanifest.xml"):
                    if "usescleartexttraffic" in text.lower() or "debuggable" in text.lower():
                        add_finding(
                            findings,
                            "MEDIUM",
                            "APK Manifest Flag Review",
                            "إعدادات AndroidManifest.xml تحتاج مراجعة",
                            f"{path.name}!/{name}",
                            "Detected cleartext/debuggable indicator string",
                            "تأكد من تعطيل debuggable=false وusesCleartextTraffic=false في نسخة الإنتاج.",
                        )
                scan_text(text, f"{path.name}!/{name}", findings)
    return count


def scan_target(target: str) -> dict[str, Any]:
    p = Path(target)
    if not p.exists():
        raise FileNotFoundError(f"Path not found: {target}")
    findings: list[dict[str, str]] = []
    scanned = 0

    if p.is_file():
        if p.suffix.lower() in (".zip", ".apk", ".jar", ".whl"):
            scanned = scan_archive(p, findings)
        else:
            scanned = 1
            scan_text(p.read_text(encoding="utf-8", errors="ignore"), p.name, findings)
    else:
        for f in sorted(p.rglob("*")):
            if any(part in SKIP_DIRS for part in f.parts):
                continue
            if not f.is_file() or f.stat().st_size > 2_000_000:
                continue
            rel = str(f.relative_to(p))
            if any(rel.lower().endswith(s) for s in SENSITIVE_FILENAMES):
                add_finding(findings, "HIGH", "Sensitive File Present", "ملف حساس داخل المشروع", rel, f"{f.stat().st_size} bytes", "تأكد من إضافته إلى .gitignore وعدم نشره للعامة.")
            if f.suffix.lower() in TEXT_EXTS:
                scanned += 1
                scan_text(f.read_text(encoding="utf-8", errors="ignore"), rel, findings)

    return summarize(str(p), "static", scanned, findings)


def check_url_headers(url: str) -> dict[str, Any]:
    """Read-only defensive HTTP header & accidental exposure self-check."""
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    parsed = urllib.parse.urlparse(url)
    base = f"{parsed.scheme}://{parsed.netloc}"
    findings: list[dict[str, str]] = []
    ctx = ssl.create_default_context()

    def _fetch(target_url: str) -> tuple[int, dict[str, str]]:
        req = urllib.request.Request(target_url, method="GET", headers={"User-Agent": "LaunchShieldPro/1.0 (Defensive Self-Audit)"})
        with urllib.request.urlopen(req, timeout=8, context=ctx) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}

    if parsed.scheme == "http":
        add_finding(findings, "HIGH", "HTTP Used Instead of HTTPS", "الموقع لا يستخدم HTTPS افتراضياً", url, parsed.scheme, "فعّل التحويل التلقائي من HTTP إلى HTTPS.")

    status, headers = _fetch(url)
    req_headers = [
        ("strict-transport-security", "MEDIUM", "Missing HSTS Header", "ترويسة HSTS غير موجودة", "أضف Strict-Transport-Security: max-age=31536000; includeSubDomains."),
        ("content-security-policy", "MEDIUM", "Missing CSP Header", "ترويسة CSP غير موجودة", "أضف Content-Security-Policy لمنع تنفيذ سكربتات غير موثوقة."),
        ("x-frame-options", "LOW", "Missing X-Frame-Options", "ترويسة X-Frame-Options غير موجودة", "أضف X-Frame-Options: DENY أو SAMEORIGIN."),
        ("x-content-type-options", "LOW", "Missing X-Content-Type-Options", "ترويسة X-Content-Type-Options غير موجودة", "أضف X-Content-Type-Options: nosniff."),
    ]
    for h, sev, t, ta, fix in req_headers:
        if h not in headers:
            add_finding(findings, sev, t, ta, base, f"HTTP {status} missing header '{h}'", fix)

    if headers.get("access-control-allow-origin") == "*":
        add_finding(findings, "MEDIUM", "Wildcard CORS Header", "ترويسة CORS تسمح للجميع (*)", base, "Access-Control-Allow-Origin: *", "قيّد CORS للنطاقات المصرح بها فقط.")

    set_cookie = headers.get("set-cookie", "")
    if set_cookie and ("httponly" not in set_cookie.lower() or "secure" not in set_cookie.lower()):
        add_finding(findings, "MEDIUM", "Cookie Missing Security Flags", "الكوكيز تفتقد خصائص الحماية", base, set_cookie, "أضف HttpOnly وSecure وSameSite=Lax للكوكيز الحساسة.")

    # Non-destructive accidental exposure check on the owner's own site
    exposed_paths = ["/.env", "/.git/config", "/backup.sql", "/admin"]
    for ep in exposed_paths:
        try:
            st, _ = _fetch(base + ep)
            if st == 200:
                sev = "HIGH" if ep in ("/.env", "/.git/config", "/backup.sql") else "LOW"
                note = "تحقق أن صفحة /admin محمية بتسجيل دخول وصلاحيات مسؤول." if ep == "/admin" else "امنع الوصول العام لهذا الملف فوراً من إعدادات السيرفر."
                add_finding(findings, sev, f"Public Path Accessible: {ep}", f"المسار العام قابل للوصول: {ep}", base + ep, f"HTTP {st}", note)
        except Exception:
            pass

    return summarize(url, "url-headers", 1 + len(exposed_paths), findings)


def summarize(target: str, mode: str, scanned: int, findings: list[dict[str, str]]) -> dict[str, Any]:
    counts = {"HIGH": 0, "MEDIUM": 0, "LOW": 0}
    for f in findings:
        counts[f["severity"]] = counts.get(f["severity"], 0) + 1
    penalty = counts["HIGH"] * 18 + counts["MEDIUM"] * 8 + counts["LOW"] * 3
    score = max(0, 100 - penalty)
    return {
        "target": target,
        "mode": mode,
        "items_scanned": scanned,
        "security_score": score,
        "counts": counts,
        "total_findings": len(findings),
        "findings": findings,
    }


def render_arabic_txt(report: dict[str, Any]) -> str:
    """Format findings cleanly into the requested Arabic `ثغرات.txt` layout with ___ dividers."""
    lines = [
        "تقرير فحص الأمان الدفاعي — Launch Shield Pro (Starlake)",
        f"الهدف: {report['target']}",
        f"نوع الفحص: {report['mode']} | العناصر المفحوصة: {report['items_scanned']}",
        f"تقييم الأمان: {report['security_score']}/100 | الإجمالي: {report['total_findings']}",
        f"عالي (HIGH): {report['counts']['HIGH']} | متوسط (MEDIUM): {report['counts']['MEDIUM']} | منخفض (LOW): {report['counts']['LOW']}",
        "____________________________________________________________",
    ]
    if not report["findings"]:
        lines.append("لا توجد ملاحظات أمنية بارزة في الفحص السكوني الأساسي.")
        lines.append("____________________________________________________________")
        return "\n".join(lines) + "\n"

    for i, f in enumerate(report["findings"], 1):
        lines.extend([
            f"ملاحظة رقم #{i} [{f['severity']}]",
            f"العنوان: {f['title_ar']} ({f['title']})",
            f"المكان: {f['location']}",
            f"الدليل: {f['evidence']}",
            f"الإصلاح المقترح: {f['fix']}",
            "____________________________________________________________",
        ])
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Launch Shield Pro — Defensive Pre-Launch Security Auditor")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("checklist", help="Print the 27-point pre-launch security checklist")

    ps = sub.add_parser("scan", help="Static defensive scan of a file, folder, .zip, or .apk")
    ps.add_argument("path")
    ps.add_argument("--out-txt", default="", help="Optional path to save formatted Arabic ثغرات.txt report")

    pu = sub.add_parser("url", help="Read-only HTTP security header self-check on an authorized URL you own")
    pu.add_argument("url")
    pu.add_argument("--out-txt", default="", help="Optional path to save formatted Arabic ثغرات.txt report")

    args = parser.parse_args()

    if args.cmd == "checklist":
        print(json.dumps([{"id": n, "en": en, "ar": ar} for n, en, ar in CHECKLIST_27], indent=2, ensure_ascii=False))
        return 0

    if args.cmd == "scan":
        rep = scan_target(args.path)
        if args.out_txt:
            Path(args.out_txt).write_text(render_arabic_txt(rep), encoding="utf-8")
        print(json.dumps(rep, indent=2, ensure_ascii=False))
        return 0

    if args.cmd == "url":
        rep = check_url_headers(args.url)
        if args.out_txt:
            Path(args.out_txt).write_text(render_arabic_txt(rep), encoding="utf-8")
        print(json.dumps(rep, indent=2, ensure_ascii=False))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
