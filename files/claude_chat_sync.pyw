"""Claude Chat Sync: keeps Claude Code chat history in step between PCs through a private git repo.

Everything is encrypted on the PC before it is sent. See Vault for the format.

Standard library only. Needs Python 3.8+ and git.
"""
import ctypes
import ctypes.wintypes as wt
import datetime
import hashlib
import hmac
import json
import os
import queue
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
import zlib
from pathlib import Path, PurePosixPath

APP = "Claude Chat Sync"
DATA = Path(os.environ.get("CCS_DATA") or Path(os.environ["LOCALAPPDATA"]) / "ClaudeChatSync")
CLAUDE_PROJECTS = Path(os.environ.get("CCS_PROJECTS") or Path.home() / ".claude" / "projects")
QUIET_SECONDS = int(os.environ.get("CCS_QUIET", "120"))
INTERVAL_MS = 120_000
MARKER = ".claude-chat-sync-encrypted"
OLD_MARKER = ".claude-chat-sync"  # repos of the first version, which did not encrypt
MIN_PASSWORD = 12
MAX_BYTES = 95 * 1024 * 1024  # GitHub refuses files over 100 MB
TMP = ".ccs-tmp"
# One running copy per data folder, so tests never meet the installed app.
INSTANCE = "ClaudeChatSync" + (hashlib.sha256(str(DATA).encode()).hexdigest()[:8] if "CCS_DATA" in os.environ else "")


# 0x45 is Bengali; the user can switch language in the window.
language = "bn" if ctypes.windll.kernel32.GetUserDefaultUILanguage() & 0x3FF == 0x45 else "en"


def tr(english, bengali):
    return bengali if language == "bn" else english


def set_language(code):
    global language
    if code in ("en", "bn"):
        language = code


class SyncError(Exception):
    pass


class Config:
    def __init__(self, url="", projects=()):
        self.url, self.projects = url, list(projects)

    @classmethod
    def load(cls):
        c, f = cls(), DATA / "config.txt"
        for line in f.read_text("utf-8-sig").splitlines() if f.exists() else []:
            if line.startswith("url="):
                c.url = line[4:].strip()
            elif line.startswith("project="):
                c.projects.append(line[8:].strip())
            elif line.startswith("lang="):
                set_language(line[5:].strip())
        return c

    @classmethod
    def load_keeping_language(cls):
        wanted = language
        c = cls.load()
        set_language(wanted)
        return c

    def save(self):
        DATA.mkdir(parents=True, exist_ok=True)
        lines = ["lang=" + language, "url=" + self.url] + ["project=" + p for p in self.projects]
        (DATA / "config.txt").write_text("\n".join(lines) + "\n", "utf-8")

    def problem(self):
        if not self.url:
            return tr("Enter the URL of your private repo.", "Private repo-র URL দিন।")
        if re.match(r"https?://[^/]*@", self.url):
            return tr("Do not put a password or token inside the URL.", "URL-এর ভেতরে পাসওয়ার্ড বা token রাখবেন না।")
        if self.url.startswith("-") or "::" in self.url:
            return tr("The URL is not valid.", "URL ঠিক নয়।")
        if not self.projects:
            return tr("Enter at least one project folder.", "অন্তত একটি প্রজেক্ট ফোল্ডার দিন।")
        for p in self.projects:
            if not re.match(r"[A-Za-z]:[\\/]", p) or not project_key(p):
                return tr("Enter the full path of the project: ", "প্রজেক্টের পুরো পাথ দিন: ") + p
        if len({project_key(p) for p in self.projects}) != len(self.projects):
            return tr("Two projects cannot have the same folder name.", "দুটি প্রজেক্টের ফোল্ডারের নাম একই হতে পারবে না।")
        return None


def project_key(path):
    """The last folder name identifies a project, so its path may differ between PCs."""
    parts = re.split(r"[\\/]", path.rstrip("\\/"))
    return parts[-1].lower() if len(parts) > 1 else ""


def chat_dir(path):
    """Claude Code names a chat folder after the project path, with every other character as '-'."""
    return CLAUDE_PROJECTS / re.sub(r"[^a-zA-Z0-9]", "-", path.rstrip("\\/"))


def digest(data):
    return None if data is None else hashlib.sha256(data).hexdigest()


def read(path):
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def last_stamp(data):
    return max(re.findall(rb'"timestamp":"(\d{4}-[^"]+)"', data), default=b"")


def merge_lines(a, b):
    """Keep every line of both: shared start, the older branch, then the newer one,
    so Claude resumes from the most recent message."""
    x, y = ([l + b"\n" for l in d.split(b"\n")[: None if not d.endswith(b"\n") else -1]] for d in (a, b))
    n = 0
    while n < min(len(x), len(y)) and x[n] == y[n]:
        n += 1
    if last_stamp(a) > last_stamp(b):
        x, y = y, x
    newer = set(y[n:])
    return b"".join(x[:n] + [l for l in x[n:] if l not in newer] + y[n:])


def write_local(path, data, expected):
    """Replace a chat file in one step, only if it still holds what we read."""
    tmp = path.with_name(path.name + TMP)
    put(tmp, data)
    try:
        if path.suffix.lower() == ".jsonl":
            # Keep the real chat time so the history list stays in order.
            try:
                stamp = last_stamp(data).decode().replace("Z", "+00:00")
                t = datetime.datetime.fromisoformat(stamp).timestamp()
                os.utime(tmp, (t, t))
            except ValueError:
                pass
        now = read(path)
        if now != expected:
            raise OSError(tr("the file has just changed, will try again later", "ফাইলটি এইমাত্র বদলেছে, পরে আবার চেষ্টা হবে"))
        if now is not None:
            put(DATA / "backup" / path.parent.name / path.name, now)
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


