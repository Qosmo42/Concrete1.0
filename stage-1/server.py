"""Stage 1 HTTP service. The request lock covers validation through commit."""

import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, unquote

import domain
import planner
from storage import Event, Journal, encode_json, read_export


ID = re.compile(r"[A-Za-z0-9_.:-]{1,64}")
STATIC_ROLES = {
    ("POST", "/releases"): ("feed",),
    ("POST", "/advisories"): ("feed",),
    ("POST", "/plans"): ("ops",),
    ("POST", "/tokens"): ("ops",),
    ("GET", "/exposures"): ("ops", "team"),
    ("GET", "/summary"): ("ops",),
}
PATH_ROLES = {
    ("GET", "deployments", ""): ("ops", "team"),
    ("POST", "deployments", "/scans"): ("scanner",),
    ("POST", "deployments", "/changes"): ("ops",),
    ("GET", "advisories", ""): ("ops",),
    ("POST", "advisories", "/exploited"): ("feed",),
}
PATH = re.compile(r"/(deployments|advisories)/([^/]+)(/[^/]+)?")
MESSAGES = {
    "validation_failed": "The request is invalid.",
    "unauthenticated": "A current bearer token is required.",
    "forbidden": "This caller cannot make that request.",
    "not_found": "The requested resource was not found.",
    "idempotency_key_reuse": "This key has already been used for a different request.",
    "stale_time": "The request day precedes the latest accepted day.",
    "token_taken": "This token has already been used.",
    "already_planned": "A plan already exists for this day.",
    "already_released": "This package version has already been released.",
    "already_exists": "This advisory already exists.",
    "already_exploited": "This advisory has already been flagged as exploited.",
    "unknown_release": "This package version has not been released.",
    "unavailable": "The service could not load its journal.",
    "internal_error": "The service could not finish the request.",
}


def require(condition):
    if not condition:
        raise domain.Error(422, "validation_failed")


def error_body(code):
    return {"error": {"code": code, "message": MESSAGES.get(code, "The request was refused.")}}


def _object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate JSON member")
    return result


def _invalid_number(value):
    raise ValueError("non-JSON numeric value")


def decode_json(raw):
    try:
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8")
        return json.loads(raw, object_pairs_hook=_object, parse_constant=_invalid_number)
    except (ValueError, TypeError, RecursionError):
        raise domain.Error(422, "validation_failed") from None


def integer(value, minimum, maximum=None):
    return type(value) is int and value >= minimum and (maximum is None or value <= maximum)


def identifier(value):
    return isinstance(value, str) and ID.fullmatch(value) is not None


def token(value):
    return isinstance(value, str) and bool(value)


def object_fields(value, fields):
    require(isinstance(value, dict) and value.keys() == fields)


def _route(method, path):
    roles = STATIC_ROLES.get((method, path))
    if roles:
        return roles, None, None
    match = PATH.fullmatch(path)
    if match:
        collection, resource_id, action = match.groups()
        roles = PATH_ROLES.get((method, collection, action or ""))
        if roles:
            return roles, collection, resource_id
    raise domain.Error(404, "not_found")


