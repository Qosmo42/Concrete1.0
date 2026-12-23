# Git Workflow & Author Attribution Guide (`/docs/GIT_WORKFLOW.md`)

Every team member (**Habibur Rahman**, **Faiyaz**, **Jabir**, **Rishi**) must have verified commits attributed to their own GitHub account in repository history.

## 1. One-Time Local Git Identity Setup (Mandatory)

Run these commands inside the repository folder using the **exact name and email** linked to your GitHub account:

```bash
git config user.name "Your GitHub Display Name"
git config user.email "your-github-email@example.com"

# Verify before committing
git config user.name
git config user.email
```

> **Tip:** If your GitHub email is private, use your GitHub no-reply email (`<id>+<username>@users.noreply.github.com`) found in **GitHub -> Settings -> Emails**.

## 2. Branch Naming Convention

Never push directly to `main`. Always branch off the latest `main`:

```bash
git checkout main
git pull origin main
git checkout -b feat/<member>-<module>
```

| Member | Example Branch Name |
| --- | --- |
| Habibur Rahman | `feat/habibur-phase1-foundation` |
| Faiyaz | `feat/faiyaz-catalog` |
| Jabir | `feat/jabir-cart-checkout` |
| Rishi | `feat/rishi-dashboard-chat` |

## 3. Commit Message Convention

Use Conventional Commits:

- `feat(catalog): add category and price range filters`
- `feat(cart): implement checkout form and order tracker`
- `feat(dashboard): add seller product CRUD and order status updates`
- `fix(auth): handle concurrent 401 token refresh`
- `docs(prompts): append Phase 2 prompt log entry`

## 4. Pre-Push Checklist

1. Run `npm run build` in `/frontend` (and `/backend` if you are Habibur).
2. Confirm no `.env` files or secrets are staged (`git status`).
3. Confirm your prompt session is appended to `/docs/PROMPTS_LOG.md`.
4. Confirm author attribution:
   ```bash
   git log -1 --format="%an <%ae> - %s"
   ```
5. Push your branch and open a Pull Request:
   ```bash
   git push -u origin feat/<member>-<module>
   ```

## 5. Pull Request & Merge Rules

- Every PR requires at least **1 teammate approval** before merging into `main`.
- Use **Create a merge commit** or **Rebase and merge** (or Squash only on single-author PRs) so individual author commits remain clearly visible in GitHub Insights -> Contributors.
