"""
Email service using Flask-Mail.

Honestly reports `delivery_status="smtp_not_configured"` when SMTP credentials
are not set in environment variables — never claims an email was sent when it
was not.
"""

from __future__ import annotations

import logging
from typing import Any, Dict

from flask_mail import Message

from app.config import BaseConfig
from app.extensions import mail

logger = logging.getLogger(__name__)


class EmailService:
    def __init__(self, config: BaseConfig):
        self.config = config

    def _send(self, recipient: str, subject: str, body: str) -> Dict[str, Any]:
        if not self.config.mail_configured:
            logger.info(
                "SMTP not configured; skipping real email delivery to %s (subject=%s).",
                recipient,
                subject,
            )
            return {
                "sent": False,
                "delivery_status": "smtp_not_configured",
                "note": "Configure MAIL_SERVER, MAIL_USERNAME, and MAIL_PASSWORD in Backend/.env to enable real email delivery.",
            }
        try:
            msg = Message(
                subject=subject,
                recipients=[recipient],
                body=body,
                sender=self.config.MAIL_DEFAULT_SENDER,
            )
            mail.send(msg)
            return {"sent": True, "delivery_status": "sent"}
        except Exception as exc:
            logger.warning("Failed to send email to %s: %s", recipient, exc)
            return {"sent": False, "delivery_status": "send_failed", "error": str(exc)}

    def send_verification_email(self, email: str, full_name: str, token: str) -> Dict[str, Any]:
        body = (
            f"Hello {full_name},\n\n"
            "Welcome to Clear Air Window. Please verify your email address using this token:\n\n"
            f"{token}\n\n"
            f"This token expires in {self.config.VERIFY_TOKEN_EXPIRES_HOURS} hours.\n"
        )
        return self._send(email, "Clear Air Window — Verify your email", body)

    def send_password_reset_email(self, email: str, full_name: str, token: str) -> Dict[str, Any]:
        body = (
            f"Hello {full_name},\n\n"
            "We received a request to reset your Clear Air Window password. Use this secure token:\n\n"
            f"{token}\n\n"
            f"This token expires in {self.config.RESET_TOKEN_EXPIRES_MINUTES} minutes.\n"
            "If you did not request this, you can safely ignore this message.\n"
        )
        return self._send(email, "Clear Air Window — Password reset request", body)
