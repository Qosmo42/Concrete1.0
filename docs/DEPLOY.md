# Putting the site on Vercel

**Quickest way:** run `npx vercel@latest login`, sign in, then `npx vercel@latest --prod --yes` in this folder.
The steps below are the GitHub way, which updates the site on every push.

The whole project, including its API, runs on Vercel as it is. There is no separate backend,
no database to host, and **no environment variables or secret keys** to set.

## First time

1. Sign in at vercel.com with GitHub, choose **Add New → Project**, and import the repository.
2. Leave every setting alone. Vercel detects Next.js by itself. Press **Deploy**.

## Check it

- Open the site and finish the questionnaire once on your phone.
- Visit `/api/products`. You should see the product list as data.
- Open `/results` directly and refresh it. It should load, not show "not found".

## After that

Once the repository is connected, every push to `main` updates the live site. To undo a bad update, open **Deployments** in Vercel,
pick the last good one and choose **Promote to Production** (or Instant Rollback).

## Before you tell people about it

- Confirm the prices and pack sizes in `lib/catalogue.ts`.
- Ask a dermatologist to review the safety rules in `lib/engine.ts`.
- Add a privacy page. If you later save answers or add accounts or analytics, get advice on
  children's data first (India's DPDP Act needs verifiable parental consent under 18).
- Get permission before using brand photos.
