"""Exposure HTTP service with serialized mutations and durable replay."""

import json
import os
import re
import sys
import threading
from contextlib import nullcontext
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, unquote

import domain
import planner
import versions
from storage import Event, Journal, JournalVersions, encode_json, export_document, read_export


ID = re.compile(r"[A-Za-z0-9_.:-]{1,64}")
STATIC_ROLES = {
    ("POST", "/releases"): ("feed",),
    ("POST", "/advisories"): ("feed",),
    ("POST", "/yanks"): ("feed",),
    ("POST", "/freezes"): ("ops", "team"),
    ("POST", "/acceptances"): ("ops", "team"),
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
    ("POST", "advisories", "/amendments"): ("feed",),
    ("POST", "advisories", "/withdrawal"): ("feed",),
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
    "already_yanked": "This release has already been yanked.",
    "already_exists": "This advisory already exists.",
    "already_exploited": "This advisory has already been flagged as exploited.",
    "withdrawn": "This advisory has been withdrawn.",
    "before_publication": "The exploitation day precedes advisory publication.",
    "not_exposed": "The deployment has no open exposure to this advisory.",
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


def _target(target):
    path, _, query = target.partition("?")
    try:
        path = unquote(path, errors="strict")
    except UnicodeDecodeError:
        pass
    return path, query


def _caller(scope):
    role, team_id = scope
    return f"team:{team_id}" if role == "team" else role


def _scope(caller):
    role, separator, team_id = caller.partition(":")
    return role, team_id if separator else None


class Fleet:
    def __init__(self, reset=None):
        self.state = {
            "day": 0, "deployments": {}, "advisories": {}, "releases": {},
            "exposures": {}, "plans": {}, "yanked": set(), "freezes": {}, "requires": {},
        }
        self.tokens = {}
        self.scopes = {}
        self.used_tokens = set()
        self.scan_floor = 0
        if reset is not None:
            self._apply_reset(reset)
        domain.initialize_history(self.state)

    def _apply_reset(self, reset):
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


def validate_mutation(state, path, body, resource_id):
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
        if path.endswith("/amendments"):
            domain.validate_amendment(body, state["advisories"][resource_id]["ecosystem"])


def _recorded_plan(state, day, slots, previous, legacy):
    object_fields(previous, {"plan"})
    plan = previous["plan"]
    object_fields(plan, {"day", "slots", "upgrades"})
    require(type(plan["day"]) is int and plan["day"] == day)
    require(type(plan["slots"]) is int and plan["slots"] == slots and isinstance(plan["upgrades"], list))
    fields = {"deployment_id", "package", "version"}
    if not legacy:
        fields.add("ecosystem")
    pairs, occupied = set(), set()
    available = {}
    upgrades = []
    for upgrade in plan["upgrades"]:
        object_fields(upgrade, fields)
        require(all(isinstance(value, str) for value in upgrade.values()))
        deployment_id = upgrade["deployment_id"]
        ecosystem = upgrade.get("ecosystem", "plain")
        package, version = upgrade["package"], upgrade["version"]
        identity = ecosystem, package
        pair = deployment_id, identity
        deployment = state["deployments"].get(deployment_id)
        require(pair not in pairs and deployment is not None and day % 7 in deployment["windows"])
        require(not any(start <= day <= end for start, end in state["freezes"].get(deployment_id, ())))
        running = next((item["version"] for item in deployment["packages"]
                        if (item["ecosystem"], item["package"]) == identity), None)
        version_key = versions.key(ecosystem, version)
        require(running is not None and version_key > versions.key(ecosystem, running))
        if identity not in available:
            available[identity] = {
                versions.key(ecosystem, spelling) for spelling in state["releases"].get(identity, {})
                if (*identity, spelling) not in state["yanked"]
            }
        require(version_key in available[identity])
        occupied.add(pair if ecosystem == "plain" else (identity, version_key))
        require(len(occupied) <= slots)
        pairs.add(pair)
        upgrades.append({**upgrade, "ecosystem": ecosystem})
    _check_plan_requirements(state, upgrades)
    return {**plan, "upgrades": upgrades}


def _check_plan_requirements(state, upgrades):
    if not state["requires"]:
        return
    by_deployment = {}
    for upgrade in upgrades:
        package = upgrade["ecosystem"], upgrade["package"]
        by_deployment.setdefault(upgrade["deployment_id"], {})[package] = upgrade["version"]
    aliases = {}
    for deployment_id, changed in by_deployment.items():
        installed = {
            (entry["ecosystem"], entry["package"]): entry["version"]
            for entry in state["deployments"][deployment_id]["packages"]
        }
        installed.update(changed)
        for package, version in installed.items():
            ecosystem = package[0]
            releases = state["releases"][package]
            if version not in releases:
                if package not in aliases:
                    aliases[package] = {versions.key(ecosystem, text): text for text in releases}
                version = aliases[package][versions.key(ecosystem, version)]
            for requirement in state["requires"].get((*package, version), ()):
                target = ecosystem, requirement["package"]
                if package in changed or target in changed:
                    require(target in installed and domain.is_affected(
                        ecosystem, installed[target], [requirement["range"]],
                    ))


def _plan(fleet, body, make_plan):
    day, slots = body["day"], body["slots"]
    if str(day) in fleet.state["plans"]:
        raise domain.Error(409, "already_planned")
    plan = make_plan(fleet.state, day, slots)
    fleet.state["plans"][str(day)] = plan
    return 201, {"plan": plan}


def apply_mutation(fleet, path, body, *, team_id=None, make_plan=None, earlier_stage=False):
    current_day = fleet.state["day"]
    earliest_day = current_day
    if not earlier_stage and path.startswith("/deployments/") and path.endswith("/scans"):
        earliest_day = max(fleet.scan_floor, current_day - 14)
    if body["day"] < earliest_day:
        raise domain.Error(409, "stale_time")
    if path == "/tokens":
        status, response = fleet.rotate_token(body)
    elif path == "/plans":
        status, response = _plan(fleet, body, make_plan)
    else:
        # The domain uses the prior clock to record when a late scan became known.
        status, response = domain.execute(fleet.state, "POST", path, body, {}, team_id)
    if status in (200, 201):
        fleet.state["day"] = max(current_day, body["day"])
    return status, response


def _legacy_shape(value):
    if isinstance(value, dict):
        return {field: _legacy_shape(item) for field, item in value.items() if field != "ecosystem"}
    if isinstance(value, list):
        return [_legacy_shape(item) for item in value]
    return value


def _prior_response(response, *, legacy, earlier_release, earlier_advisory):
    if earlier_release and "release" in response:
        response = {"release": {field: value for field, value in response["release"].items()
                                if field != "requires"}}
    if earlier_advisory and "advisory" in response:
        response = {"advisory": {field: value for field, value in response["advisory"].items()
                                 if field not in ("amended_day", "withdrawn_day")}}
    return _legacy_shape(response) if legacy else response


def load_fleet(reset, events, journal_versions, *, verify=False):
    initial = None
    if reset is not None:
        initial = decode_json(reset)
        require(initial is not None)
        if verify:
            require(encode_json(initial) == reset)
    history_boundary = journal_versions.previous_count if journal_versions.stage2_import else None
    stage4_start = max(journal_versions.previous_count, journal_versions.stage3_count or 0)
    fleet = Fleet(initial)

    def restore_cutoffs(index):
        day = fleet.state["day"]
        if index == history_boundary:
            # Older moments can still affect openings after the inherited read cutoff.
            domain.set_history_cutoffs(fleet.state, as_of_floor=day)
        if index == journal_versions.stage3_count:
            fleet.scan_floor = day
            domain.set_history_cutoffs(fleet.state, known_floor=day)

    seen = set()
    count = 0
    for index, event in enumerate(events):
        restore_cutoffs(index)
        count = index + 1
        if not verify and event.status not in (200, 201):
            continue
        legacy = index < journal_versions.legacy_count
        earlier_release = event.path == "/releases" and index < journal_versions.previous_count
        earlier_stage = index < stage4_start
        scope = _scope(event.caller)
        body = decode_json(event.body)
        if verify:
            roles, collection, resource_id = _route("POST", event.path)
            require(scope[0] in roles and scope in fleet.scopes and _caller(scope) == event.caller)
            if earlier_stage:
                require(event.path != "/acceptances" and not event.path.endswith(("/amendments", "/withdrawal")))
                if event.path.endswith("/exploited"):
                    require(isinstance(body, dict) and "since" not in body)
            if legacy:
                require(event.path not in ("/yanks", "/freezes") and _legacy_shape(body) == body)
            if earlier_release:
                require(isinstance(body, dict) and "requires" not in body)
            require(1 <= len(event.key) <= 200 and (event.caller, event.key) not in seen)
            fleet.check_path(collection, resource_id, scope[1])
            validate_mutation(fleet.state, event.path, body, resource_id)
            require(encode_json(body) == event.body)
            seen.add((event.caller, event.key))
        def restore_plan(state, day, slots):
            if event.status != 201:
                raise ValueError("unexpected saved plan refusal")
            return _recorded_plan(state, day, slots, decode_json(event.response), legacy)

        try:
            status, response = apply_mutation(fleet, event.path, body, team_id=scope[1],
                                              make_plan=restore_plan, earlier_stage=earlier_stage)
        except domain.Error as exc:
            if not verify:
                raise
            status, response = exc.status, error_body(exc.code)
        if verify:
            response = _prior_response(response, legacy=legacy, earlier_release=earlier_release,
                                       earlier_advisory=earlier_stage)
            require(status == event.status and encode_json(response) == event.response)
    restore_cutoffs(count)
    return fleet


class Application:
    def __init__(self, database):
        self.lock = threading.Lock()
        self.writer_lock = threading.Lock()
        self.dashboard = Path(__file__).with_name("dashboard.html").read_bytes()
        self.journal = Journal(database)
        self.fleet = self._reload()

    def close(self):
        self.journal.close()

    def _reload(self):
        return load_fleet(self.journal.initial(), self.journal.events(), self.journal.versions())

    def _recover(self):
        self.fleet = None
        self.fleet = self._reload()

    def _replace(self, fleet, reset, events=(), journal_versions=JournalVersions()):
        with self.writer_lock, self.lock:
            try:
                self.journal.replace(reset, events, journal_versions)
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
                reset, events, journal_versions = read_export(decode_json(raw))
                fleet = load_fleet(reset, events, journal_versions, verify=True)
            except (ValueError, TypeError, KeyError, RecursionError, domain.Error):
                raise domain.Error(422, "validation_failed") from None
            return self._replace(fleet, reset, events, journal_versions)
        if method == "GET" and path == "/_test/export":
            with self.lock:
                reset = self.journal.initial()
                events = list(self.journal.events())
                journal_versions = self.journal.versions()
            return 200, encode_json(export_document(reset, events, journal_versions)).encode("ascii")
        raise domain.Error(404, "not_found")

    def _choose_plan(self, state, day, slots):
        # Keep writers excluded while allowing GETs against the unchanged fleet.
        self.lock.release()
        try:
            upgrades = planner.choose(state, day, slots)
        finally:
            self.lock.acquire()
        return {"day": day, "slots": slots, "upgrades": upgrades}

    def _mutation(self, path, scope, headers, raw, resource_id):
        body = decode_json(raw)
        validate_mutation(self.fleet.state, path, body, resource_id)
        keys = headers.get_all("Idempotency-Key", [])
        require(len(keys) == 1 and 1 <= len(keys[0]) <= 200)
        normalized = encode_json(body)
        caller = _caller(scope)
        key = keys[0]
        event = self.journal.lookup(caller, key)
        if event is not None:
            if event.path != path or event.body != normalized:
                raise domain.Error(409, "idempotency_key_reuse")
            return event.status, event.response.encode("ascii")
        try:
            try:
                status, response = apply_mutation(self.fleet, path, body, team_id=scope[1], make_plan=self._choose_plan)
            except domain.Error as exc:
                status, response = exc.status, error_body(exc.code)
            encoded = encode_json(response)
            self.journal.append(Event(caller, key, path, normalized, status, encoded))
        except Exception:
            self._recover()
            raise
        return status, encoded.encode("ascii")

    def handle(self, method, target, headers, raw):
        path, query_string = _target(target)
        try:
            if method == "GET" and path == "/dashboard":
                return 200, self.dashboard
            if path.startswith("/_test/"):
                return self._test_request(method, path, raw)
            with (self.writer_lock if method == "POST" else nullcontext()), self.lock:
                if self.fleet is None:
                    raise domain.Error(503, "unavailable")
                if method == "GET" and path == "/health":
                    return 200, b"{}"
                scope = self.fleet.authorize(headers)
                roles, collection, resource_id = _route(method, path)
                if scope[0] not in roles:
                    raise domain.Error(403, "forbidden")
                self.fleet.check_path(collection, resource_id, scope[1])
                if method == "POST":
                    return self._mutation(path, scope, headers, raw, resource_id)
                query = {}
                if path in ("/exposures", "/summary") or collection == "deployments":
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
                is_dashboard = status == 200 and self.command == "GET" and _target(self.path)[0] == "/dashboard"
                self.send_header("Content-Type", "text/html; charset=utf-8" if is_dashboard else "application/json")
                self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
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
