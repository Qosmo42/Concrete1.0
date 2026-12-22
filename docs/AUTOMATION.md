# How the showcase stays up to date

The showcase has two halves. They are kept apart on purpose, because anything that runs in a public repository (including its GitHub Actions logs) is public, and the list of private repositories must never appear there.

| Half | Where it runs | What it does | Publishes? |
|---|---|---|---|
| Discovery | Your own computer, or a **private** control repository | Finds new, changed, archived and deleted private repositories and writes draft notes | Never |
| Publishing gate | This public repository, on every pull request | Scans for secrets, code, private links and private terms; checks page links | Only after checks pass and you approve the merge |

## 1. Discovery (private)

`tools/showcase_sync.py` uses a read-only token to list your private repositories and compare them with a private registry file.

```
GITHUB_TOKEN=<read-only token> python tools/showcase_sync.py \
  --registry ../showcase-private/registry.json \
  --drafts ../showcase-private/drafts
```

It reports:

1. newly created private repositories,
2. repositories whose description, topics, languages or homepage changed,
3. repositories that were archived,
4. repositories that were deleted.

For each new or changed repository it writes a draft note into the private drafts folder. Drafts are notes for a human reviewer, not pages: they name the private repository and must never be copied here as they are. After you have reviewed the results, run it again with `--update-registry` to record the new state.

To run discovery on a schedule, put the example workflow in [private-control-workflow.example.yml](private-control-workflow.example.yml) into a **private** repository. It runs weekly and opens an issue in that private repository with the report. Nothing is sent to this public repository.

## 2. Writing and publishing a page

1. Write or update the project's pages under `projects/<slug>/` from the real repository contents. Do not invent features or status.
2. Leave out client names, hosts, ports, credentials, schemas, deployment scripts, prompts, agent skills and business logic.
3. Run the safety check locally with your private denylist:
   ```
   python tools/check_public_safety.py . --denylist ../showcase-private/denylist.txt --owner <your GitHub user>
   ```
4. Open a pull request. The **Public safety checks** workflow runs automatically.
5. Merge only after the checks pass and you have read the pages yourself.

## 3. Settings to switch on once

These are set in the repository's settings on GitHub:

- **Branch protection on `main`:** require a pull request, require the "Public safety checks" status to pass, and require one approval (your own review counts on a personal repository if "Require approvals" is left at 0 and you review before merging).
- **Secret `SHOWCASE_DENYLIST`:** one private term per line, for example the names of private repositories that are not shown here. Use terms of four or more characters; very short terms match ordinary words.
- **Secret scanning and push protection:** turn on in Settings, Code security.

## If something sensitive is ever published

Deleting a file in a new commit does not remove it from Git history. Rotate or revoke the secret at its source first, then rewrite the history of this repository and ask GitHub Support to clear cached views if needed.
