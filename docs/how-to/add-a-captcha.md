# Add a CAPTCHA to sign-up

Add this when bots start creating accounts. Supabase rate-limits sign-ups already; a CAPTCHA stops
automated sign-ups entirely. [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/)
is free and usually invisible to people.

## 1. Create a Turnstile widget

Cloudflare dashboard → **Turnstile → Add widget**. Add your web domain (and `localhost` for
testing). You get a **site key** (public) and a **secret key** (private).

## 2. Turn it on in Supabase

Supabase → **Authentication → Attack Protection → Enable CAPTCHA protection** → provider
**Turnstile** → paste the **secret key**. From now on, sign-up and sign-in requests without a valid
token are refused.

## 3. Add the widget to the app

```bash
npm install @marsidev/react-turnstile
```

Add `VITE_TURNSTILE_SITE_KEY=<site key>` to `.env.production.local` (it's public; it can go in
the hosting provider's environment variables too). Then in `SignInPage.tsx`:

```tsx
import { Turnstile } from '@marsidev/react-turnstile'

const [captchaToken, setCaptchaToken] = useState<string>()

// inside the form:
<Turnstile siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY} onSuccess={setCaptchaToken} />

// pass the token with the request:
supabase.auth.signUp({ email, password, options: { captchaToken } })
supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
```

## 4. Allow it in the Content Security Policy

Turnstile loads a script and an iframe from Cloudflare. Add `https://challenges.cloudflare.com`
to `script-src` and add `frame-src https://challenges.cloudflare.com` in:

- `public/_headers` (web)
- `src-tauri/tauri.conf.json` `csp` and `devCsp` (desktop)

## Local development

Cloudflare publishes [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
that always pass. For the local stack, enable CAPTCHA in `supabase/config.jsonc` under
`auth.captcha` with the test secret, read from `env(...)` like other secrets.
