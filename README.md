# Prem Editor

Modern, responsive technology blog and creator resource platform built with React, Vite, Tailwind CSS, Express, and Firebase (Firestore & Google Authentication).

## Features
- **Public Website**: Homepage with featured guides and keyword search, category archive pages with sorting (`Newest` / `Popular`) and pagination, article detail pages with copyable AI prompt blocks, downloadable resources, social sharing, related posts, and static legal/info pages (`About`, `Contact`, `Privacy Policy`, `Disclaimer`).
- **SEO**: Clean URLs, dynamic `<title>`, meta descriptions, Open Graph / Twitter cards, Schema.org JSON-LD (`WebSite` and `BlogPosting`), `/sitemap.xml`, and `/robots.txt`.
- **Admin Dashboard (`/admin`)**: Google Sign-In protected CMS with **Admin** and **Editor** role permissions, dashboard overview and activity log, full post lifecycle (create, edit, preview, publish, unpublish, schedule, delete), rich text editor with media embeds and AI prompt blocks, categories/tags management, homepage featured/recent controls, site settings & navigation/footer editor, team role management, and contact message inbox.

## Environment Variables
Copy `.env.example` to `.env` and configure:
```env
APP_URL="https://your-production-domain.com"
PORT=3000
```
Firebase Web SDK config is stored in `firebase-applet-config.json` (generated automatically during Firebase setup).

## Local Development
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
npm start
```

## Deploy to Netlify
`netlify.toml`, `public/_redirects`, `public/robots.txt`, `public/sitemap.xml`, and `netlify/functions/sitemap.mjs` are pre-configured.

1. Push this repository to GitHub (or GitLab/Bitbucket) and import it in **Netlify** → **Add new site**.
2. Netlify will automatically read `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Node version:** `22`
3. No secret environment variables are required on Netlify—Firebase Web config is loaded from `firebase-applet-config.json`. *(Optional: if you set a custom domain, Netlify automatically injects `URL` for the dynamic sitemap function.)*
4. **Required for Admin Login:** Open **Firebase Console** → **Authentication** → **Settings** → **Authorized domains**, and add your Netlify domain (for example, `your-site.netlify.app`) plus any custom domain so Google Sign-In works at `/admin`.
5. Deploy the site, visit `/admin`, sign in with `mpremchand212@gmail.com`, and click **Import Sample Data** once if Firestore has not been seeded yet.

## First-Time Setup Checklist
1. Open `/admin` and sign in with the primary Admin Google account.
2. Click **Import Sample Data** in the dashboard overview to populate the 5 categories, 10 tags, site settings, and 10 sample posts inside Firestore.
3. Under **Team & Roles**, authorize additional Editors or Admins using their Firebase Auth UID and email.
4. Review `firestore.rules` before sharing the site publicly.
