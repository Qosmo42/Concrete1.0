# Deployment and Plan B

## Verified sources

The Deployxa homepage lists Free with 3 projects, 512 MB RAM, shared CPU and included monthly compute. Check current limits again before recording: [Deployxa](https://deployxa.com/), [quickstart](https://docs.deployxa.com/docs/quickstart), [CLI](https://docs.deployxa.com/docs/cli-ref-all), [custom Dockerfiles](https://docs.deployxa.com/docs/dockerfile). Sources checked on 20 December 2026.

This handoff **does not create or deploy a Deployxa project**. No account credentials, GitHub repository URL or provider project ID were supplied. The public Manus hosting target and root Dockerfile are prepared; Deployxa and Hugging Face readiness must be checked in the owners' accounts.

## Container contract

`Dockerfile` is a two-stage Node 22 build. It installs with the committed lockfile, compiles Vite and the Node entrypoint, installs production dependencies, runs as `node`, exposes port 3000 and responds to `$PORT`. `/api/health` is unauthenticated. Do not use a different port variable on the provider unless `PORT` is also set.

The Dockerfile copies only `client`, `server`, `shared`, `assets`, build configuration, `rules` and the demo manifest. It does **not** copy `.env`, model evaluations, photos or videos. There is no database migration or persistent disk dependency.

## Deployxa: Git deployment

1. Sign up and connect GitHub, limited to the intended public repository. Confirm email and available Free quota.
2. Create a project from the repository, branch `main`. Choose Dockerfile build if the stack detector does not select it.
3. Keep the exposed port 3000, or set `PORT` consistently with the provider's assigned port. No application secrets are needed for the core.
4. Deploy. Open `/api/health` and confirm `ok: true` and the intended frozen version. Verify `/api/classify` with a real photo, and `/api/compare` for the final cities.
5. Test the phone URL on cellular data, not local Wi-Fi. Warm the app before the demo if the provider sleeps. The guide says the free plan may sleep; the precise idle policy must be verified in the current documentation/dashboard.
6. If an older version needs recovery, use the provider's rollback. The repository has a Git tag, not a claim of a provider release.

## Deployxa: CLI

Install the official CLI and authenticate interactively. Never paste credentials or tokens into a repository or the team chatbot.

```bash
npm install -g @deployxa/cli
deployxa login
deployxa deploy
```

If the current CLI requires linking a project first, use `deployxa link` before deploy. See the official CLI reference for the exact command syntax, flags and noninteractive authentication. `deployxa logs` is useful for startup problems; `deployxa rollback` is the recovery command documented by the provider. Do not automate rollback blindly without identifying the accepted prior release.

## Automatic deploys off at freeze

When GitHub-to-Deployxa auto-deploy is enabled, disable automatic production deploys on the provider's project after the frozen `v1.0` version is verified. For Hugging Face, a manual release Space avoids a connected training branch. Managed Manus publishing auto-deploy is off in the saved configuration (`publishing.auto_publish: false`). The local Git tag alone does not stop a provider from redeploying.

## Plan B: Hugging Face Docker Space

Keep the same Dockerfile and application. No image is rebuilt from a different app version.

1. Create a **public Docker Space** named `bin-truth` under the team account. If you use `git push`, follow the Space's HTTPS/SSH instructions and use a scoped write token only in your Git credential helper. Do not commit it.
2. Copy the contents of `docs/HF_SPACE_README.md` to the Space root as **README.md**. Copy this repository's Dockerfile and required source directories unchanged. The Space README must remain at the root; it cannot replace the project README in the main repo.
3. Set `app_port: 3000` to match the container and its `PORT`. The guide originally used 8000; this implementation consistently uses 3000.
4. Add the Space remote and push:

```bash
git remote add space https://huggingface.co/spaces/YOUR_USER/bin-truth
git push space HEAD:main
```

The actual username and Space URL must be filled by the owner. This handoff does not assume a Space exists.
5. Watch the build logs. Open `https://YOUR_USER-bin-truth.hf.space/api/health`, then the root URL on cellular data. Confirm `/api/municipalities`, classification and comparison.
6. Record the Space URL, freeze date and health response in the release handoff. Test it once **after** the final data/model replacement.

Hugging Face is a fallback, not a backup of browser-local photos. Because the app holds photos only in memory, there is no uploaded photo state to restore. A cold Space may need warming before a demo. Check free-CPU sleep and memory policy at the time of release.

## Local contingency

If both public services are unavailable, use the local flow in README with the frozen code. A video recorded against localhost must say it was recorded locally, not on a public URL. Restore `REPOSITORY_URL` and `FEEDBACK_URL` for the team's real public links; these are intentionally blank/placeholder until supplied.