class CipherInfo(ctypes.Structure):  # BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO
    _fields_ = [("size", wt.ULONG), ("version", wt.ULONG), ("nonce", ctypes.c_void_p), ("nonce_len", wt.ULONG),
                ("aad", ctypes.c_void_p), ("aad_len", wt.ULONG), ("tag", ctypes.c_void_p), ("tag_len", wt.ULONG),
                ("mac", ctypes.c_void_p), ("mac_len", wt.ULONG), ("aad_total", wt.ULONG),
                ("data_total", ctypes.c_ulonglong), ("flags", wt.ULONG)]


def aes_gcm(key, nonce, data, aad, tag=None):
    """AES-256-GCM from Windows itself. Encrypts to (data, tag), or decrypts to data when given a tag."""
    lib, alg, handle, done = ctypes.WinDLL("bcrypt"), ctypes.c_void_p(), ctypes.c_void_p(), wt.ULONG()
    mode = ctypes.create_unicode_buffer("ChainingModeGCM")

    def check(status):
        if status:
            raise SyncError(tr("The encrypted data is damaged or was changed by someone.",
                               "এনক্রিপ্ট করা তথ্য নষ্ট, অথবা কেউ বদলেছে।") + " (0x%08X)" % (status & 0xFFFFFFFF))
    check(lib.BCryptOpenAlgorithmProvider(ctypes.byref(alg), "AES", None, 0))
    try:
        check(lib.BCryptSetProperty(alg, "ChainingMode", mode, ctypes.sizeof(mode), 0))
        check(lib.BCryptGenerateSymmetricKey(alg, ctypes.byref(handle), None, 0, key, len(key), 0))
        n, a, t = (ctypes.create_string_buffer(b, max(len(b), 1)) for b in (nonce, aad, tag or bytes(16)))
        info = CipherInfo(ctypes.sizeof(CipherInfo), 1, ctypes.addressof(n), len(nonce), ctypes.addressof(a), len(aad),
                          ctypes.addressof(t), 16)
        out = ctypes.create_string_buffer(max(len(data), 1))
        call = lib.BCryptEncrypt if tag is None else lib.BCryptDecrypt
        check(call(handle, data, len(data), ctypes.byref(info), None, 0, out, len(data), ctypes.byref(done), 0))
        return (out.raw[:len(data)], t.raw[:16]) if tag is None else out.raw[:len(data)]
    finally:
        if handle:
            lib.BCryptDestroyKey(handle)
        lib.BCryptCloseAlgorithmProvider(alg, 0)


class Blob(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]


def windows_protect(data, undo=False):
    """Encrypt bytes so that only this Windows user on this PC can read them back."""
    lib, buf, out = ctypes.WinDLL("crypt32"), ctypes.create_string_buffer(data, len(data)), Blob()
    call = lib.CryptUnprotectData if undo else lib.CryptProtectData
    if not call(ctypes.byref(Blob(len(data), buf)), None, None, None, None, 1, ctypes.byref(out)):
        return None
    result = ctypes.string_at(out.data, out.size)
    ctypes.windll.kernel32.LocalFree(out.data)
    return result


