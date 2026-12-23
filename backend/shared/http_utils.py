import json, base64, logging, os, re
from urllib.parse import parse_qs
from .config import Problem, uid, require
from .s3_store import encode


def gateway(event, dispatch):
    rid = uid()
    headers = {k.lower(): str(v) for k, v in (event.get("headers") or {}).items()}
    origin = headers.get("origin", "")
    out = {
        "content-type": "application/json",
        "x-request-id": rid,
        "cache-control": "no-store",
        "vary": "Origin",
        "x-content-type-options": "nosniff",
    }
    if origin and origin in (os.getenv("FRONTEND_URL"), "http://localhost:5173"):
        out.update(
            {
                "access-control-allow-origin": origin,
                "access-control-allow-headers": "authorization,content-type",
                "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
            }
        )

    def respond(status, data):
        return dict(
            statusCode=status,
            headers=out,
            body=encode(data).decode() if status != 204 else "",
            isBase64Encoded=False,
        )

    try:
        context = event.get("requestContext", {}).get("http", {})
        method = context.get("method")
        path = event.get("rawPath", "").rstrip("/")
        require(
            event.get("version") == "2.0" and re.fullmatch(r"/[a-zA-Z0-9_/-]{1,400}", path),
            "Invalid path",
            404,
        )
        if method == "OPTIONS":
            return respond(204, {})
        require(method in ("GET", "POST", "PUT", "PATCH", "DELETE"), "Method not allowed", 405)
        values = parse_qs(event.get("rawQueryString") or "", max_num_fields=16, keep_blank_values=True)
        require(all(len(v) == 1 for v in values.values()))
        body = event.get("body") or ""
        require(len(body) < 256000, "JSON request too large", 413)
        data = {}
        if body:
            require(
                headers.get("content-type", "").split(";")[0].strip().lower() == "application/json",
                "Use application/json",
                415,
            )
            data = json.loads(
                base64.b64decode(body, validate=True).decode() if event.get("isBase64Encoded") else body
            )
            encode(data)
            require(type(data) == dict and "user_id" not in data)
        status, result = dispatch(
            method,
            path,
            data,
            {k: v[0] for k, v in values.items()},
            headers.get("authorization", ""),
            context.get("sourceIp", "local"),
        )
        return respond(status, result)
    except Problem as e:
        code, msg = e.code, str(e)
    except (TypeError, ValueError, KeyError, RecursionError, OverflowError):
        code, msg = 400, "Check request fields and encoding"
    except Exception as e:
        logging.error(json.dumps(dict(request_id=rid, error=type(e).__name__)))
        code, msg = 503, "Service unavailable. Retry later."
    return respond(code, dict(detail=msg, request_id=rid))
