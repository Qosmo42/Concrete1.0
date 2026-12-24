#!/usr/bin/env python3
"""Nothing from a real car or a real computer may be in this repository: Bluetooth or Wi-Fi addresses, VINs, home folders, telephone
numbers, e-mails. Further words that must not be published can be given in a private word list, which is never part of the repository.

  python3 tools/check_private.py [folder]      a git repository's folder, by default this one. Exit code 1 when anything is found,
                                               2 when it could not check

The word list: the file named by the environment variable CHECK_PRIVATE_WORDS, else .private-words in the checked folder if it is
there (git ignores it). Without one only the general patterns are checked, as on the public CI. Its format (configparser, no
interpolation): every section is one entry, and its name is what the checker prints; "regex" is a Python regular expression, matched
with case ignored; the optional "allow" is a literal: a match that lies inside an occurrence of it on the same line is fine.

  [a private name]
  regex = zzname
  allow = example.org/zznameprojects/thing

Findings are printed as "file:line: what", never the value itself: the log of a public repository is public."""
import configparser, os, re, subprocess, sys
ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = re.compile(r"^(src/wifi/rtw88/|LICENSE$|licenses/|src/langas/langas-[a-z]+\.bin$)")      # langas-*.bin: H.264 pictures, whose bytes once look like an e-mail
LIST = ".private-words"
# made-up addresses that the tests and the documentation use
MADE_UP = re.compile(r"^(00:11:22:33:44:55|66:77:88:99:AA:(BB|CC)|0[0-9D%]:AB:22:33:44:55|00:99:22:33:44:55|([0-9A-F]{2})(:\3){5}|0[02]:([0-9A-F]{2})(:\5){4}|02:00:00:00:00:01)$", re.I)
GENERAL = {"address": re.compile(r"(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:])"),
           "address with -": re.compile(r"(?<![0-9A-Fa-f-])(?:[0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f-])"),
           "VIN": re.compile(r"\bWB[ASXY][A-HJ-NPR-Z0-9]{14}\b"),
           "home folder": re.compile(r"/(?:Users|home)/[A-Za-z]", re.I),
           "Windows home folder": re.compile(r"\b[A-Z]:\\+Users\b", re.I),
           "telephone": re.compile(r"\+\d{8,}"), "e-mail": re.compile(r"\b[\w.+-]+@(?!v\d)[\w-]+\.[a-z]{2,}\b", re.I)}


def stop(why):
    print(why, file=sys.stderr); sys.exit(2)                    # 2, not 1: nothing was checked


def word_list(root):
    """the private word list: {what: (regex, allow or None)}, empty when there is none"""
    path = os.environ.get("CHECK_PRIVATE_WORDS") or None
    if path and (not os.path.exists(path) or os.path.isdir(path)): stop("CHECK_PRIVATE_WORDS does not name a file")
    if not path and os.path.isfile(os.path.join(root, LIST)): path = os.path.join(root, LIST)
    if not path: return None, {}
    c = configparser.ConfigParser(interpolation=None)
    try: c.read(path, encoding="utf-8")
    except configparser.Error as e: stop("the private word list cannot be read (%s)" % e.__class__.__name__)
    words = {}
    for what in c.sections():
        if not c.has_option(what, "regex"): stop("the private word list: [%s] has no regex" % what)
        try: words[what] = (re.compile(c.get(what, "regex"), re.I), c.get(what, "allow", fallback="") or None)
        except re.error: stop("the private word list: the regex of [%s] is not valid" % what)
    return path, words


def found(r, allow, line):
    """the matches of r in line that do not lie inside an occurrence of the literal allow"""
    spans = []
    s = line.find(allow) if allow else -1
    while s >= 0:
        spans.append((s, s + len(allow))); s = line.find(allow, s + 1)
    return [m for m in r.finditer(line) if not any(a <= m.start() and m.end() <= b for a, b in spans)]


def check(text, words):
    """the findings in one text: [(line number, what)]"""
    out = []
    for n, line in enumerate(text.split("\n"), 1):
        for what, r in GENERAL.items():
            out += [(n, what) for m in r.finditer(line) if not (what.startswith("address") and MADE_UP.match(m[0].replace("-", ":")))]
        for what, (r, allow) in words.items():
            out += [(n, what) for m in found(r, allow, line)]
    return out


def main():
    os.chdir(ROOT)
    path, words = word_list(ROOT)
    p = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], capture_output=True)
    if p.returncode: stop("not a git repository")
    mine = os.path.realpath(path) if path else None             # the list itself is never checked
    files = [f for f in p.stdout.decode().split("\0") if f and os.path.isfile(f) and f != LIST and os.path.realpath(f) != mine]
    bad = 0
    for f in files:
        for n, what in check(f, words):                          # a file's name may give it away too
            bad += 1; print("%s: %s in the file's name" % (f, what))
        if SKIP.match(f): continue
        with open(f, "rb") as h: text = h.read().decode("utf-8", "replace")
        for n, what in check(text, words):
            bad += 1; print("%s:%d: %s" % (f, n, what))         # not the value itself
    if not words:
        print("no private word list (CHECK_PRIVATE_WORDS or %s): only the general patterns were checked" % LIST)
    else:
        # the last commit's author and committer are published with it. Only a warning: they can be changed before publishing
        who = subprocess.run(["git", "log", "-1", "--format=%an %ae %cn %ce"], capture_output=True, text=True).stdout
        if any(found(r, allow, who) for r, allow in words.values()):
            print("WARNING: the last commit's author or committer matches the private word list. Before it is made public:\n"
                  "  git config user.name \"<public name>\"; git config user.email \"<public e-mail>\"\n"
                  "  git commit --amend --reset-author --no-edit     (older commits: git rebase -r <base> --exec \"git commit --amend --reset-author --no-edit\")")
    print("%d files, %d findings" % (len(files), bad) + (" (general patterns and %d entries of the private word list)" % len(words) if words else ""))
    return 1 if bad else 0


if __name__ == "__main__": sys.exit(main())