class Vault:
    """The encrypted files in the repo.

    The password and a random salt give an encryption key and a MAC key (scrypt; its cost is fixed here, so a
    changed repo cannot weaken it). Each chat is cut into pieces, so a growing chat re-sends only its end:
        data/<HMAC of path>/index    path, size and SHA-256 of the whole file
        data/<HMAC of path>/0, 1...  compressed pieces
    Every piece is AES-256-GCM, bound to its place. The nonce is an HMAC of the content, so it never repeats
    for different content, and unchanged pieces stay byte-identical for git.
    """
    PIECE = 128 * 1024

    def __init__(self, root, salt, keys):
        self.root, self.salt, self.keys = root / "data", salt, keys
        self.enc, self.mac = keys[:32], keys[32:]
        self.index = {}

    @classmethod
    def from_password(cls, root, salt, password):
        return cls(root, salt, hashlib.scrypt(password.encode(), salt=salt, n=2 ** 17, r=8, p=1,
                                              maxmem=2 ** 28, dklen=64))

    def hmac(self, *parts):
        return hmac.new(self.mac, b"\0".join(parts), hashlib.sha256).digest()

    def seal(self, place, data):
        nonce = self.hmac(b"nonce", place.encode(), data)[:12]
        body, tag = aes_gcm(self.enc, nonce, data, place.encode())
        return nonce + tag + body

    def open(self, place, sealed):
        return aes_gcm(self.enc, sealed[:12], sealed[28:], place.encode(), sealed[12:28])

    def header(self):
        return json.dumps({"format": 2, "salt": self.salt.hex(), "check": self.seal("check", b"ok").hex()}).encode()

    def folder(self, ident):
        return self.hmac(b"path", ident.encode()).hex()[:40]

    def load(self):
        """Read the index of every file: lower-case path -> (path, size, sha256)."""
        self.index = {}
        for d in self.root.iterdir() if self.root.exists() else []:
            path, size, sha = json.loads(self.open(d.name + "/index", (d / "index").read_bytes()))
            if d.name != self.folder(path.lower()) or re.search(r'[\\:]|(^|/)\.{0,2}(/|$)', path):
                raise SyncError("bad path in repo")
            self.index[path.lower()] = path, size, sha

    def digest(self, ident):
        return self.index[ident][2] if ident in self.index else None

    def read(self, ident):
        _, size, sha = self.index[ident]
        name = self.folder(ident)
        data = b"".join(zlib.decompress(self.open("%s/%d" % (name, i), (self.root / name / str(i)).read_bytes()))
                        for i in range(-(-size // self.PIECE)))
        if digest(data) != sha:
            raise SyncError(tr("The encrypted data is damaged or was changed by someone.",
                               "এনক্রিপ্ট করা তথ্য নষ্ট, অথবা কেউ বদলেছে।"))
        return data

    def put(self, path, data):
        ident = path.lower()
        path = self.index[ident][0] if ident in self.index else path
        name, entry = self.folder(ident), (path, len(data), digest(data))
        pieces = [data[i:i + self.PIECE] for i in range(0, len(data), self.PIECE)]
        for i, piece in enumerate(pieces):
            put(self.root / name / str(i), self.seal("%s/%d" % (name, i), zlib.compress(piece, 9)))
        put(self.root / name / "index", self.seal(name + "/index", json.dumps(entry).encode()))
        extra = len(pieces)
        while (self.root / name / str(extra)).exists():
            (self.root / name / str(extra)).unlink()
            extra += 1
        self.index[ident] = entry


def find_git():
    """Git may be installed but not on this process's PATH yet, as right after setup."""
    places = [Path(os.environ[v]) / sub for v, sub in (("ProgramFiles", "Git/cmd/git.exe"),
              ("LOCALAPPDATA", "Programs/Git/cmd/git.exe")) if v in os.environ]
    return shutil.which("git") or next((str(p) for p in places if p.exists()), "git")


class Syncer:
    def __init__(self, cfg, password=""):
        self.cfg, self.git_exe, self.password = cfg, find_git(), password
        ident = digest(b"v2 " + cfg.url.encode())[:12]
        self.key_file = DATA / ("key-" + ident + ".bin")
        self.repo = DATA / ("repo-" + ident)
        self.state_file = DATA / ("state-" + ident + ".txt")
        self.sent = self.received = self.deferred = 0
        self.notes = []

    def run(self):
        if self.cfg.problem():
            raise SyncError(self.cfg.problem())
        self.repo.mkdir(parents=True, exist_ok=True)
        if not (self.repo / ".git").exists():
            self.must("init", "-q")
            self.must("symbolic-ref", "HEAD", "refs/heads/main")
        lock = self.repo / ".git" / "index.lock"
        if lock.exists():
            lock.unlink()  # left by a shutdown in mid-sync; only this app uses the folder
        if self.git("remote", "get-url", "origin")[0]:
            self.must("remote", "add", "origin", self.cfg.url)
        for attempt in range(4):
            self.fetch_latest()
            self.unlock()
            self.load_state()
            self.sent = self.deferred = 0
            self.notes = []
            self.merge_all()
            put(self.repo / ".gitattributes", b"* -text -diff\n")
            self.must("add", "-A", "-f")
            if self.git("diff", "--cached", "--quiet")[0]:
                self.refuse_public_repo()
                self.must("commit", "-q", "-m", "sync")
                code, out = self.git("push", "-q", "origin", "HEAD:refs/heads/main")
                if code:
                    raced = "rejected" in out and any(
                        s in out for s in ("fetch first", "non-fast-forward", "cannot lock ref", "failed to update ref"))
                    if raced and attempt < 3:
                        continue  # the other PC pushed meanwhile
                    raise SyncError(tr("Could not push: ", "পাঠানো যায়নি: ") + out.strip()[:400])
            self.save_state()  # only now is the recorded state true on both sides
            if not self.key_file.exists() or self.password:
                put(self.key_file, windows_protect(self.vault.salt + self.vault.keys))
            return self

    def fetch_latest(self):
        heads = self.must("ls-remote", "--heads", "origin")
        if not heads.strip():
            self.git("update-ref", "-d", "refs/heads/main")
            self.git("rm", "-r", "-q", "-f", "--cached", ".")
            self.must("clean", "-q", "-ffdx")
            return
        if "refs/heads/main" not in heads:
            raise SyncError(tr("This repo holds something else. Use a new, empty, private repo.",
                               "এই repo-তে অন্য জিনিস আছে। একটি নতুন, খালি private repo দিন।"))
        self.must("fetch", "-q", "origin", "+refs/heads/main:refs/remotes/origin/main")
        if self.git("cat-file", "-e", "refs/remotes/origin/main:" + OLD_MARKER)[0] == 0:
            raise SyncError(tr("This repo is from the old version and holds unencrypted chats. Delete it on GitHub and "
                               "create a new, empty, private one. The chats on your PCs stay.",
                               "এই repo পুরনো ভার্সনের, এতে এনক্রিপ্ট ছাড়া চ্যাট আছে। GitHub-এ এটি ডিলিট করে নতুন, খালি, "
                               "private repo বানান। আপনার পিসির চ্যাট থেকে যাবে।"))
        if self.git("cat-file", "-e", "refs/remotes/origin/main:" + MARKER)[0]:
            raise SyncError(tr("This repo holds something else. Use a new, empty, private repo.",
                               "এই repo-তে অন্য জিনিস আছে। একটি নতুন, খালি private repo দিন।"))
        self.must("reset", "-q", "--hard", "refs/remotes/origin/main")
        self.must("clean", "-q", "-ffdx")

    def unlock(self):
        """Get the keys: from this PC if they were saved, otherwise from the typed password."""
        saved = windows_protect(self.key_file.read_bytes(), undo=True) if self.key_file.exists() else None
        if saved and len(saved) != 80:
            saved = None
        header = read(self.repo / MARKER)
        if header is None:  # a new repo
            if self.password:
                self.vault = Vault.from_password(self.repo, os.urandom(16), self.password)
            elif saved:
                self.vault = Vault(self.repo, saved[:16], saved[16:])
            else:
                self.ask_password()
            put(self.repo / MARKER, self.vault.header())
            return
        try:
            info = json.loads(header)
            salt, check = bytes.fromhex(info["salt"]), bytes.fromhex(info["check"])
        except (ValueError, KeyError, TypeError):
            raise SyncError("bad header in repo")
        if saved and saved[:16] == salt:
            self.vault = Vault(self.repo, salt, saved[16:])
        elif self.password:
            self.vault = Vault.from_password(self.repo, salt, self.password)
        else:
            self.ask_password()
        try:
            self.vault.open("check", check)
        except SyncError:
            raise SyncError(tr("Wrong password for this repo.", "এই repo-র পাসওয়ার্ড মেলেনি।"))
        self.vault.load()

    def ask_password(self):
        raise SyncError(tr("Enter the encryption password.", "এনক্রিপশন পাসওয়ার্ড দিন।"))

    def refuse_public_repo(self):
        """Chats can hold passwords. If the repo can be read without a login, send nothing."""
        url = re.sub(r"^(?:ssh://)?git@([^:/]+)[:/](.+)$", r"https://\1/\2", self.cfg.url)
        if url.startswith("http") and self.git(
                "-c", "credential.helper=", "-c", "core.askPass=", "-c", "http.extraHeader=",
                "ls-remote", url, anonymous=True)[0] == 0:
            raise SyncError(tr("Stopped: anyone can read this repo (public). Make it private first.", "থামানো হয়েছে: এই repo সবাই দেখতে পারে (public)। আগে private করুন।"))

    def merge_all(self):
        for project in self.cfg.projects:
            key, local = project_key(project), chat_dir(project)
            names = {}
            for f in local.rglob("*") if local.exists() else []:
                if f.is_file() and not f.name.endswith(TMP):
                    rel = f.relative_to(local).as_posix()
                    names[rel.lower()] = rel
            for ident, (path, _, _) in self.vault.index.items():
                if ident.startswith(key + "/"):
                    names.setdefault(ident[len(key) + 1:], path[len(key) + 1:])
            for _, rel in sorted(names.items()):
                try:
                    self.merge_file(key + "/" + rel, local / PurePosixPath(rel))
                except OSError as e:
                    self.deferred += 1
                    self.notes.append("%s: %s" % (rel, e))

    def merge_file(self, path, lpath):
        if lpath.exists() and lpath.stat().st_size > MAX_BYTES:
            self.notes.append(tr("Skipped, larger than 95 MB: ", "৯৫ MB-র বড় ফাইল বাদ: ") + lpath.name)
            return
        ident, vault = path.lower(), self.vault
        jsonl = lpath.suffix.lower() == ".jsonl"
        full = read(lpath)
        local = full
        if jsonl and full is not None:
            local = full[: full.rfind(b"\n") + 1]  # Claude may be half way through writing a line
        lh, rh, base = digest(local), vault.digest(ident), self.state.get(ident)

        if lh == rh:
            self.state[ident] = lh
        elif rh is None or (local is not None and rh == base):  # only this PC changed
            vault.put(path, local)
            self.state[ident] = lh
            self.sent += 1
        elif local is None:
            if rh == base:
                return  # deleted here on purpose: do not bring it back, do not delete it elsewhere
            write_local(lpath, vault.read(ident), None)
            self.state[ident] = rh
            self.received += 1
        else:
            remote = vault.read(ident)
            merged = remote if lh == base else self.merge_both(path, lpath, local, remote, jsonl)
            mh = digest(merged)
            if mh != rh:
                vault.put(path, merged)
                self.sent += 1
            if mh != lh:
                # Leave a chat alone while it is in use; a later run picks it up.
                if time.time() - lpath.stat().st_mtime < QUIET_SECONDS or full != local:
                    self.deferred += 1
                    return
                write_local(lpath, merged, full)
                self.received += 1
            self.state[ident] = mh

    def merge_both(self, path, lpath, local, remote, jsonl):
        if jsonl:
            return merge_lines(local, remote)
        if lpath.name.lower() == "memory.md":
            return merge_lines(remote, local)
        tag = ".conflict-" + digest(remote)[:6] + lpath.suffix
        other = lpath.with_name(lpath.name + tag)
        write_local(other, remote, read(other))
        self.vault.put(path + tag, remote)
        self.notes.append(tr("Changed on both PCs, kept both: ", "দুই পিসিতেই বদলেছে, দুটিই রাখা হলো: ") + lpath.name)
        return local

    def load_state(self):
        self.state = {}
        if self.state_file.exists():
            for line in self.state_file.read_text("utf-8").splitlines():
                h, _, ident = line.partition(" ")
                self.state[ident] = h

    def save_state(self):
        new = self.state_file.with_suffix(".new")
        new.write_text("".join("%s %s\n" % (h, i) for i, h in self.state.items()), "utf-8")
        os.replace(new, self.state_file)

    def must(self, *args):
        code, out = self.git(*args)
        if code:
            raise SyncError(tr("git problem: ", "git সমস্যা: ") + out.strip()[:400])
        return out

    def git(self, *args, anonymous=False):
        # A neutral identity keeps the user's name and email out of the commits.
        opts = ["core.autocrlf=false", "core.longpaths=true", "commit.gpgsign=false", "core.hooksPath=/dev/null",
                "user.name=chat-sync", "user.email=chat-sync@localhost"]
        env = dict(os.environ, GIT_TERMINAL_PROMPT="0", LC_ALL="C")
        if anonymous:
            env.update(GIT_ASKPASS="", SSH_ASKPASS="")
        try:
            p = subprocess.run([self.git_exe] + [a for o in opts for a in ("-c", o)] + list(args), cwd=str(self.repo), env=env,
                               stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               timeout=300, creationflags=subprocess.CREATE_NO_WINDOW)
        except FileNotFoundError:
            raise SyncError(tr("Git was not found. Install it from git-scm.com.", "Git পাওয়া যায়নি। git-scm.com থেকে ইনস্টল করুন।"))
        except subprocess.TimeoutExpired:
            raise SyncError(tr("git did not answer within 5 minutes.", "git ৫ মিনিটেও সাড়া দেয়নি।"))
        return p.returncode, p.stdout.decode("utf-8", "replace")


user32 = ctypes.WinDLL("user32", use_last_error=True)
shell32 = ctypes.WinDLL("shell32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)
for dll, name, res, args in (
        (user32, "DefWindowProcW", LRESULT, [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]),
        (user32, "CreateWindowExW", wt.HWND, [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD] + [ctypes.c_int] * 4
            + [wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID]),
        (user32, "FindWindowW", wt.HWND, [wt.LPCWSTR, wt.LPCWSTR]),
        (user32, "PostMessageW", wt.BOOL, [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]),
        (user32, "DestroyWindow", wt.BOOL, [wt.HWND]),
        (user32, "SetForegroundWindow", wt.BOOL, [wt.HWND]),
        (user32, "AllowSetForegroundWindow", wt.BOOL, [wt.DWORD]),
        (user32, "GetWindowThreadProcessId", wt.DWORD, [wt.HWND, ctypes.POINTER(wt.DWORD)]),
        (user32, "SetTimer", ctypes.c_size_t, [wt.HWND, ctypes.c_size_t, wt.UINT, wt.LPVOID]),
        (user32, "CreatePopupMenu", wt.HMENU, []),
        (user32, "AppendMenuW", wt.BOOL, [wt.HMENU, wt.UINT, ctypes.c_size_t, wt.LPCWSTR]),
        (user32, "TrackPopupMenu", ctypes.c_int, [wt.HMENU, wt.UINT] + [ctypes.c_int] * 3 + [wt.HWND, wt.LPVOID]),
        (user32, "DestroyMenu", wt.BOOL, [wt.HMENU]),
        (user32, "CreateIconFromResourceEx", wt.HICON,
            [ctypes.c_char_p, wt.DWORD, wt.BOOL, wt.DWORD, ctypes.c_int, ctypes.c_int, wt.UINT]),
        (kernel32, "GetModuleHandleW", wt.HMODULE, [wt.LPCWSTR]),
        (kernel32, "CreateMutexW", wt.HANDLE, [wt.LPVOID, wt.BOOL, wt.LPCWSTR]),
        (kernel32, "OpenMutexW", wt.HANDLE, [wt.DWORD, wt.BOOL, wt.LPCWSTR]),
        (kernel32, "CloseHandle", wt.BOOL, [wt.HANDLE])):
    f = getattr(dll, name)
    f.restype, f.argtypes = res, args


class WNDCLASS(ctypes.Structure):
    _fields_ = [("style", wt.UINT), ("proc", WNDPROC), ("cls_extra", ctypes.c_int), ("wnd_extra", ctypes.c_int),
                ("instance", wt.HINSTANCE), ("icon", wt.HICON), ("cursor", wt.HANDLE), ("brush", wt.HBRUSH),
                ("menu", wt.LPCWSTR), ("name", wt.LPCWSTR)]


class NOTIFYICONDATA(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("hwnd", wt.HWND), ("id", wt.UINT), ("flags", wt.UINT), ("message", wt.UINT),
                ("icon", wt.HICON), ("tip", wt.WCHAR * 128), ("state", wt.DWORD), ("state_mask", wt.DWORD),
                ("info", wt.WCHAR * 256), ("version", wt.UINT), ("info_title", wt.WCHAR * 64),
                ("info_flags", wt.DWORD), ("guid", ctypes.c_byte * 16), ("balloon_icon", wt.HICON)]


shell32.Shell_NotifyIconW.argtypes = [wt.DWORD, ctypes.POINTER(NOTIFYICONDATA)]
shell32.Shell_NotifyIconW.restype = wt.BOOL


def dot_image(color):
    """A round 32x32 icon image in the given #rrggbb colour."""
    rgb = bytes.fromhex(color[1:])
    rows = b""
    for y in range(32):
        for x in range(32):
            alpha = max(0.0, min(1.0, 15 - ((x - 15.5) ** 2 + (y - 15.5) ** 2) ** 0.5))
            rows += rgb[::-1] + bytes([int(alpha * 255)])
    return struct.pack("<IiiHHIIiiII", 40, 32, 64, 1, 32, 0, len(rows), 0, 0, 0, 0) + rows + bytes(32 * 4)


def dot_icon(color):
    data = dot_image(color)
    return user32.CreateIconFromResourceEx(data, len(data), True, 0x30000, 32, 32, 0)


class Tray:
    """The icon next to the clock. It runs on its own thread and reports "open", "sync" or "quit" to a queue."""
    CLICK, OPEN, UPDATE = 0x8001, 0x8002, 0x8003  # WM_APP + n

    def __init__(self, events, color, tip):
        self.events, self.color, self.tip, self.alert = events, color, tip, None
        self.icons, self.added, self.hwnd = {}, False, None
        ready = threading.Event()
        self.thread = threading.Thread(target=self.loop, args=(ready,), daemon=True)
        self.thread.start()
        ready.wait(5)

    def update(self, color, tip, alert=None):
        self.color, self.tip = color, tip
        self.alert = alert or self.alert
        user32.PostMessageW(self.hwnd, self.UPDATE, 0, 0)

    def close(self):
        user32.PostMessageW(self.hwnd, self.UPDATE, 1, 0)
        self.thread.join(3)

    def loop(self, ready):
        self.proc = WNDPROC(self.on_message)  # kept alive for as long as Windows may call it
        self.taskbar_created = user32.RegisterWindowMessageW("TaskbarCreated")
        instance = kernel32.GetModuleHandleW(None)
        wc = WNDCLASS(proc=self.proc, instance=instance, name=INSTANCE + "Tray")
        user32.RegisterClassW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(0, wc.name, APP, 0, 0, 0, 0, 0, None, None, instance, None)
        self.draw()
        user32.SetTimer(self.hwnd, 1, 3000, None)  # at logon the taskbar may not be there yet
        ready.set()
        msg = wt.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.DispatchMessageW(ctypes.byref(msg))

    def draw(self):
        if self.color not in self.icons:
            self.icons[self.color] = dot_icon(self.color)
        n = NOTIFYICONDATA(size=ctypes.sizeof(NOTIFYICONDATA), hwnd=self.hwnd, id=1, flags=1 | 2 | 4,
                           message=self.CLICK, icon=self.icons[self.color], tip=self.tip[:127])
        if not self.added:
            self.added = bool(shell32.Shell_NotifyIconW(0, ctypes.byref(n)))
        if self.added and self.alert:
            n.flags |= 0x10
            n.info, n.info_title, n.info_flags, self.alert = self.alert[:255], APP, 2, None
        if self.added:
            shell32.Shell_NotifyIconW(1, ctypes.byref(n))

    def on_message(self, hwnd, msg, wparam, lparam):
        if msg == self.CLICK:
            if lparam in (0x202, 0x405):  # left click, or a click on the warning
                self.events.put("open")
            elif lparam == 0x205:
                self.menu()
        elif msg == self.OPEN:
            self.events.put("open")
        elif msg == 0x10:  # WM_CLOSE, sent by the installer
            self.events.put("quit")
        elif msg == self.UPDATE and wparam == 1:
            n = NOTIFYICONDATA(size=ctypes.sizeof(NOTIFYICONDATA), hwnd=hwnd, id=1)
            shell32.Shell_NotifyIconW(2, ctypes.byref(n))
            user32.DestroyWindow(hwnd)
        elif msg == self.UPDATE:
            self.draw()
        elif msg == 0x113:  # WM_TIMER
            if not self.added:
                self.draw()
        elif msg == 2:  # WM_DESTROY
            user32.PostQuitMessage(0)
        elif msg == self.taskbar_created:  # Explorer restarted and forgot the icon
            self.added = False
            self.draw()
        else:
            return user32.DefWindowProcW(hwnd, msg, wparam, lparam)
        return 0

    def menu(self):
        menu, pos = user32.CreatePopupMenu(), wt.POINT()
        items = ((1, tr("Open", "খুলুন"), "open"), (2, tr("Sync now", "এখনই সিঙ্ক করুন"), "sync"),
                 (3, tr("Quit", "অ্যাপ বন্ধ করুন"), "quit"))
        for ident, text, _ in items:
            user32.AppendMenuW(menu, 0, ident, text)
        user32.GetCursorPos(ctypes.byref(pos))
        user32.SetForegroundWindow(self.hwnd)  # so that a click elsewhere closes the menu
        chosen = user32.TrackPopupMenu(menu, 0x100 | 0x80 | 2, pos.x, pos.y, 0, self.hwnd, None)
        user32.DestroyMenu(menu)
        for ident, _, event in items:
            if ident == chosen:
                self.events.put(event)


class App:
    YELLOW, GREEN, RED = "#9a6700", "#1a7f37", "#cf222e"

    def __init__(self, root):
        self.root = root
        self.busy, self.results, self.events = False, queue.Queue(), queue.Queue()
        self.last_error = None
        root.title(APP)
        root.option_add("*Font", ("Nirmala UI", 11))
        root.protocol("WM_DELETE_WINDOW", root.withdraw)  # the tray icon stays
        cfg = Config.load()
        self.build(cfg.url, "\n".join(cfg.projects), "")
        self.tray = Tray(self.events, self.YELLOW, APP)
        self.start()
        root.after(INTERVAL_MS, self.tick)
        self.watch_tray()

    def build(self, url, projects, log):
        import tkinter as tk
        from tkinter import scrolledtext
        box = self.box = tk.Frame(self.root, padx=16, pady=12)
        box.pack(fill="both", expand=True)

        self.status = tk.Label(box, font=("Nirmala UI", 13, "bold"), anchor="w", justify="left")
        self.status.pack(fill="x", pady=(0, 8))
        box.bind("<Configure>", lambda e: self.status.config(wraplength=max(200, e.width - 40)))
        self.sync_btn = tk.Button(box, text=tr("Sync now", "এখনই সিঙ্ক করুন"), command=self.start, pady=6)
        self.sync_btn.pack(fill="x")
        tk.Label(box, text=tr("Private git repo URL (the same on every PC)", "Private git repo-র URL (দুই পিসিতে একই)"), anchor="w").pack(fill="x", pady=(10, 0))
        self.url = tk.Entry(box)
        self.url.pack(fill="x")
        tk.Label(box, text=tr("Project folders (one per line, as on this PC)", "প্রজেক্ট ফোল্ডার (এক লাইনে একটি, এই পিসির পাথ)"), anchor="w").pack(fill="x", pady=(10, 0))
        self.projects = tk.Text(box, height=3, width=60)
        self.projects.pack(fill="x")
        self.password_label = tk.Label(box, anchor="w", justify="left")
        self.password_label.pack(fill="x", pady=(10, 0))
        pair = tk.Frame(box)
        pair.pack(fill="x")
        self.password, self.repeat = tk.Entry(pair, show="\u2022"), tk.Entry(pair, show="\u2022")
        self.password.pack(side="left", fill="x", expand=True)
        tk.Label(pair, text=tr("Repeat:", "আবার লিখুন:")).pack(side="left", padx=6)
        self.repeat.pack(side="left", fill="x", expand=True)
        self.label_password()
        row = tk.Frame(box)
        row.pack(fill="x", pady=8)
        self.save_btn = tk.Button(row, text=tr("Save settings", "সেটিংস সেভ করুন"), command=self.save)
        self.save_btn.pack(side="left")
        tk.Button(row, text=tr("বাংলা", "English"), command=self.switch_language).pack(side="left", padx=8)
        tk.Button(row, text=tr("Quit", "অ্যাপ বন্ধ করুন"), command=self.quit).pack(side="right")
        self.log = scrolledtext.ScrolledText(box, height=8, width=60, state="disabled")
        self.log.pack(fill="both", expand=True)
        self.url.insert(0, url)
        self.projects.insert("1.0", projects)
        if log:
            self.write_log(log)

    def label_password(self):
        if Syncer(Config.load()).key_file.exists():
            text = tr("Encryption password (saved on this PC, leave empty)", "এনক্রিপশন পাসওয়ার্ড (এই পিসিতে সেভ আছে, খালি রাখুন)")
        else:
            text = tr("Encryption password (at least %d characters, the same on every PC)",
                      "এনক্রিপশন পাসওয়ার্ড (অন্তত %d অক্ষর, সব পিসিতে একই)") % MIN_PASSWORD
        self.password_label.config(text=text)

    def switch_language(self):
        if self.busy:
            return
        set_language(tr("bn", "en"))
        Config.load_keeping_language().save()
        kept = self.url.get(), self.projects.get("1.0", "end-1c"), self.log.get("1.0", "end").strip()
        self.box.destroy()
        self.build(*kept)
        self.start()

    def tick(self):
        self.start()
        self.root.after(INTERVAL_MS, self.tick)

    def watch_tray(self):
        while not self.events.empty():
            event = self.events.get()
            if event == "quit":
                return self.quit()
            if event == "sync":
                self.start()
            if event == "open":
                self.root.deiconify()
                self.root.lift()
                self.root.focus_force()
        self.root.after(150, self.watch_tray)

    def quit(self):
        self.tray.close()
        self.root.destroy()

    def show(self, color, text, alert=None):
        self.status.config(fg=color, text=text)
        self.tray.update(color, APP + "\n" + text, alert)

    def write_log(self, text):
        self.log.config(state="normal")
        self.log.insert("end", text + "\n")
        self.log.delete("1.0", "end-500l")
        self.log.see("end")
        self.log.config(state="disabled")

    def save(self):
        from tkinter import messagebox
        lines = [l.strip() for l in self.projects.get("1.0", "end").splitlines()]
        cfg = Config(self.url.get().strip(), [l for l in lines if l])
        if cfg.problem():
            messagebox.showwarning(APP, cfg.problem())
            return
        password = self.password.get()
        if password != self.repeat.get():
            return messagebox.showwarning(APP, tr("The two passwords are not the same.", "দুটি পাসওয়ার্ড এক নয়।"))
        if password and len(password) < MIN_PASSWORD:
            return messagebox.showwarning(APP, tr("The password needs at least %d characters.",
                                                  "পাসওয়ার্ড অন্তত %d অক্ষরের হতে হবে।") % MIN_PASSWORD)
        cfg.save()
        self.start(password)

    def start(self, password=""):
        if self.busy:
            return
        cfg = Config.load()
        if cfg.problem():
            self.show(self.YELLOW, tr("Setup needed: ", "সেটআপ বাকি: ") + cfg.problem())
            return
        if not password and not Syncer(cfg).key_file.exists():
            self.show(self.YELLOW, tr("Setup needed: ", "সেটআপ বাকি: ") + tr("Enter the encryption password.", "এনক্রিপশন পাসওয়ার্ড দিন।"))
            return
        self.set_busy(True)
        self.show(self.YELLOW, tr("Syncing...", "সিঙ্ক হচ্ছে..."))
        threading.Thread(target=self.work, args=(cfg, password), daemon=True).start()
        self.root.after(200, self.poll)

    def set_busy(self, busy):
        self.busy = busy
        for b in (self.sync_btn, self.save_btn):
            b.config(state="disabled" if busy else "normal")

    def work(self, cfg, password):
        try:
            self.results.put(Syncer(cfg, password).run())
        except Exception as e:  # shown to the user, and the next tick tries again
            self.results.put(e)

    def poll(self):
        try:
            r = self.results.get_nowait()
        except queue.Empty:
            self.root.after(200, self.poll)
            return
        self.set_busy(False)
        now = time.strftime("%I:%M %p").lstrip("0")
        if isinstance(r, Exception):
            # Warn once per problem, not every two minutes.
            self.show(self.RED, tr("Not synced (%s). See the log below.", "সিঙ্ক হয়নি (%s)। নিচের লগ দেখুন।") % now, str(r) if str(r) != self.last_error else None)
            self.last_error = str(r)
            self.write_log("%s  %s" % (now, r))
            return
        self.last_error = None
        self.password.delete(0, "end")
        self.repeat.delete(0, "end")
        self.label_password()
        if r.deferred:
            self.show(self.YELLOW, tr("This PC's chats are sent (%s). %d file(s) from the other PC are still to be merged, will retry soon.", "এই পিসির চ্যাট পাঠানো হয়েছে (%s)। অন্য পিসির %dটি ফাইল এখনও মেলানো বাকি, একটু পরে আবার চেষ্টা হবে।") % (now, r.deferred))
        else:
            self.show(self.GREEN, tr("Everything is synced (%s). You can switch to your other PC now.", "সব সিঙ্ক হয়েছে (%s)। এখন অন্য পিসিতে যেতে পারেন।") % now)
        if r.sent or r.received or r.notes:
            self.write_log("\n    ".join([tr("%s  sent: %d, received: %d", "%s  পাঠানো: %d, আনা: %d") % (now, r.sent, r.received)] + r.notes))


def stop_running():
    """Close a running copy so that an update can take its place."""
    tray = user32.FindWindowW(INSTANCE + "Tray", None)
    if tray:
        user32.PostMessageW(tray, 0x10, 0, 0)
    for _ in range(100):
        h = kernel32.OpenMutexW(0x100000, False, INSTANCE)
        if not h:
            return
        kernel32.CloseHandle(h)
        time.sleep(0.1)
    sys.exit("The old copy is still running. Close it and run this again.")


def first_settings(package):
    """On a new PC, start from settings.txt in the setup folder. Never touches existing settings."""
    f = package / "settings.txt"
    if (DATA / "config.txt").exists() or not f.exists():
        return
    lines = f.read_text("utf-8-sig").splitlines()
    set_language(next((l[5:].strip() for l in lines if l.startswith("lang=")), ""))
    cfg = Config()
    cfg.url = next((l[4:].strip() for l in lines if l.startswith("url=")), "")
    cfg.projects = [l[8:].strip() for l in lines if l.startswith("project=") and Path(l[8:].strip()).is_dir()]
    cfg.save()


SHORTCUT = Path(os.environ["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs" / (APP + ".lnk")


def add_shortcut(pythonw, target):
    image, icon = dot_image(App.GREEN), DATA / "icon.ico"
    icon.write_bytes(struct.pack("<HHHBBBBHHII", 0, 1, 1, 32, 32, 0, 0, 1, 32, len(image), 22) + image)
    # Paths travel as environment variables, so no character in them needs quoting.
    env = dict(os.environ, L=str(SHORTCUT), T=str(pythonw), A='"%s"' % target, D=str(DATA), I=str(icon))
    done = subprocess.run(["powershell", "-NoProfile", "-Command",
                           "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:L); $s.TargetPath=$env:T; "
                           "$s.Arguments=$env:A; $s.WorkingDirectory=$env:D; $s.IconLocation=$env:I; $s.Save()"], env=env)
    if done.returncode or not SHORTCUT.exists():
        print("Could not add the Start menu shortcut. The app itself is installed.")


def install():
    import winreg
    stop_running()
    DATA.mkdir(parents=True, exist_ok=True)
    target = DATA / "claude_chat_sync.pyw"
    shutil.copyfile(__file__, target)
    first_settings(Path(__file__).resolve().parent.parent)
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE) as k:
        winreg.SetValueEx(k, "ClaudeChatSync", 0, winreg.REG_SZ, '"%s" "%s" --background' % (pythonw, target))
    add_shortcut(pythonw, target)
    subprocess.Popen([str(pythonw), str(target), "--background"], cwd=str(DATA))
    print("Installed. Look for the round icon next to the clock (under ^ if it is hidden).")
    print("To open it, search for Claude Chat Sync in the Start menu.")
    print("It starts with Windows. The window opens by itself if it still needs settings.")


def uninstall():
    import winreg
    stop_running()
    if SHORTCUT.exists():
        SHORTCUT.unlink()
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE) as k:
            winreg.DeleteValue(k, "ClaudeChatSync")
    except FileNotFoundError:
        pass
    print("Stopped. It will no longer start with Windows.")
    print("Your Claude chats are untouched. Settings and backups remain in", DATA)


def once():
    """One sync without a window, used by the tests."""
    try:
        r = Syncer(Config.load(), os.environ.get("CCS_PASSWORD", "")).run()
        text, code = "\n".join(["ok sent=%d received=%d deferred=%d" % (r.sent, r.received, r.deferred)] + r.notes), 0
    except SyncError as e:
        text, code = "error %s" % e, 1
    (DATA / "last-run.txt").write_text(text + "\n", "utf-8")
    sys.exit(code)


def main():
    if "--install" in sys.argv:
        return install()
    if "--uninstall" in sys.argv:
        return uninstall()
    if "--once" in sys.argv:
        return once()
    import tkinter as tk
    ctypes.windll.shcore.SetProcessDpiAwareness(1)
    main.mutex = kernel32.CreateMutexW(None, False, INSTANCE)
    if ctypes.get_last_error() == 183:  # already running: ask it to open its window
        user32.AllowSetForegroundWindow(0xFFFFFFFF)
        user32.PostMessageW(user32.FindWindowW(INSTANCE + "Tray", None), Tray.OPEN, 0, 0)
        return
    root = tk.Tk()
    cfg = Config.load()
    if "--background" in sys.argv and not cfg.problem() and Syncer(cfg).key_file.exists():
        root.withdraw()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
