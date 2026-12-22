#!/usr/bin/env python3
"""Private discovery and change detection for the showcase.

RUN THIS ONLY ON YOUR OWN COMPUTER OR IN A PRIVATE REPOSITORY.
Its output names private repositories, so it must never run in the public
showcase repository's GitHub Actions (public logs) and its output must never
be committed here. See docs/AUTOMATION.md.

What it does, with a read-only token:
  1. Lists every repository the owner can see that is private.
  2. Compares them with a private registry file (JSON) kept outside this repo.
  3. Reports new, changed, archived and deleted private repositories.
  4. Writes draft page stubs for new or changed projects into a private
     drafts folder, for a human to review, sanitize and copy into a pull
     request on the public showcase.
It never writes to GitHub and never publishes anything.

Environment: GITHUB_TOKEN (read-only: metadata and contents of your repos).
Uses only the Python standard library.
"""
import argparse, datetime, hashlib, json, os, sys, urllib.request

API = "https://api.github.com"

def get(url, token):
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "showcase-sync"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def list_private_repos(token):
    repos, page = [], 1
    while True:
        batch = get(f"{API}/user/repos?visibility=private&affiliation=owner&per_page=100&page={page}", token)
        if not batch:
            return repos
        repos.extend(batch)
        page += 1

def fingerprint(repo, languages):
    basis = json.dumps({
        "description": repo.get("description") or "",
        "topics": sorted(repo.get("topics") or []),
        "languages": sorted(languages),
        "homepage": repo.get("homepage") or "",
    }, sort_keys=True)
    return hashlib.sha256(basis.encode()).hexdigest()[:16]

def stub(repo, languages):
    name = repo["name"]
    return f"""# DRAFT - NOT FOR PUBLICATION AS IS

Source: private repository (name kept out of the public page).
Detected: {datetime.date.today().isoformat()}

Before publishing, a human must:
- choose a public project name and slug that does not reveal anything private
- write overview, features, architecture and roadmap from the repository's real contents
- remove client names, hosts, credentials, schemas and internal logic
- run tools/check_public_safety.py with your private denylist

## Facts from the repository (for the reviewer)

- Repository: {name}
- Description: {repo.get('description') or '(none)'}
- Languages: {', '.join(languages) or '(none)'}
- Last push: {repo.get('pushed_at')}
- Archived: {repo.get('archived')}
- Empty: {repo.get('size', 0) == 0}
"""

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--registry", required=True, help="private JSON registry, outside the public repo")
    ap.add_argument("--drafts", required=True, help="private folder for draft stubs, outside the public repo")
    ap.add_argument("--update-registry", action="store_true", help="record the current state after review")
    args = ap.parse_args()
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        sys.exit("Set GITHUB_TOKEN to a read-only token.")
    reg = {}
    if os.path.exists(args.registry):
        with open(args.registry, encoding="utf-8") as f:
            reg = json.load(f)
    seen, report = {}, {"new": [], "changed": [], "archived": [], "deleted": []}
    for repo in list_private_repos(token):
        langs = list(get(repo["languages_url"], token).keys())
        fp = fingerprint(repo, langs)
        key = repo["full_name"]
        seen[key] = {"fingerprint": fp, "archived": repo.get("archived", False),
                     "showcase_slug": reg.get(key, {}).get("showcase_slug"),
                     "decision": reg.get(key, {}).get("decision", "undecided")}
        old = reg.get(key)
        if old is None:
            report["new"].append(key)
        elif old.get("fingerprint") != fp:
            report["changed"].append(key)
        if repo.get("archived") and not (old or {}).get("archived"):
            report["archived"].append(key)
        if key in report["new"] or key in report["changed"]:
            os.makedirs(args.drafts, exist_ok=True)
            with open(os.path.join(args.drafts, repo["name"] + ".md"), "w", encoding="utf-8") as f:
                f.write(stub(repo, langs))
    report["deleted"] = [k for k in reg if k not in seen]
    print(json.dumps(report, indent=2))
    if args.update_registry:
        with open(args.registry, "w", encoding="utf-8") as f:
            json.dump(seen, f, indent=2, sort_keys=True)
        print(f"Registry updated: {args.registry}")

if __name__ == "__main__":
    main()
