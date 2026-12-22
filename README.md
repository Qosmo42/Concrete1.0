# Money Manager

Interactive frontend prototype for **Personal finance tracker · Product plan & frontend specification v0.6**. The React web app and Expo React Native app share the same JavaScript ledger, calculations, form fields and fictional records.

## Run the prototype

Web, from the repository root

```powershell
npm ci
npm run dev
```

Open [the local web preview](http://127.0.0.1:5173). Use `npm run build` to generate `dist/`. A static host needs to serve `index.html` for application routes.

Android or iOS

```powershell
cd native
npm ci
npm start
```

Open the project from Expo on a compatible phone or simulator. Use `npm run android` or `npm run ios` when the corresponding simulator is installed. The iOS simulator requires macOS. From `native/`, `npx expo export --platform android --platform ios --output-dir dist` builds both app bundles.

## Review the demo

The review clock is **12 May 2025**. Amounts are in **BDT**, with English labels. Refreshing the web app or restarting mobile restores the fictional records. Appearance and privacy preferences persist locally. Recording a payment changes the fictional ledger.

Home reconciles to **৳84,500 cash**, **৳12,400 due in 30 days** and **৳246,800 net worth**, up **৳3,200** from 30 April. The 15 May card bill and the 20 May DPS installment make up the upcoming total. The separate ৳2,000 receivable is due on 24 May.

1. Open **Add**, enter a grocery expense on City debit and create a category in the draft. Open the new record, edit it, and reverse it. Review the change to City Bank in Accounts.
2. Open the City Visa bill and record a partial payment. Open the home essentials purchase in Activity for EMI conversion. In Loans, open Samira and record a partial receipt. Add an institutional loan with fixed principal or a dated lender schedule to inspect its future interest.
3. Open the monthly DPS or fixed deposit to record a scheduled item and edit terms. Open the equity portfolio to add units or backdate a price. In Insights, switch among recorded results, the cash outlook and the net worth forecast, then inspect the calculation breakdown.
4. Switch appearance and privacy in Settings. The demo advertisement is reachable from Settings on both platforms. Web also accepts `/insights?ad=demo`.

## Feature and screen coverage

| IDs | Screen | Implemented workflows |
| --- | --- | --- |
| ACC-01, REP-01 | S01 Home and Upcoming | Reconciled cash, upcoming payments, receivables, net worth, recent activity and linked breakdowns |
| TXN-01, MAN-01 | S02 Activity | Search, month and filters, entry detail, edit, planned status and reversal |
| TXN-01, MAN-01 | S03 Add and Edit | Expense, income, transfer, contribution, payment and new personal loan. Inline category, balance preview and unsaved-draft handling |
| ACC-01, MAN-01 | S04 Accounts | Cash and bank accounts, debit and credit cards, product chooser, opening balances, dated adjustments and archive |
| CRD-01 | S05 Credit cards | Issuer terms, statement balance, usage and available credit, multiple EMI conversions and bill-matched partial payments |
| SAV-01 | S06 Savings | DPS schedules and overdue status. FD upfront, weekly, monthly and maturity payouts. Term edits and confirmed payment history |
| LON-01, LON-02 | S07 Loans | Separate borrowing and lending, settlement status and separate agreements for the same person |
| LON-01, LON-02 | S08 Loan detail | Partial repayments, interest splits, remaining costs, manual lender schedules, and fixed-rate declining balance estimates |
| INV-01 | S09 Investments | Stocks and SIP contributions, units and cost, dated prices, incomplete valuation and unrealized change |
| REP-01 | S10 Insights | Recorded and estimated periods, income and spending, cash outlook, net worth, chart and table, category and calculation details |
| MAN-01, ADS-01 | S11 Preferences | System, Light and Dark, amount masking, category management and an inert ad preview. All features are accessible for free |

The ledger stores money in safe integer minor units. Rates and units use fixed decimal scales, with integer arithmetic at multiplication and final-installment reconciliation for EMI. Transfers and principal movements are excluded from income and spending. Reports use planned entries and unpaid schedules, holding investment prices constant in forecasts. Missing prices stay visible as incomplete valuation.

The prototype runs locally with fictional data. Bank connections, live prices, statement imports, a database, ad services and production deployment are deferred under the v0.6 scope.

## Verification

| Check | Result |
| --- | --- |
| Shared finance rules | **14 passed** with `npm test`. Covered the section 5 accounting examples plus partial scheduled loan payments, multiple EMI plans in one bill and separately posted EMI charges. |
| Browser workflows | **Passed** in Chromium with `node tests/browser.mjs` while the web server was running. Covered Home figures, category creation with an intact draft, invalid transfer and retry, repeat submission, unsaved changes, Activity filters, partial card payment and reversal, Insights table, privacy, theme persistence, browser Back, the accessibility tree for hidden amounts, long Bengali names, a 12-digit balance and the ad preview. |
| Responsive layouts | **Passed** browser overflow checks across the requested widths from 320 to 1440 px and around the 360, 600, 960 and 1200 px breakpoints. The first obligation was visible at 390 × 844. |
| Web build | **Passed** with `npm run build`. |
| Android and iOS exports | **Passed** with Expo SDK 54 and React Native 0.81.5. This verifies bundling on both targets. |

The browser verifier uses Playwright. Set `MM_CHROME` to a local Chromium executable or run `npx playwright install chromium` before using its bundled browser. `MM_URL` can override the default local URL.

### Review limits

- The browser checks cover selected workflows. Device rotation and split-screen, native screen readers and gestures, keyboard-only traversal of every screen, actual browser zoom at 200%, and the 500-entry device performance trace remain unverified.
- Editors use focused single-column pages. Wide web records open beside their related list, and native uses an in-app stack with Android hardware Back. Editing drawers and native back gestures remain design gaps.
- The demo uses issuer statement terms entered by hand. EMI charges can be posted separately to card debt or recorded with the bill payment. Issuer statement generation remains outside the prototype.
- The same shared ledger runs on mobile. Native interaction and screenshots require a phone or simulator. The screenshots below are Chromium captures of the responsive web app.
- The Expo SDK dependency tree reported npm audit advisories during installation. The prototype was verified locally with fictional data.

## Visual design

Home places the cash balance on an illustrated violet card and distinguishes upcoming payments from net worth with peach and mint. The illustration and accent colors are shared across the web and native dashboards. The attached reference informed the color layering and visual hierarchy.

[Original dashboard illustration](shared/assets/lavender-valley.png), generated using the built-in ImageGen tool.

<details>
<summary>Illustration prompt</summary>

Use case: illustration-story. Asset: transparent decorative landscape vignette on the right side of a personal finance dashboard card. Create an original cut-paper lavender valley with three smooth overlapping hill ribbons in violet, iris and periwinkle, a soft round butter-yellow sun, exactly three tiny abstract dark-purple cypress forms, and a delicate winding lilac path in the lower right. Geometric forms with very subtle print grain, crisp silhouette, elevated contemporary editorial style. Compact horizontal composition roughly 3:2, fill the frame, lower edge flat so it can bleed into the card. Transparent everywhere outside the artwork, especially top and left. Main focal point in the right half. No text, numbers, UI, logos, coins, mascots, borders or photographic textures. The attached app collage is mood reference only; use its warmth and layering as broad inspiration and make the landscape visually distinct.

</details>

## Screenshots

| Viewport | Light | Dark |
| --- | --- | --- |
| Desktop · 1440 × 900 | [Home in light mode](docs/screenshots/home-light-1440.png) | [Home in dark mode](docs/screenshots/home-dark-1440.png) |
| Phone · 390 × 844 | [Home in light mode](docs/screenshots/home-light-390.png) | [Home in dark mode](docs/screenshots/home-dark-390.png) |

[Insights in dark mode](docs/screenshots/insights-dark-1440.png)

