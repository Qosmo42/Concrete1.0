"""Email (IMAP/SMTP), Windows Toast notifications, and webhook messaging tools."""

from __future__ import annotations

import email
import imaplib
import platform
import smtplib
import subprocess
from email.header import decode_header
from email.message import EmailMessage

import httpx

from assistant.config import EmailConfig


def _decode_hdr(value: str | None) -> str:
    if not value:
        return ""
    parts = decode_header(value)
    decoded = []
    for chunk, enc in parts:
        if isinstance(chunk, bytes):
            decoded.append(chunk.decode(enc or "utf-8", errors="replace"))
        else:
            decoded.append(str(chunk))
    return "".join(decoded)


def read_recent_emails(cfg: EmailConfig, limit: int = 5, folder: str = "INBOX") -> str:
    """Read recent emails from the configured IMAP mailbox."""
    if not cfg.email_user or not cfg.email_password or not cfg.imap_host:
        return (
            "Email is not configured. Set IMAP_HOST, EMAIL_USER, and EMAIL_PASSWORD in your local .env file."
        )
    try:
        with imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port) as mail:
            mail.login(cfg.email_user, cfg.email_password)
            mail.select(folder)
            status, data = mail.search(None, "ALL")
            if status != "OK" or not data or not data[0]:
                return "No emails found."
            ids = data[0].split()[-limit:]
            results = []
            for msg_id in reversed(ids):
                _, msg_data = mail.fetch(msg_id, "(RFC822)")
                raw_bytes = msg_data[0][1]
                msg = email.message_from_bytes(raw_bytes)
                subject = _decode_hdr(msg.get("Subject"))
                sender = _decode_hdr(msg.get("From"))
                date = msg.get("Date", "")
                results.append(f"From: {sender}\nDate: {date}\nSubject: {subject}\n---")
            return "\n".join(results)
    except Exception as exc:
        return f"Error reading emails: {exc}"


def send_email(cfg: EmailConfig, to_address: str, subject: str, body: str) -> str:
    """Send an email using local SMTP configuration."""
    if not cfg.email_user or not cfg.email_password or not cfg.smtp_host:
        return (
            "SMTP is not configured. Set SMTP_HOST, EMAIL_USER, and EMAIL_PASSWORD in your local .env file."
        )
    try:
        msg = EmailMessage()
        msg["From"] = cfg.email_user
        msg["To"] = to_address
        msg["Subject"] = subject
        msg.set_content(body)

        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=20) as server:
            server.starttls()
            server.login(cfg.email_user, cfg.email_password)
            server.send_message(msg)
        return f"Email sent to '{to_address}' with subject '{subject}'."
    except Exception as exc:
        return f"Error sending email: {exc}"


def send_windows_notification(title: str, message: str) -> str:
    """Display a Windows desktop notification (via PowerShell BurntToast or BalloonTip)."""
    if platform.system().lower() != "windows":
        return f"[Notification Preview] {title}: {message}"

    ps_script = f"""
    Add-Type -AssemblyName System.Windows.Forms
    $notify = New-Object System.Windows.Forms.NotifyIcon
    $notify.Icon = [System.Drawing.SystemIcons]::Information
    $notify.Visible = $true
    $notify.ShowBalloonTip(5000, "{title.replace('"', "'")}", "{message.replace('"', "'")}", [System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Seconds 1
    """
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
            capture_output=True,
            timeout=10,
        )
        return f"Displayed Windows notification: '{title}'."
    except Exception as exc:
        return f"Error showing notification: {exc}"


def send_webhook_message(cfg: EmailConfig, message: str, webhook_url: str = "") -> str:
    """Send a message to a configured Slack/Discord/ntfy/local webhook URL."""
    url = webhook_url or cfg.webhook_url
    if not url:
        return "No webhook URL provided or configured in MESSAGING_WEBHOOK_URL."
    try:
        resp = httpx.post(url, json={"content": message, "text": message}, timeout=10)
        return f"Webhook responded with HTTP {resp.status_code}."
    except Exception as exc:
        return f"Error posting to webhook: {exc}"
