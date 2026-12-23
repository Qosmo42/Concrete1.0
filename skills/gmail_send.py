"""
Send email through the Gmail API (needs a one-time setup -- see README).
Without credentials.json it falls back to opening a pre-filled draft in Chrome.
"""
import base64
import mimetypes
import os
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from urllib.parse import quote

import config

CREDENTIALS_FILE = os.path.join(config.BASE_DIR, "credentials.json")
TOKEN_FILE = os.path.join(config.BASE_DIR, "token.json")
SCOPES = ["https://www.googleapis.com/auth/gmail.send"]


def _service():
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from googleapiclient.discovery import build
    creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES) if os.path.exists(TOKEN_FILE) else None
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            creds = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES).run_local_server(port=0)
        with open(TOKEN_FILE, "w") as f:
            f.write(creds.to_json())
    return build("gmail", "v1", credentials=creds)


def send_gmail(to, subject="", body="", attachment_path=None, account=None):
    if not to:
        return {"success": False, "error": "Who should I email?"}
    if attachment_path and not os.path.isfile(attachment_path):
        return {"success": False, "error": f"I can't find the attachment {attachment_path}."}

    if not os.path.exists(CREDENTIALS_FILE) and not os.path.exists(TOKEN_FILE):
        from skills.app_control import open_website
        url = (f"https://mail.google.com/mail/?view=cm&fs=1&to={quote(to)}"
               f"&su={quote(subject or '')}&body={quote(body or '')}")
        res = open_website(url, browser="chrome", account=account)
        if not res["success"]:
            return res
        extra = f" Attach {os.path.basename(attachment_path)} yourself." if attachment_path else ""
        return {"success": True, "contact": to, "draft_only": True,
                "output": f"Gmail isn't set up for automatic sending, so I opened a ready draft to {to}. "
                          f"Press Send.{extra}"}
    try:
        if attachment_path:
            msg = MIMEMultipart()
            msg.attach(MIMEText(body or "", "plain"))
            ctype = mimetypes.guess_type(attachment_path)[0] or "application/octet-stream"
            part = MIMEBase(*ctype.split("/", 1))
            with open(attachment_path, "rb") as f:
                part.set_payload(f.read())
            from email import encoders
            encoders.encode_base64(part)
            part.add_header("Content-Disposition", "attachment", filename=os.path.basename(attachment_path))
            msg.attach(part)
        else:
            msg = MIMEText(body or "", "plain")
        msg["to"], msg["subject"] = to, subject or "(no subject)"
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        sent = _service().users().messages().send(userId="me", body={"raw": raw}).execute()
        if sent.get("id"):
            return {"success": True, "output": f"Email sent to {to}", "contact": to}
        return {"success": False, "error": "Gmail didn't confirm the send."}
    except Exception as e:
        return {"success": False, "contact": to, "error": f"Gmail failed: {str(e).splitlines()[0][:150]}"}