class Fleet:
    def __init__(self, reset=None):
        self.state = {
            "day": 0, "deployments": {}, "advisories": {}, "releases": {},
            "exposures": {}, "plans": {},
        }
        self.tokens = {}
        self.scopes = {}
        self.used_tokens = set()
        if reset is None:
            return
        object_fields(reset, {"teams", "deployments", "feed_token", "scanner_token", "ops_token"})
        require(isinstance(reset["teams"], list) and isinstance(reset["deployments"], list))
        for role in ("feed", "scanner", "ops"):
            self._set_token((role, None), reset[role + "_token"])
        ids = set()
        for team in reset["teams"]:
            object_fields(team, {"team_id", "token"})
            team_id = team["team_id"]
            require(identifier(team_id) and team_id not in ids)
            ids.add(team_id)
            self._set_token(("team", team_id), team["token"])
        for deployment in reset["deployments"]:
            object_fields(deployment, {"deployment_id", "team_id", "criticality", "windows"})
            deployment_id, team_id, windows = (
                deployment["deployment_id"], deployment["team_id"], deployment["windows"],
            )
            require(identifier(deployment_id) and deployment_id not in ids)
            require(identifier(team_id) and ("team", team_id) in self.scopes)
            require(integer(deployment["criticality"], 1, 5))
            require(isinstance(windows, list) and windows and all(integer(day, 0, 6) for day in windows))
            require(len(windows) == len(set(windows)))
            ids.add(deployment_id)
            self.state["deployments"][deployment_id] = {
                **deployment, "packages": [], "last_scan_day": None,
            }

    def _set_token(self, scope, new_token):
        require(token(new_token) and new_token not in self.used_tokens)
        previous = self.scopes.get(scope)
        if previous is not None:
            del self.tokens[previous]
        self.scopes[scope] = new_token
        self.tokens[new_token] = scope
        self.used_tokens.add(new_token)

    def authorize(self, headers):
        values = headers.get_all("Authorization", [])
        if len(values) == 1:
            scheme, _, credential = values[0].partition(" ")
            if scheme.lower() == "bearer" and credential in self.tokens:
                return self.tokens[credential]
        raise domain.Error(401, "unauthenticated")

    def check_path(self, collection, resource_id, team_id):
        if collection is None:
            return
        record = self.state[collection].get(resource_id)
        if record is None or (team_id is not None and record["team_id"] != team_id):
            raise domain.Error(404, "not_found")

    def rotate_token(self, body):
        scope = ("team", body["team_id"]) if "team_id" in body else (body["role"], None)
        if scope not in self.scopes:
            raise domain.Error(404, "not_found")
        if body["token"] in self.used_tokens:
            raise domain.Error(409, "token_taken")
        self._set_token(scope, body["token"])
        subject = {"team_id": scope[1]} if scope[0] == "team" else {"role": scope[0]}
        return 200, {"token": {**subject, "day": body["day"]}}


def validate_mutation(path, body):
    require(isinstance(body, dict) and integer(body.get("day"), 0))
    if path == "/tokens":
        subject = "team_id" if "team_id" in body else "role"
        object_fields(body, {subject, "token", "day"})
        require(token(body["token"]))
        if subject == "team_id":
            require(identifier(body[subject]))
        else:
            require(body[subject] in ("feed", "scanner"))
    elif path == "/plans":
        object_fields(body, {"day", "slots"})
        require(integer(body["slots"], 0, 1000))
    else:
        domain.validate("POST", path, body, {})


def _plan(fleet, body, previous):
    day, slots = body["day"], body["slots"]
    if str(day) in fleet.state["plans"]:
        raise domain.Error(409, "already_planned")
    if previous is None:
        plan = {"day": day, "slots": slots, "upgrades": planner.choose(fleet.state, day, slots)}
    else:
        object_fields(previous, {"plan"})
        plan = previous["plan"]
        object_fields(plan, {"day", "slots", "upgrades"})
        require(type(plan["day"]) is int and plan["day"] == day)
        require(type(plan["slots"]) is int and plan["slots"] == slots and isinstance(plan["upgrades"], list))
        require(len(plan["upgrades"]) <= slots)
        pairs = set()
        for upgrade in plan["upgrades"]:
            object_fields(upgrade, {"deployment_id", "package", "version"})
            deployment_id, package, version = upgrade["deployment_id"], upgrade["package"], upgrade["version"]
            require(all(isinstance(value, str) for value in (deployment_id, package, version)))
            deployment = fleet.state["deployments"].get(deployment_id)
            require(deployment is not None and day % 7 in deployment["windows"])
            version_running = next(
                (item["version"] for item in deployment["packages"] if item["package"] == package), None,
            )
            require(version_running is not None and version in fleet.state["releases"].get(package, {}))
            require(tuple(map(int, version.split("."))) > tuple(map(int, version_running.split("."))))
            require((deployment_id, package) not in pairs)
            pairs.add((deployment_id, package))
    fleet.state["plans"][str(day)] = plan
    return 201, {"plan": plan}


