# Go live

The full path from "works on my computer" to "real people use it", in order. Each step links to
its own guide. Everything here has a free tier; none of it needs a credit card.

## 1. Make it yours

- [ ] [Rename the app](rename-the-app.md) and give it a unique `identifier`.
- [ ] Enable **two-factor authentication** on your GitHub account.
- [ ] [Protect the main branch](protect-the-main-branch.md) so CI must pass before merging.
- [ ] In the repository's **Settings → Advanced Security**, turn on secret scanning, push
      protection, Dependabot alerts and private vulnerability reporting.

## 2. Backend

- [ ] [Create a hosted Supabase project](create-a-hosted-project.md) and push the schema.
- [ ] Work through its **Auth settings** checklist (email confirmation, password rules, URLs, SMTP).
- [ ] Run the dashboard's **Advisors → Security Advisor** and fix every warning.
- [ ] [Make yourself the first admin](manage-admins.md#first-admin-on-a-hosted-project), then
      sign in and set up two-factor.
- [ ] [Turn on daily backups](back-up-and-restore.md) (the free plan has none) and test a restore once.

## 3. Web

- [ ] [Deploy the web app](deploy-the-web-app.md).
- [ ] Add the deployed URL to Supabase **Authentication → URL Configuration**.
- [ ] In `public/_headers`, replace `https://*.supabase.co` with your exact project URL.
- [ ] Check the headers at https://securityheaders.com (aim for A or better).

## 4. Desktop (if you ship it)

- [ ] In `src-tauri/tauri.conf.json`, replace `https://*.supabase.co` in **both** `csp` and
      `devCsp` with your exact project URL.
- [ ] [Build and sign installers](build-the-desktop-app.md).

## 5. When people start using it

- [ ] If you get sign-up spam, [add a CAPTCHA](add-a-captcha.md).
- [ ] Merge Dependabot pull requests when CI is green (weekly is fine).
- [ ] Free Supabase projects pause after a week without activity. Upgrade when you have real
      users who would notice, or restore it from the dashboard when needed.

Read the [security model](../explanation/security-model.md) once before launch so you know which
rules protect what.
