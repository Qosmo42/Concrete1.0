# K-Ville Tenting Test Trainer 2026–27

Study app for the **2026–27 Duke Men's Basketball Tenting Test** (Wed **Jan 6, 2027, 9:00 PM**) and the Black Tent ordering trivia.
Scope: the 2026–27 team only: players, staff, preseason/exhibitions, and games through **Jan 5 at Syracuse**.

```bash
npm install
npm run dev            # http://localhost:5173
npm run update-games   # pull new results + box scores from ESPN, recompute stats, regenerate cards
npm run generate-cards # snapshot auto-generated cards → data/questions.json
npm run build          # static build in dist/ (deploy to Netlify/Vercel/GitHub Pages for tentmates)
```

## Data (`data/`)
| File | Contents |
|---|---|
| `players.json` | 15 players × 18 categories. Every leaf is `{ value, needsVerification, source }` |
| `staff.json` | Coaching staff with free-form fact fields |
| `games.json` | Team & game log: date, opponent, rank, arena, event, score, halftime, leaders, record, TV, attendance, notes, box score |
| `media.json` | Brotherhood Podcast / Blue Planet / quotes / social / articles. `facts: ["Question \|\| Answer"]` become cards |
| `questions.json` | `custom` hand-written cards + `generated` snapshot from the script |

You can edit these in the app: click **Edit** on any fact, paste box scores on a game page, use **Data & Fill Missing**, or paste JSON.
Edits are saved in your browser right away. Under `npm run dev`, **Data → Save & reset → Save to data/ files** writes them back to the JSON.

`needsVerification: true` marks a fact as unconfirmed, and so does an empty `value`. **Data → Fill Missing Info** lists every flagged field.

## Seed data provenance (as of Dec 15, 2026)
- Roster (numbers, positions, height/weight, class, hometown, previous school), schedule, results through Dec 8 and game leaders come from Wikipedia's *2026–27 Duke Blue Devils men's basketball team* page.
- Season stats (10 games, through Dec 8) come from ESPN team stats.
- Bio details from older baseline knowledge (family, HS honors, injuries, staff backgrounds) are all flagged ⚠ verify.
- Not seeded, because they can't be sourced reliably: Brotherhood Podcast, Blue Planet, social handles, NIL, personal preferences, halftime scores, attendance, full box scores. Divide these up with the Tent Planner.
- After each new game (Campbell → Syracuse), update `games.json` and the season stats in `players.json`.

## Updating after each game
Run `npm run update-games`, or click **↻ Update from ESPN** on the Game Log page. Either one:
- pulls every finished game through Jan 5 from ESPN's public API: score, halftime, attendance, AP ranks, record, TV, recap headline and the full box score
- recomputes every player's season stats, season highs, starts, games missed, and first start / points / double-double for freshmen and transfers
- never overwrites a fact you verified by hand
- regenerates the cards

Add `-- --force` to re-fetch every game, or `-- --all` to include games after the test.
Exhibitions and Countdown aren't on ESPN, so enter those on the game page.

## On iPhone

### Option A — Home Screen web app (everyone in the tent, no Mac needed)
1. Host the `dist/` folder after `npm run build`. Any static host works, for example Netlify Drop (drag the folder in) or GitHub Pages.
2. On the iPhone, open the link in **Safari**, tap **Share → Add to Home Screen**, then **Add**.
3. Open it from the K-Ville icon. It runs full screen and works offline after the first load. Progress is saved on that phone.

Want to try it before hosting? Run `npm run phone` and open the "Network" URL on a phone on the same Wi-Fi. Offline mode only works on an https host.

### Option B — Native iOS app (Capacitor, needs a Mac + Xcode)
```bash
npm run ios        # build web app → copy into ios/ → open Xcode
npm run ios:sync   # after data/code changes, rebuild + copy without reopening Xcode
```
In Xcode:
1. Select the **App** target, open **Signing & Capabilities**, choose your Apple ID team, and make the Bundle Identifier unique.
2. Plug in your iPhone and select it as the run destination, then press ▶.
3. The first time, open **Settings → General → VPN & Device Management** on the phone and trust your developer certificate. Also turn on **Settings → Privacy & Security → Developer Mode**.

With a free Apple ID the app expires after 7 days; run it from Xcode again to refresh it. A paid developer account ($99/yr) lasts a year and allows TestFlight.

Set `VITE_PUBLIC_URL=https://your-host/` before building so tent share links from the native app point at the hosted web app. Without it, the native app shares a code that tentmates paste into **More → Tent Planner → Open a study link**.

## Keyboard
`/` search · `Space` flip · `1–4` rate card (Again/Hard/Good/Easy) or pick an answer · `Enter` submit · `N` next
