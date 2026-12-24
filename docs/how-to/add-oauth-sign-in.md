# Add Google / GitHub sign-in

Email and password work out of the box. Social sign-in needs an OAuth app that you create in the
provider's console. These are free, but they belong to your accounts, so none are included here.

## Web

1. Create an OAuth client with the provider:
   - Google: https://console.cloud.google.com → **APIs & Services → Credentials → Create
     credentials → OAuth client ID → Web application**
   - GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**
2. Set its redirect / callback URL:
   - Hosted: `https://<ref>.supabase.co/auth/v1/callback`
   - Local: `http://127.0.0.1:54321/auth/v1/callback`
3. **Hosted project**: Supabase → **Authentication → Sign In / Providers** → enable the provider,
   paste the client ID and secret.
4. **Local stack**: add the provider to `supabase/config.jsonc` under `auth.external`, reading the
   values from environment variables:

   ```jsonc
   "google": {
     "enabled": true,
     "client_id": "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)",
     "secret": "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)",
     "skip_nonce_check": true
   }
   ```

   Put the values in `supabase/.env` (git-ignored, never commit it) and restart with
   `npm run db:stop && npm run db:start`.

5. Add a button on the sign-in page:

   ```tsx
   <Button
     variant="outline"
     onPress={() =>
       supabase.auth.signInWithOAuth({
         provider: 'google',
         options: { redirectTo: window.location.origin },
       })
     }
   >
     Continue with Google
   </Button>
   ```

The client uses the PKCE flow, so the code in the redirect is useless to anyone who intercepts it.

Admins who sign in with OAuth still need two-factor for admin features. The admin allowlist
matches on the email the provider returns.

## Desktop

OAuth inside the Tauri window doesn't work well: Google blocks sign-in from embedded WebViews,
and the provider can't redirect back into the app. The standard approach:

1. Add the [deep-link plugin](https://v2.tauri.app/plugin/deep-linking/) and register a scheme
   such as `yourapp://auth/callback`; add that URL to Supabase's Redirect URLs.
2. Add the [opener plugin](https://v2.tauri.app/plugin/opener/) with permission to open `https:`
   URLs only.
3. Call `signInWithOAuth({ provider, options: { redirectTo: 'yourapp://auth/callback',
skipBrowserRedirect: true } })` and open the returned `data.url` in the **system browser**.
4. When the deep link arrives, read its `code` parameter and call
   `supabase.auth.exchangeCodeForSession(code)`.

See [Add a native feature](add-a-native-feature.md) for adding plugins safely.
