# Lunivo Web

[Lunivo Web](https://web.lunivo.q7apps.online/) offers live conversations alongside a standalone demo. In the demo, explore six interactive stories in English, German, Russian, Spanish and Ukrainian. Open **Nyla**, choose a direction, stop the reply, retry it and switch to **Dante**. Your conversations and drafts are separate.

![Lunivo desktop catalogue](docs/discover.png)

## Run locally

Use Node.js 26 and npm. The default demo needs no credentials.

```sh
npm ci
npm run dev
```

Open [localhost:3100](http://localhost:3100). Enter sends a message. Shift+Enter inserts a newline. Return to Discover to open another chat. Use Restart story to reset just the current conversation or Clear history to erase all saved chats and drafts. Use the arrows in Today’s spotlight to step through the featured characters.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Playwright starts the production build on loopback port 3101 in desktop and phone-sized Chromium. Tests check cancellation, switching during a stream, recovery after a failed request, scroll restoration, localized controls and clearing browser storage. For a production preview after building, run `PORT=3100 npm start`. The Dockerfile builds the same app with `docker build -t lunivo-web .` and `docker run --rm -p 127.0.0.1:3100:3100 lunivo-web`.

## Data flow

```mermaid
flowchart LR
  Discover -->|Explicit sign-in or guest action| Live[Nuxt /api/live]
  Live <-->|Server-side session and updates| Ktor[Lunivo service]
  Discover --> Thread[Per-character conversation]
  Thread <-->|History, drafts, position| Local[Browser storage]
  Thread -->|Current message, character, turn, locale| Endpoint[Nuxt POST /api/chat]
  Endpoint --> Provider[Scripted provider]
  Provider -->|Cancellable text stream| Thread
```

## Live text chat

The local default is the scripted experience. Set `NUXT_LUNIVO_ORIGIN` to the exact HTTPS origin without a trailing slash and `NUXT_LUNIVO_MODE` to one of the following values to activate live access.

- `accounts` enables email and password login, signup and password reset with an email code, discovery, search, one-to-one history and streaming replies using the app allowance.
- `subscribers` requires the existing subscription flag from the app.
- `guests` also lets a visitor chat without an account. It requires Vercel ingress and a matching private `WEB_GUEST_KEY` on Ktor and the web server. The backend reserves each generation attempt against UTC daily limits of 10 per guest, 30 per network and 100 across web guests. Refresh and stream reconnection are free. The network key uses a daily HMAC of the Vercel address (IPv4 or an IPv6 /64). Shared connections can share a limit. Clearing cookies loses the guest session.

Session tokens are held in Secure, HttpOnly, SameSite=Strict host-only cookies. Guest access lasts 30 days or until logout. The server requires a matching origin, JSON and a custom header for mutations. Conversations are stored by Lunivo, and live drafts stay in memory. The web client displays incremental text snapshots. Pausing the display does not cancel server generation. Pictures sent in the app appear in the history. Group conversations, new pictures, billing and external identity providers remain in the mobile app.

In guest mode the public landing page shows the anonymous Ktor showcase. Its search filters that preview only. Signing in or explicitly continuing as a guest unlocks the full directory, recent conversations, character and creator profiles, and reporting for public characters, creators and received messages. The category artwork is from Lunivo for Android.

Directory pages are reused for five minutes. The current tab keeps up to twelve recent conversations in memory so an in-flight reply survives a visit to a profile. Returning to the latest messages after two minutes refreshes the history. An interrupted stream checks for the saved reply without resending the user message. Both caches are held in memory and discarded on sign-out. Opening a chat or a profile does not submit a message.

## Demo limits and privacy

- This is scripted fiction. The provider chooses prepared responses using the selected branch, keywords and turn number. Longer conversations repeat. No external model, production account, upload service or paid API is used.
- The same-origin server processes the current message in memory. It does not store transcripts. History, draft text, locale and reading position are kept in this browser on this origin. They are accessible to anyone using this browser profile. Avoid sensitive information. A refresh interrupts any active stream.
- Ranking combines normalized log message and chat counts with recent activity. Trending weighs current activity at 65%, Most popular at 15%. All scores are illustrative fixtures. There is no daily jitter or newcomer insertion in this small catalogue.
- `server/provider.ts` defines the streaming interface. Keep cancellation and per-thread ownership intact when adding another provider. Review data handling and consent before connecting an external service. No trackers or advertising scripts are included. Review the hosting provider's request logs before release.

## Assets

Dante, Jin, Max, Nyla, Selene and Zoe use Lunivo's existing store portrait set. The launcher icon, colorful wordmark and Poster styling follow the Android app. The six backgrounds come from Lunivo’s chat cover collection. These images are project assets and are not licensed for third-party redistribution. The local stories are fictional. Sofia Sans and Sofia Sans Extra Condensed are served locally via Fontsource (OFL 1.1). Lucide supplies icons.

## Mobile view

<img src="docs/mobile.png" width="320" alt="Lunivo scripted conversation on a narrow screen">
