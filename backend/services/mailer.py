"""Outgoing email over SMTP (any provider: Gmail app password, Brevo, Mailjet, SendGrid SMTP...).

Email is optional. When SMTP is not configured, `send()` returns False and the caller
falls back to showing a copyable link to an administrator. We never pretend an email
was sent.
"""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from flask import current_app

log = logging.getLogger(__name__)


def configured() -> bool:
    c = current_app.config
    return bool(c.get("SMTP_HOST") and c.get("SMTP_FROM"))


def send(to: str, subject: str, body: str) -> bool:
    if not configured() or not to:
        return False
    c = current_app.config
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = c["SMTP_FROM"], to, subject
    msg.set_content(body)
    try:
        if c.get("SMTP_SSL"):
            server = smtplib.SMTP_SSL(c["SMTP_HOST"], c["SMTP_PORT"], timeout=15, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(c["SMTP_HOST"], c["SMTP_PORT"], timeout=15)
            server.starttls(context=ssl.create_default_context())
        with server:
            if c.get("SMTP_USER"):
                server.login(c["SMTP_USER"], c["SMTP_PASSWORD"])
            server.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError) as exc:
        log.warning("Email to %s failed: %s", to, exc)
        return False