def apply_mutation(fleet, path, body, previous=None):
    if body["day"] < fleet.state["day"]:
        raise domain.Error(409, "stale_time")
    if path == "/tokens":
        status, response = fleet.rotate_token(body)
    elif path == "/plans":
        status, response = _plan(fleet, body, previous)
    else:
        status, response = domain.execute(fleet.state, "POST", path, body, {}, None)
    if status in (200, 201):
        fleet.state["day"] = body["day"]
    return status, response


def load_fleet(reset, events, *, verify=False):
    if reset is None:
        fleet = Fleet()
    else:
        initial = decode_json(reset)
        require(initial is not None)
        if verify:
            require(encode_json(initial) == reset)
        fleet = Fleet(initial)
    seen = set()
    for event in events:
        if not verify and event.status not in (200, 201):
            continue
        body = decode_json(event.body)
        if verify:
            roles, collection, resource_id = _route("POST", event.path)
            require(event.caller in roles and (event.caller, None) in fleet.scopes)
            require(1 <= len(event.key) <= 200 and (event.caller, event.key) not in seen)
            fleet.check_path(collection, resource_id, None)
            validate_mutation(event.path, body)
            require(encode_json(body) == event.body)
            seen.add((event.caller, event.key))
        previous = None
        if event.path == "/plans" and event.status == 201:
            previous = decode_json(event.response)
            require(previous is not None)
        try:
            status, response = apply_mutation(fleet, event.path, body, previous)
        except domain.Error as exc:
            if not verify:
                raise
            status, response = exc.status, error_body(exc.code)
        if verify:
            require(status == event.status and encode_json(response) == event.response)
    return fleet


class Application:
    def __init__(self, database):
        self.lock = threading.Lock()
        self.journal = Journal(database)
        self.fleet = self._reload()

    def close(self):
        self.journal.close()

    def _reload(self):
        return load_fleet(self.journal.initial(), self.journal.events())

    def _recover(self):
        self.fleet = None
        self.fleet = self._reload()

    def _replace(self, fleet, reset, events=()):
        try:
            self.journal.replace(reset, events)
        except Exception:
            self._recover()
            raise
        self.fleet = fleet
        return 204, b""

    def _test_request(self, method, path, raw):
        if method == "POST" and path == "/_test/reset":
            reset = decode_json(raw)
            require(reset is not None)
            return self._replace(Fleet(reset), encode_json(reset))
        if method == "POST" and path == "/_test/import":
            try:
                reset, events = read_export(decode_json(raw))
                fleet = load_fleet(reset, events, verify=True)
            except (ValueError, TypeError, KeyError, RecursionError, domain.Error):
                raise domain.Error(422, "validation_failed") from None
            return self._replace(fleet, reset, events)
        if method == "GET" and path == "/_test/export":
            return 200, encode_json(self.journal.export()).encode("ascii")
        raise domain.Error(404, "not_found")

    def _mutation(self, path, scope, headers, raw):
        body = decode_json(raw)
        validate_mutation(path, body)
        keys = headers.get_all("Idempotency-Key", [])
        require(len(keys) == 1 and 1 <= len(keys[0]) <= 200)
        normalized = encode_json(body)
        caller = scope[0]
        key = keys[0]
        event = self.journal.lookup(caller, key)
        if event is not None:
            if event.path != path or event.body != normalized:
                raise domain.Error(409, "idempotency_key_reuse")
            return event.status, event.response.encode("ascii")
        try:
            try:
                status, response = apply_mutation(self.fleet, path, body)
            except domain.Error as exc:
                status, response = exc.status, error_body(exc.code)
            encoded = encode_json(response)
            self.journal.append(Event(caller, key, path, normalized, status, encoded))
        except Exception:
            self._recover()
            raise
        return status, encoded.encode("ascii")

    def handle(self, method, target, headers, raw):
        with self.lock:
            try:
                if self.fleet is None:
                    raise domain.Error(503, "unavailable")
                raw_path, _, query_string = target.partition("?")
                try:
                    path = unquote(raw_path, errors="strict")
                except UnicodeDecodeError:
                    path = raw_path
                if method == "GET" and path == "/health":
                    return 200, b"{}"
                if path.startswith("/_test/"):
                    return self._test_request(method, path, raw)
                scope = self.fleet.authorize(headers)
                roles, collection, resource_id = _route(method, path)
                if scope[0] not in roles:
                    raise domain.Error(403, "forbidden")
                self.fleet.check_path(collection, resource_id, scope[1])
                if method == "POST":
                    return self._mutation(path, scope, headers, raw)
                query = {}
                if path == "/exposures":
                    try:
                        pairs = parse_qsl(query_string, keep_blank_values=True, errors="strict")
                    except ValueError:
                        raise domain.Error(422, "validation_failed") from None
                    query = dict(pairs)
                    require(len(query) == len(pairs))
                domain.validate(method, path, None, query)
                status, response = domain.execute(self.fleet.state, method, path, None, query, scope[1])
                return status, encode_json(response).encode("ascii")
            except domain.Error as exc:
                return exc.status, encode_json(error_body(exc.code)).encode("ascii")


class RequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _read_chunked(self):
        chunks = []
        while True:
            line = self.rfile.readline(65537)
            if len(line) > 65536 or not line.endswith(b"\r\n"):
                raise ValueError("invalid chunk header")
            size_text = line[:-2].split(b";", 1)[0]
            if not re.fullmatch(rb"[0-9a-fA-F]+", size_text):
                raise ValueError("invalid chunk size")
            size = int(size_text, 16)
            if size == 0:
                while True:
                    trailer = self.rfile.readline(65537)
                    if trailer == b"\r\n":
                        return b"".join(chunks)
                    if len(trailer) > 65536 or not trailer.endswith(b"\r\n"):
                        raise ValueError("invalid chunk trailer")
            chunks.append(self._read_exact(size))
            if self.rfile.read(2) != b"\r\n":
                raise ValueError("invalid chunk terminator")

    def _read_exact(self, size):
        chunks = []
        while size:
            chunk = self.rfile.read(min(size, 1024 * 1024))
            if not chunk:
                raise ValueError("incomplete body")
            chunks.append(chunk)
            size -= len(chunk)
        return b"".join(chunks)

    def _read_body(self):
        lengths = self.headers.get_all("Content-Length", [])
        encodings = self.headers.get_all("Transfer-Encoding", [])
        try:
            if encodings:
                if lengths or len(encodings) != 1 or encodings[0].lower() != "chunked":
                    raise ValueError("unsupported transfer encoding")
                return self._read_chunked()
            if not lengths:
                return b""
            if len(lengths) != 1 or not re.fullmatch(r"[0-9]+", lengths[0]):
                raise ValueError("invalid content length")
            return self._read_exact(int(lengths[0]))
        except (ValueError, OverflowError, OSError):
            self.close_connection = True
            return None

    def _respond(self):
        try:
            status, body = self.server.application.handle(self.command, self.path, self.headers, self._read_body())
        except Exception as exc:
            self.log_error("request failed (%s)", type(exc).__name__)
            status, body = 500, encode_json(error_body("internal_error")).encode("ascii")
        try:
            self.send_response(status)
            if status != 204:
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
            if self.close_connection:
                self.send_header("Connection", "close")
            self.end_headers()
            if body:
                self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    do_GET = _respond
    do_POST = _respond

    def log_request(self, code="-", size="-"):
        pass


class ExposureServer(ThreadingHTTPServer):
    request_queue_size = 128

    def __init__(self, address, application):
        self.application = application
        super().__init__(address, RequestHandler)


def main():
    sys.set_int_max_str_digits(0)
    application = Application(os.environ.get("EXPOSURE_DB", "data/exposure.sqlite3"))
    port = int(os.environ.get("PORT", "8000"))
    try:
        with ExposureServer(("0.0.0.0", port), application) as server:
            server.serve_forever()
    finally:
        application.close()


if __name__ == "__main__":
    main()
