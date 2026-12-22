"""Scoped CFPreferences transactions for installed macOS commands."""
import argparse
import base64
import fcntl
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile

# A new process for each observation avoids re-reading our own cached writes.
# Use a plist on the wire to distinguish CFBoolean, integer and real values.
SWIFT = r"""
import Foundation
typealias Row = [String: Any]
let user = kCFPreferencesCurrentUser
let host = kCFPreferencesAnyHost
func matches(_ a: Any?, _ b: Any?) -> Bool {
    guard let a = a, let b = b else { return a == nil && b == nil }
    if CFGetTypeID(a as CFTypeRef) != CFGetTypeID(b as CFTypeRef) { return false }
    if let x = a as? NSNumber, let y = b as? NSNumber {
        let real = { (n: NSNumber) in ["f","d"].contains(String(cString: n.objCType)) }
        if real(x) != real(y) { return false }
    }
    return CFEqual(a as CFTypeRef, b as CFTypeRef)
}
func perform(_ rows: [Row]) throws -> [Row] {
    var result = [Row]()
    for row in rows {
        let global = row["domain"] as? String == "NSGlobalDomain"
        let domain = global ? kCFPreferencesAnyApplication : "com.apple.dock" as CFString
        let consumer = row["consumer"] as! String
        let key = row["key"] as! String
        guard CFPreferencesSynchronize(domain, user, host) else { exit(2) }
        let values = CFPreferencesCopyMultiple([key] as CFArray, domain, user, host) as NSDictionary
        let forced = CFPreferencesAppValueIsForced(key as CFString, consumer as CFString)
        var record: Row = ["managed": forced]
        record["value"] = values[key]
        if row["write"] as? Bool == true {
            guard !forced, matches(values[key], row["before"]) else { exit(3) }
            CFPreferencesSetValue(key as CFString, row["after"] as CFPropertyList?, domain, user, host)
            guard CFPreferencesSynchronize(domain, user, host) else { exit(4) }
        }
        result.append(record)
    }
    return result
}
let input = Data(base64Encoded: CommandLine.arguments[1])!
let rows = try PropertyListSerialization.propertyList(from: input, format: nil) as! [Row]
let out = try PropertyListSerialization.data(fromPropertyList: perform(rows), format: .binary, options: 0)
FileHandle.standardOutput.write(out)
"""


class PreferenceError(Exception):
    pass


class PreconditionFailed(PreferenceError):
    """Native code rejected a write before calling CFPreferencesSetValue."""


def require(ok, message):
    if not ok:
        raise PreferenceError(message)


def same(a, b):
    return type(a) is type(b) and a == b


def private(path):
    info = path.lstat()
    require(not path.is_symlink() and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            "Expected private user-owned preference store")


