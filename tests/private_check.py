#!/usr/bin/env python3
"""tools/check_private.py against a make-believe repository: one example of every general pattern has to be found, the made-up forms
not; and the private word list, here a list of made-up words, has to work: its words found, its "allow" respected, the file names and
the last commit's author checked, and without a list one neutral line. The general examples are put together from pieces, so that
the checker does not find them in this file."""
import os, subprocess, sys, tempfile
j = "".join
HERE = os.path.dirname(os.path.abspath(__file__)); CHECK = os.path.join(HERE, "..", "tools", "check_private.py")
BAD = {  # what the checker says: one line that has to be found
    "address": "phone " + j(["3C:22:", "FB:12:34:56"]),
    "address with -": "phone " + j(["3C-22-", "FB-12-34-56"]),
    "VIN": "car " + j(["WB", "A3K510", "00F123456"]),
    "home folder": "cd " + j(["/Us", "ers/", "Someone/x"]),
    "Windows home folder": "cd " + j(["C:", "\\", "Users", "\\", "x"]),
    "telephone": "call " + j(["+1555", "0100123"]),
    "e-mail": "mail " + j(["some.one", "@", "example.org"]),
}
MORE = [j(["/ho", "me/", "Bob"]), j(["d:", "\\\\", "users"])]
GOOD = ["00:11:22:33:44:55", "AA:AA:AA:AA:AA:AA", "00-11-22-33-44-55", "v2026.12.20 +1234567 C:\\Program Files"]
# the word list: made-up words, in the format of the real one
WORDS = ("[private name]\nregex = zzname\nallow = example.org/zznameprojects/thing\n\n"
         "[private repository]\nregex = zzrepo\n\n[internal version]\nregex = \\bZZ[0-9]\\b\n")
LISTED = {"private name": "by Zzname", "private repository": "repo zzrepo-x", "internal version": "version ZZ7"}
LISTED_MORE = ["https://example.org/zznameprojects/other", "zzname https://example.org/zznameprojects/thing", "ZZNAME"]
LISTED_GOOD = ["https://example.org/zznameprojects/thing", "ZZ12 ZZ zz name", "see https://example.org/zznameprojects/thing/issues"]
NEUTRAL = "no private word list (CHECK_PRIVATE_WORDS or .private-words): only the general patterns were checked"
bad = 0


def ok(name, good, more=""):
    global bad
    print(("  ok   " if good else "BAD   ") + name + ((": " + more) if more and not good else "")); bad += 0 if good else 1


def run(files, words=None, env_list=True, author=None):
    """the checker on a new repository with these files; words: the word list, given by CHECK_PRIVATE_WORDS (env_list) or as
    .private-words in the folder; author: make a commit by that name first"""
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as e:
        for name, text in files.items():
            os.makedirs(os.path.dirname(os.path.join(d, name)), exist_ok=True)
            with open(os.path.join(d, name), "w") as f: f.write(text + "\n")
        env = {k: v for k, v in os.environ.items() if k != "CHECK_PRIVATE_WORDS" and not k.startswith("GIT_")}
        if words is not None:
            path = os.path.join(e if env_list else d, "words.txt" if env_list else ".private-words")
            with open(path, "w") as f: f.write(words)
            if env_list: env["CHECK_PRIVATE_WORDS"] = path
        subprocess.run(["git", "init", "-q", d], check=True)
        if author:
            who = dict(env, GIT_AUTHOR_NAME=author, GIT_AUTHOR_EMAIL="nobody", GIT_COMMITTER_NAME=author, GIT_COMMITTER_EMAIL="nobody")
            subprocess.run(["git", "-C", d, "commit", "-q", "--allow-empty", "-m", "x"], check=True, env=who)
        p = subprocess.run([sys.executable, CHECK, d], capture_output=True, text=True, env=env)
        return p.returncode, p.stdout + p.stderr


# the general patterns, with and without a word list
for what, line in BAD.items():
    rc, out = run({"a.txt": line}); ok("found: " + what, rc == 1 and ("a.txt:1: %s\n" % what) in out and line.split()[1] not in out, out)
for line in MORE:
    rc, out = run({"a.txt": line}); ok("found: example %d of %d" % (MORE.index(line) + 1, len(MORE)), rc == 1 and "a.txt:1:" in out, out)
rc, out = run({"a.txt": "\n".join(GOOD), "LICENSE": BAD["e-mail"], "licenses/x.txt": BAD["VIN"]})
ok("not found: made-up addresses, other numbers; LICENSE and licenses/ are skipped", rc == 0 and "0 findings" in out, out)
rc, out = run({"a.txt": "\n".join(GOOD + list(LISTED.values()))})
ok("without a word list: only the general patterns, and the neutral line", rc == 0 and NEUTRAL in out and "WARNING" not in out, out)
rc, out = run({"a.txt": BAD["VIN"]}, words=WORDS); ok("with a word list: the general patterns too", rc == 1 and "a.txt:1: VIN\n" in out and NEUTRAL not in out, out)
rc, out = run({"a.txt": "x"}, words=""); ok("an empty word list counts as none", rc == 0 and NEUTRAL in out, out)

# the word list
for what, line in LISTED.items():
    rc, out = run({"a.txt": line}, words=WORDS)
    ok("word list, found: " + what, rc == 1 and ("a.txt:1: %s\n" % what) in out and line.split()[1] not in out, out)
for line in LISTED_MORE:
    rc, out = run({"a.txt": line}, words=WORDS)
    ok("word list, found: example %d of %d" % (LISTED_MORE.index(line) + 1, len(LISTED_MORE)), rc == 1 and "a.txt:1: private name\n" in out, out)
rc, out = run({"a.txt": "\n".join(LISTED_GOOD)}, words=WORDS); ok("word list, not found: inside the allowed literal, other forms", rc == 0 and "0 findings" in out, out)
rc, out = run({"docs/zzrepo-x.md": "x"}, words=WORDS); ok("word list, found: a file's name", rc == 1 and "docs/zzrepo-x.md: private repository in the file's name" in out, out)
rc, out = run({"a.txt": LISTED["private name"]}, words=WORDS, env_list=False)
ok("word list as .private-words in the folder: used, and not checked itself", rc == 1 and out.count("private name") == 1 and ".private-words" not in out.replace(NEUTRAL, ""), out)
rc, out = run({"a.txt": "x"}, words="[broken]\nallow = x\n"); ok("word list without a regex: stops", rc not in (0, 1) and "[broken] has no regex" in out, out)
with tempfile.TemporaryDirectory() as d:
    p = subprocess.run([sys.executable, CHECK, d], capture_output=True, text=True, env=dict(os.environ, CHECK_PRIVATE_WORDS=os.path.join(d, "none")))
    ok("CHECK_PRIVATE_WORDS names no file: stops", p.returncode not in (0, 1), p.stdout + p.stderr)
rc, out = run({"a.txt": "x"}, words=WORDS, author="Zzname"); ok("word list: the last commit's author, a warning", rc == 0 and "WARNING: the last commit's author" in out and "Zzname" not in out, out)
rc, out = run({"a.txt": "x"}, words=WORDS, author="Somebody"); ok("word list: another author, no warning", rc == 0 and "WARNING" not in out, out)
rc, out = run({"a.txt": "x"}, author="Zzname"); ok("without a word list: no warning about the author", rc == 0 and "WARNING" not in out, out)
print("ALL GOOD" if not bad else "%d BAD" % bad); sys.exit(1 if bad else 0)
