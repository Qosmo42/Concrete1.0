"""Email notification service supporting Resend, SendGrid, SMTP, and local log simulation."""
from __future__ import annotations
import email.mime.multipart
import email.mime.text
import json
import logging
import smtplib
import urllib.request
import urllib.error
from datetime import datetime
from config import settings

logger = logging.getLogger("email_service")
logging.basicConfig(level=logging.INFO)

def _get_status_badge_color(status: str) -> str:
    s = status.lower()
    if s in ("done", "released", "closed", "resolved"):
        return "#177d52"
    if s in ("in progress", "development", "planned"):
        return "#2563eb"
    if s in ("under review", "triaged", "qa"):
        return "#7c3aed"
    if s in ("rejected", "declined"):
        return "#dc2626"
    return "#4b5563"

def _generate_confirmation_html(customer_name: str, feedback_id: str, title: str, status: str, summary: str) -> str:
    color = _get_status_badge_color(status)
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Feedback Received - {feedback_id}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #15231f;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 30px 15px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="580" border="0" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: #ffffff; border-radius: 12px; border: 1px solid #dce6e0; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
          <!-- Header -->
          <tr>
            <td style="background-color: #11221c; padding: 24px 30px; text-align: left;">
              <span style="font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">
                Relay<span style="color: #64d898;">IQ</span>
              </span>
              <span style="display: block; font-size: 10px; color: #78998a; font-family: monospace; letter-spacing: 0.12em; margin-top: 4px;">PRODUCT FEEDBACK LIFECYCLE</span>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 30px;">
              <h2 style="font-size: 20px; font-weight: 700; margin: 0 0 12px; color: #11221c;">We received your feedback, {customer_name or 'there'}!</h2>
              <p style="font-size: 14px; line-height: 1.6; color: #50635a; margin: 0 0 20px;">
                Thank you for helping us improve. Your feedback has been logged into our lifecycle tracker and assigned ticket ID <strong>{feedback_id}</strong>.
              </p>
              
              <div style="background-color: #f8faf9; border: 1px solid #e2ece6; border-radius: 8px; padding: 20px; margin: 0 0 24px;">
                <div style="font-size: 11px; font-weight: 700; color: #788b83; text-transform: uppercase; font-family: monospace; margin-bottom: 6px;">Feedback Title</div>
                <div style="font-size: 15px; font-weight: 600; color: #15231f; margin-bottom: 14px;">{title}</div>
                
                <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #e8f0eb; padding-top: 12px;">
                  <div>
                    <span style="font-size: 11px; color: #788b83;">Current Status:</span>
                    <span style="display: inline-block; background-color: {color}; color: #ffffff; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-left: 6px;">{status}</span>
                  </div>
                  <span style="font-size: 11px; color: #85968e; font-family: monospace;">ID: {feedback_id}</span>
                </div>
              </div>

              {f'<p style="font-size: 13px; color: #5e7167; line-height: 1.5; margin: 0 0 20px; background: #edf6f0; padding: 12px; border-radius: 6px;"><strong>AI Summary:</strong> {summary}</p>' if summary else ''}

              <p style="font-size: 13px; line-height: 1.6; color: #697d73; margin: 0;">
                You will automatically receive email notifications as our product and engineering teams review, plan, and work on your request.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #f8faf9; border-top: 1px solid #e8eeea; padding: 18px 30px; text-align: center;">
              <p style="font-size: 11px; color: #85968e; margin: 0;">
                Powered by RelayIQ Feedback Operations &bull; Real-time status lifecycle updates
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

