# Deploy the web app

The web build is static files (`dist/`), so any static host works. These steps use
**Cloudflare Pages**: its free plan has unlimited bandwidth and reads the security headers in
`public/_headers`. Netlify reads the same file; on Vercel, move the headers into `vercel.json`.

You need a [hosted Supabase project](create-a-hosted-project.md) first.

## Connect the repository

1. https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git**.
2. Choose your repository.
3. Build settings:
   - Framework preset: **None**
   - Build command: `npm run build`
   - Build output directory: `dist`
4. **Environment variables** (Production and Preview):
   - `NODE_VERSION` = `22`
   - `VITE_SUPABASE_URL` = `https://<ref>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your **publishable** key
5. **Save and Deploy**. Each push to `main` redeploys; pull requests get preview URLs.

Pages serves `index.html` for unknown paths, so refreshing on `/profile` works.

## After the first deploy

1. Supabase → **Authentication → URL Configuration**: set **Site URL** to the Pages URL (or your
   domain) and add it to **Redirect URLs**. Sign-up confirmation links use it.
2. In `public/_headers`, replace every `*.supabase.co` with `<ref>.supabase.co` (three places in
   the CSP line: images, `https://` and `wss://`), commit and push.
3. Check https://securityheaders.com.

## Custom domain

Pages → your project → **Custom domains**. Free, with automatic HTTPS. Then update the Supabase
URLs from step 1.

## Preview deployments

Previews use the same Supabase project as production unless you set different variables for
Preview. Sign-in on a preview URL only works if that URL is in Supabase's Redirect URLs; a
wildcard such as `https://*.<project>.pages.dev` is accepted there.
