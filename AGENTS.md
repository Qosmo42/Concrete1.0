# Money Manager project context

Read [README.md](README.md) for setup, feature and screen IDs, verification, known gaps, and screenshots. This file records the project context for an LLM starting a fresh session from a clone.

## Product and scope

Money Manager is a manual-entry personal finance prototype. The web and native apps cover accounts and linked debit cards, transactions, credit statements and EMIs, DPS and fixed deposits, borrowing and lending, stocks and SIPs, and recorded and forecast reports. All features are free in the demo. An inert sample advertisement is available only through the explicit preview. Keep the project usable offline with fictional data.

The demo uses BDT and a fixed clock of 12 May 2025. Home opens at ৳84,500 cash, ৳12,400 due in 30 days, and ৳246,800 net worth, with a separate ৳2,000 receivable. Ledger edits reset on refresh or restart. System, Light and Dark appearance and the Hide amounts preference persist locally. The original plan deferred PostgreSQL integration, a backend, bank connections, real payments, statement imports, live prices, and live ads.

## Code map

- `shared/demo.js` holds the demo state and account groups.
- `shared/money.js`, `shared/ledger.js` and `shared/actions.js` implement decimal handling, balances, schedules, reports, mutations, and validation.
- `shared/forms.js` defines dynamic fields. `shared/editor-presentation.js` shares form grouping, choice icons, and display units.
- `web/` is React with Vite. The router and preferences live in `web/main.jsx`. `web/styles.css` and `web/editor.css` cover the theme, responsive layout, and forms.
- `native/` is Expo SDK 54 with React Native. Install its dependencies separately. Metro watches the shared code outside the native app root.
- `tests/ledger.test.js` exercises the shared business rules. `tests/browser.mjs` exercises the live web app and produces representative screenshots.

## Financial rules

Use integer minor units for money and the existing scaled decimal helpers for rates and units. Apply linked balance changes together. Exclude transfers, principal and adjustments from income and spending. A debit card affects its linked bank balance. A card purchase counts once, at purchase. An EMI schedule changes when money is due. Track interest and fees explicitly so later payments cannot count them again.

Keep planned entries outside posted balances and remove or reduce outstanding scheduled amounts when payments are matched. Preserve entry history on reversal, keep lending and borrowing separate, and surface unknown investment values or unsupported loan terms. Use the shared mutation functions to keep these rules consistent across both platforms.

## Design direction

The owner asked for a warmer, more expressive interface inspired by a reference collage. Preserve Money Manager's lavender palette and its own layout. The shared original valley artwork is in `shared/assets/lavender-valley.png`. Home emphasizes cash with a violet illustration card, then uses peach for upcoming payments and mint for net worth. The latest editor refresh uses icon choice cards for transaction and account types, grouped fields, a prominent amount input and a sticky save action. Carry both themes and responsive behavior through any design changes. Hide actual amounts in chart and accessibility output whenever the privacy preference is active.

## Verification baseline

Use Node 22 and npm. Run `npm ci`, `npm test` and `npm run build` from the root. For browser checks, run `npm run dev` in a separate terminal and then `npx playwright install chromium` and `node tests/browser.mjs`. For native, run `npm ci` from `native/` and `npx expo export --platform android --platform ios --output-dir dist` to verify both bundles.

At handoff the 14 ledger tests, Chromium workflows, web build, and both Expo exports passed. Native interaction, screen reader behavior, and performance still need verification on devices. See the README for other review limits.