def _generate_status_update_html(customer_name: str, feedback_id: str, title: str, old_status: str, new_status: str, note: str, changed_at: str) -> str:
    color = _get_status_badge_color(new_status)
    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Status Update: {title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #15231f;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f4f7f5; padding: 30px 15px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="580" border="0" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: #ffffff; border-radius: 12px; border: 1px solid #dce6e0; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
          <!-- Header -->
          <tr>
            <td style="background-color: #11221c; padding: 24px 30px; text-align: left;">
              <span style="font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">
                Relay<span style="color: #64d898;">IQ</span>
              </span>
              <span style="display: block; font-size: 10px; color: #78998a; font-family: monospace; letter-spacing: 0.12em; margin-top: 4px;">STATUS TIMELINE UPDATE</span>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding: 30px;">
              <span style="display: inline-block; background-color: #e5f7ed; color: #167a4d; font-size: 11px; font-weight: 700; font-family: monospace; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">TIMELINE UPDATE &bull; {feedback_id}</span>
              <h2 style="font-size: 20px; font-weight: 700; margin: 0 0 12px; color: #11221c;">Status changed to: <span style="color: {color};">{new_status}</span></h2>
              <p style="font-size: 14px; line-height: 1.6; color: #50635a; margin: 0 0 20px;">
                Hello {customer_name or 'there'}, your submitted feedback has moved to the next stage in our lifecycle.
              </p>
              
              <div style="background-color: #f8faf9; border: 1px solid #e2ece6; border-radius: 8px; padding: 20px; margin: 0 0 20px;">
                <div style="font-size: 11px; font-weight: 700; color: #788b83; text-transform: uppercase; font-family: monospace; margin-bottom: 6px;">Feedback Title</div>
                <div style="font-size: 15px; font-weight: 600; color: #15231f; margin-bottom: 16px;">{title}</div>
                
                <!-- Progression line -->
                <div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: #6b7d74; margin-bottom: 14px;">
                  <span style="text-decoration: line-through; color: #94a39b;">{old_status or 'Previous'}</span>
                  <span style="color: #15231f; font-weight: bold;">&rarr;</span>
                  <span style="background-color: {color}; color: #ffffff; font-weight: 700; padding: 3px 10px; border-radius: 999px;">{new_status}</span>
                </div>

                {f'<div style="background-color: #ffffff; border-left: 3px solid {color}; padding: 12px 14px; border-radius: 4px; font-size: 13px; color: #374740; line-height: 1.5; margin-top: 10px;"><strong>Note from Product Team:</strong><br/>{note}</div>' if note else ''}
              </div>

              <p style="font-size: 12px; color: #85968e; margin: 0;">
                Updated on: {changed_at}
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color: #f8faf9; border-top: 1px solid #e8eeea; padding: 18px 30px; text-align: center;">
              <p style="font-size: 11px; color: #85968e; margin: 0;">
                Powered by RelayIQ Feedback Operations &bull; Real-time status lifecycle updates
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

def _send_via_resend(to_email: str, subject: str, html_content: str) -> bool:
    url = "https://api.resend.com/emails"
    headers = {
        "Authorization": f"Bearer {settings.RESEND_API_KEY}",
        "Content-Type": "application/json"
    }
    payload = json.dumps({
        "from": settings.EMAILS_FROM,
        "to": [to_email],
        "subject": subject,
        "html": html_content
    }).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            logger.info(f"Resend email dispatched to {to_email} (status: {resp.status})")
            return True
    except Exception as e:
        logger.error(f"Resend dispatch error: {e}")
        return False

def _send_via_sendgrid(to_email: str, subject: str, html_content: str) -> bool:
    url = "https://api.sendgrid.com/v3/mail/send"
    headers = {
        "Authorization": f"Bearer {settings.SENDGRID_API_KEY}",
        "Content-Type": "application/json"
    }
    payload = json.dumps({
        "personalizations": [{"to": [{"email": to_email}]}],
        "from": {"email": settings.EMAILS_FROM.split("<")[-1].replace(">", "").strip() or "notifications@relayiq.com"},
        "subject": subject,
        "content": [{"type": "text/html", "value": html_content}]
    }).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            logger.info(f"SendGrid email dispatched to {to_email} (status: {resp.status})")
            return True
    except Exception as e:
        logger.error(f"SendGrid dispatch error: {e}")
        return False

def _send_via_smtp(to_email: str, subject: str, html_content: str) -> bool:
    try:
        msg = email.mime.multipart.MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = settings.EMAILS_FROM
        msg["To"] = to_email
        msg.attach(email.mime.text.MIMEText(html_content, "html"))
        
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10)
        if settings.SMTP_TLS:
            server.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.sendmail(settings.EMAILS_FROM, [to_email], msg.as_string())
        server.quit()
        logger.info(f"SMTP email dispatched to {to_email}")
        return True
    except Exception as e:
        logger.error(f"SMTP dispatch error: {e}")
        return False

def dispatch_email(to_email: str, subject: str, html_content: str) -> bool:
    """Dispatches email via available configured provider, or logs simulation cleanly."""
    if not to_email or "@" not in to_email:
        logger.warning(f"Invalid recipient email: {to_email}")
        return False

    # 1. Resend API
    if settings.RESEND_API_KEY:
        return _send_via_resend(to_email, subject, html_content)

    # 2. SendGrid API
    if settings.SENDGRID_API_KEY:
        return _send_via_sendgrid(to_email, subject, html_content)

    # 3. SMTP
    if settings.SMTP_HOST and settings.SMTP_USER:
        return _send_via_smtp(to_email, subject, html_content)

    # 4. Fallback Simulator (Zero-config local/demo mode)
    logger.info(
        f"\n==================== [SIMULATED EMAIL DISPATCH] ====================\n"
        f"To: {to_email}\n"
        f"From: {settings.EMAILS_FROM}\n"
        f"Subject: {subject}\n"
        f"Provider: (Local simulation - configure RESEND_API_KEY / SMTP for live delivery)\n"
        f"Status: Delivered successfully (simulated)\n"
        f"===================================================================="
    )
    return True

def send_feedback_confirmation(customer_email: str, customer_name: str, feedback_id: str, title: str, status: str, summary: str = ""):
    """Send submission confirmation to customer."""
    subject = f"Feedback Received [{feedback_id}]: {title}"
    html = _generate_confirmation_html(customer_name, feedback_id, title, status, summary)
    return dispatch_email(customer_email, subject, html)

def send_status_update(customer_email: str, customer_name: str, feedback_id: str, title: str, old_status: str, new_status: str, note: str = "", changed_at: str = ""):
    """Send status change notification to customer."""
    subject = f"Update on [{feedback_id}]: Status is now {new_status}"
    if not changed_at:
        changed_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    html = _generate_status_update_html(customer_name, feedback_id, title, old_status, new_status, note, changed_at)
    return dispatch_email(customer_email, subject, html)
