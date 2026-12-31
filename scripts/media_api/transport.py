import json
import mimetypes
import os
import uuid
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .config import MediaError


def origin(url):
    value = urlsplit(url)
    return value.scheme, value.hostname, value.port


class DownloadRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        redirected = super().redirect_request(request, fp, code, msg, headers, newurl)
        if urlsplit(newurl).scheme != "https" and origin(newurl) != origin(request.full_url):
            raise MediaError("Refusing a download redirect to an insecure origin")
        if origin(newurl) != origin(request.full_url):
            redirected.remove_header("Authorization")
        return redirected


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        raise MediaError("API redirected; check base_url instead of forwarding credentials")


class HttpClient:
    def __init__(self, provider):
        self.base_url = provider["base_url"]
        self.key = os.environ.get(provider["api_key_env"], "")
        if not self.key:
            raise MediaError(f"Set {provider['api_key_env']} before making API requests")
        self.timeout = provider.get("request_timeout_seconds", 180)
        self.opener = build_opener(NoRedirect())
        self.downloader = build_opener(DownloadRedirect())

    def url(self, path):
        if not path.startswith("/") or path.startswith("//"):
            raise MediaError("API endpoint paths must start with a single /")
        return self.base_url + path

    def request(self, method, path, payload=None, form=None):
        headers = {"Authorization": f"Bearer {self.key}", "Accept": "application/json"}
        body = None
        if form is not None:
            body, headers["Content-Type"] = form
        elif payload is not None:
            body = json.dumps(payload, ensure_ascii=False).encode()
            headers["Content-Type"] = "application/json"
        request = Request(self.url(path), data=body, headers=headers, method=method)
        # A creation POST is never retried: an ambiguous response may already have incurred a charge.
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                data = json.load(response)
        except HTTPError as exc:
            raise MediaError(f"API HTTP {exc.code}; check credentials, balance, model and parameters in the console") from None
        except (URLError, TimeoutError, OSError, HTTPException):
            raise MediaError("API connection failed or timed out; a submitted generation may already exist") from None
        except (ValueError, UnicodeError):
            raise MediaError("API returned invalid JSON; a submitted generation may already exist") from None
        if not isinstance(data, dict) or (data.get("error") and data.get("status") not in ("failed", "cancelled", "canceled")):
            raise MediaError("API returned an error; inspect the provider console (response details are not logged)")
        return data

    def download(self, url, output):
        parsed = urlsplit(url)
        if parsed.username or parsed.password or parsed.fragment:
            raise MediaError("Invalid download URL")
        if parsed.scheme != "https" and not (parsed.scheme == "http" and origin(url) == origin(self.base_url)):
            raise MediaError("Download URLs must use HTTPS")
        headers = {}
        if origin(url) == origin(self.base_url):
            headers["Authorization"] = f"Bearer {self.key}"
        output = Path(output)
        output.parent.mkdir(parents=True, exist_ok=True)
        temp = output.with_suffix(output.suffix + ".part")
        try:
            with self.downloader.open(Request(url, headers=headers), timeout=self.timeout) as response, temp.open("wb") as target:
                if "json" in response.headers.get("Content-Type", "") or "text/html" in response.headers.get("Content-Type", ""):
                    raise MediaError("Download returned an error document instead of media")
                size = 0
                while chunk := response.read(1024 * 1024):
                    target.write(chunk)
                    size += len(chunk)
                expected = response.headers.get("Content-Length")
                if not size or (expected and size != int(expected)):
                    raise MediaError("Media download is empty or truncated")
            temp.replace(output)
        except (HTTPError, URLError, TimeoutError, OSError, HTTPException):
            raise MediaError("Media download failed; resume the saved task instead of generating again") from None
        finally:
            temp.unlink(missing_ok=True)


def multipart(fields, files):
    boundary = "dh-" + uuid.uuid4().hex
    chunks = []
    for key, value in fields.items():
        chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
    for key, path in files:
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        # Use a fixed filename so user-controlled paths cannot inject multipart headers.
        chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="image{path.suffix}"\r\nContent-Type: {mime}\r\n\r\n'.encode())
        chunks.extend((path.read_bytes(), b"\r\n"))
    chunks.append(f"--{boundary}--\r\n".encode())
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"