class PreferenceCLI:
    integer_keys = ()
    real_keys = ()
    inspections = {}

    def __init__(self, fields, root, consumer, description):
        self.fields = fields
        self.root = root
        self.consumer = consumer
        self.description = description

    def extend(self, actions):
        """Register optional checks on commands that replace overrides."""

    def check_plan(self, args, changed, report):
        """Add scope details or reject a proposed write before journaling."""

    def validate(self, key, value):
        require(key in self.fields, "Unknown preference")
        if value is None:
            return
        spec = self.fields[key][2]
        if spec == "on|off":
            valid = type(value) is bool
        elif ".." in spec:
            low, high = map(float, spec.split(".."))
            valid = type(value) in (float, int) and low <= value <= high
            if key in self.integer_keys:
                valid = valid and type(value) is int
        else:
            valid = value in spec.split("|")
        require(valid, f"{key}: unsupported value or type, expected {spec}. Check the UI.")

    def parse(self, items):
        values = {}
        for item in items:
            key, sep, raw = item.partition("=")
            require(key in self.fields and sep and key not in values, "Use unique KEY=VALUE pairs")
            if raw in ("on", "off"):
                value = raw == "on"
            elif re.fullmatch("[0-9]{1,3}", raw):
                value = int(raw)
            elif key in self.real_keys and re.fullmatch(r"[0-9][.][0-9]{1,4}", raw):
                value = float(raw)
            else:
                value = raw
            self.validate(key, value)
            values[key] = value
        return values

    def native(self, keys, change=None):
        require(os.geteuid() != 0, "Run as the desktop user without sudo")
        rows = []
        for key in keys:
            domain, name, _ = self.fields[key]
            row = dict(domain=domain, key=name, consumer=self.consumer if domain == "NSGlobalDomain" else domain)
            if change is not None:
                row.update(write=True, before=change[0], after=change[1])
            rows.append({k: v for k, v in row.items() if v is not None})
        data = base64.b64encode(plistlib.dumps(rows)).decode()
        response = subprocess.run(["/usr/bin/swift", "-", data], input=SWIFT.encode(),
                                  capture_output=True)
        if change is not None and response.returncode in (2, 3):
            raise PreconditionFailed("Cannot synchronize, policy changed or previous value differs")
        require(response.returncode == 0 and not response.stderr.strip(),
                "Native preference access failed or emitted a warning. Check Swift, access and management.")
        records = plistlib.loads(response.stdout)
        require(type(records) is list and len(records) == len(rows), "Incomplete preference read")
        return records

    def observe(self, keys, editable=True):
        require(len(keys) == len(set(keys)) and set(keys) <= self.fields.keys(), "Use unique known keys")
        result = {}
        for key, row in zip(keys, self.native(keys)):
            require(isinstance(row, dict) and type(row.get("managed")) is bool,
                    f"{key}: unreadable preference")
            value = row.get("value")
            self.validate(key, value)
            if editable:
                require(not row["managed"], f"{key} is managed")
                result[key] = value
            else:
                result[key] = dict(override=value, managed=row["managed"])
        return result

    def write(self, key, old, new):
        self.native([key], (old, new))
        require(same(self.observe([key])[key], new), f"{key}: failed read-back")

    def save(self, path, data):
        with tempfile.NamedTemporaryFile(dir=self.root, mode="w", delete=False) as f:
            try:
                json.dump(dict(version=1, **data), f, allow_nan=False)
                f.flush()
                os.fsync(f.fileno())
                os.replace(f.name, path)
            finally:
                Path(f.name).unlink(missing_ok=True)

    def load(self, path, history=False):
        private(path)
        require(path.is_file() and path.stat().st_size <= 8192, "Invalid record")
        record = json.loads(path.read_text())
        sections = ["before", "after"] if history else ["values"]
        require(type(record) is dict and type(record.get("version")) is int and
                record["version"] == 1 and set(record) == {"version", *sections}, "Invalid record")
        for section in sections:
            values = record[section]
            require(type(values) is dict and values, "Empty or invalid record")
            for key, value in values.items():
                self.validate(key, value)
        if history:
            require(record["before"].keys() == record["after"].keys(), "Incomplete undo record")
        return record

    def apply(self, target, args, expected=None):
        current = self.observe(target)
        if expected is not None:
            require(all(same(current[k], expected[k]) for k in target), "Settings changed since apply. Undo stopped.")
        if args.command == "set":
            for key, value in target.items():
                if type(current[key]) is float or key in self.real_keys:
                    target[key] = float(value)
                if value == current[key]:
                    target[key] = current[key]
        changed = {k: v for k, v in target.items() if not same(current[k], v)}
        before = {k: current[k] for k in changed}
        absent = [k for k in changed if current[k] is None]
        report = dict(before=before, after=changed, unchanged=[k for k in target if k not in changed],
                      visible="unchecked")
        self.check_plan(args, changed, report)
        if args.dry_run:
            return dict(report, result="preview", check_absent=absent)
        if not changed:
            return dict(report, result="unchanged")
        if args.command == "set" and absent:
            require(args.override_absent, "Check visible state for " + ", ".join(absent) +
                    " before using --override-absent")
        pending, undo = self.root / "pending.json", self.root / "undo.json"
        require(not pending.exists(), "Unresolved change. Inspect recovery first.")
        self.save(pending, dict(before=before, after=changed))
        attempted = []
        try:
            for key, value in changed.items():
                attempted.append(key)
                try:
                    self.write(key, before[key], value)
                except PreconditionFailed:
                    attempted.pop()
                    raise
            final = self.observe(target)
            require(all(same(final[k], target[k]) for k in target), "Final verification failed")
            if expected is None:
                os.replace(pending, undo)
            else:
                undo.unlink()
                pending.unlink()
        except (Exception, KeyboardInterrupt) as error:
            unresolved = []
            for key in reversed(attempted):
                try:
                    now = self.observe([key])[key]
                    if same(now, before[key]):
                        continue
                    require(same(now, changed[key]), "Drift")
                    self.write(key, now, before[key])
                except Exception:
                    unresolved.append(key)
            if unresolved:
                raise PreferenceError("Rollback unresolved for " + ", ".join(unresolved) +
                                      ". Inspect recovery.") from error
            pending.unlink()
            reason = str(error) if isinstance(error, PreferenceError) else "Preference transaction failed"
            raise PreferenceError(reason + ". Attempted changes reverted or already original.") from error
        return dict(report, result="saved and verified")

    def run(self, args):
        command = args.command
        if command in self.inspections:
            return self.inspections[command]()
        if command == "capabilities":
            return {k: dict(domain=d, key=n, values=s) for k, (d, n, s) in self.fields.items()}
        if command == "status":
            return self.observe(args.keys or list(self.fields), editable=False)
        if command == "recovery":
            return self.load(self.root / "pending.json", history=True)
        if command == "undo":
            record = self.load(self.root / "undo.json", history=True)
            return self.apply(dict(reversed(list(record["before"].items()))), args, record["after"])
        if command == "set":
            return self.apply(self.parse(args.items), args)
        if command == "reset":
            require(len(set(args.keys)) == len(args.keys), "Duplicate keys")
            return self.apply(dict.fromkeys(args.keys), args)
        if args.action == "list":
            return sorted(p.stem[8:] for p in self.root.glob("profile-*.json") if p.is_file())
        require(re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,47}", args.name), "Use a short lowercase profile name")
        path = self.root / ("profile-" + args.name + ".json")
        if args.action == "save":
            require(not path.exists(), "Profile already exists")
            values = self.observe(args.keys)
            self.save(path, dict(values=values))
            return dict(saved=args.name, values=values)
        values = self.load(path)["values"]
        return values if args.action == "show" else self.apply(values, args)

    def main(self, argv=None):
        parser = argparse.ArgumentParser(description=self.description)
        sub = parser.add_subparsers(dest="command", required=True)
        for command in self.inspections:
            sub.add_parser(command)
        sub.add_parser("capabilities")
        sub.add_parser("status").add_argument("keys", nargs="*")
        sub.add_parser("recovery", help="Inspect unresolved changes")
        assign = sub.add_parser("set")
        assign.add_argument("items", metavar="KEY=VALUE", nargs="+")
        assign.add_argument("--override-absent", action="store_true", help="Visible state checked")
        reset = sub.add_parser("reset", help="Remove only selected overrides")
        reset.add_argument("keys", nargs="+")
        profiles = sub.add_parser("profile").add_subparsers(dest="action", required=True)
        profiles.add_parser("list")
        profiles.add_parser("show").add_argument("name")
        capture = profiles.add_parser("save")
        capture.add_argument("name")
        capture.add_argument("keys", nargs="+")
        restore = profiles.add_parser("restore")
        restore.add_argument("name")
        for action in (assign, reset, restore, sub.add_parser("undo")):
            action.add_argument("--dry-run", action="store_true")
        self.extend((assign, reset, restore))
        args = parser.parse_args(argv)
        require(self.root.is_absolute(), "Use an absolute store location")
        mutating = (hasattr(args, "dry_run") and not args.dry_run or
                    getattr(args, "action", None) == "save")
        if mutating:
            self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if args.command in self.inspections:
            return self.run(args)
        if self.root.exists() and args.command not in ("capabilities", "status"):
            private(self.root)
        if not mutating:
            return self.run(args)
        fd = os.open(self.root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return self.run(args)
        finally:
            os.close(fd)

    def execute(self):
        try:
            print(json.dumps(self.main(), indent=2))
        except PreferenceError as error:
            sys.exit(str(error))
        except (OSError, ValueError, plistlib.InvalidFileException, RecursionError):
            sys.exit("Check Swift, the private store, lock and record format. Missing profile or undo?")
