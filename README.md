![My Glowup Guru: a personal skincare routine, built around your skin, your habits and your budget](docs/images/banner.png)

# My Glowup Guru

A full-stack web app that turns a short questionnaire into a morning and evening skincare routine. Every routine is screened for safety, fits the user's budget, and links to the lowest price found across Indian stores.

**[Open the live site](https://my-glowup-guru.vercel.app)**

Next.js 16 · React 19 · TypeScript · Zod · Motion · Vitest · Vercel

## Why I built it

Most skincare advice starts with a product. It rarely asks about your age, your sleep, what you already own or what you can spend. My Glowup Guru asks those questions first, then recommends as little as possible, and explains each choice in plain words.

## What it does

- **Asks, then adapts.** 13 short screens cover skin, sleep, food, sun and grooming. Questions appear or disappear based on earlier answers, and progress is saved in the browser.
- **Builds a routine within budget.** Users choose ₹1,000, ₹2,000, ₹4,000 or no limit, and can change it on the results page to see the routine rebuild.
- **Screens for safety.** Age, pregnancy, prescriptions, sensitive skin and fragrance are hard limits. A better score or a lower price can't override them.
- **Finds the lowest price.** A script compares the same product in the same pack size across Amazon, Flipkart and Myntra, and rejects bundles and suspicious listings.
- **Suits every age.** Children aged 5 to 11 get habits and three gentle basics for a grown-up to buy. Older groups get their own typography, colour and amount of movement.
- **Works for more people.** It supports keyboard use, reduced motion, larger text and small phone screens.

## Screenshots

| Questionnaire | Habit results |
|---|---|
| ![A question about skin type, with a flower that grows as answers are added](docs/images/quiz.png) | ![A flower chart showing which daily habits are going well](docs/images/habits.png) |
| **Routine within budget** | **Price comparison** |
| ![Recommended products totalling ₹1,821 against a ₹2,000 budget](docs/images/results.png) | ![Prices for one sunscreen compared across stores](docs/images/prices.png) |

## How it works

```mermaid
flowchart LR
    A[Questionnaire] -->|answers| B[API: validate with Zod]
    B --> C[Remove unsafe products]
    C --> D[Score by skin type and concern]
    D --> E[Find the best set within budget]
    E --> F[Routine, reasons and store links]
    P[Price script] -->|prices.json| C
```

The recommendation engine is rule-based, so the same answers always give the same routine and every result can be explained.

### Engineering decisions

| Decision | Reason |
|---|---|
| Compare every valid product set instead of picking the best item per step | Choosing one step at a time can overspend early and leave no money for sunscreen |
| Apply safety rules before scoring | An unsafe product never enters the ranking, so no score can bring it back |
| Keep answers in the browser | The server doesn't store personal answers, and there is no account to create |
| Save prices as a dated snapshot | Pages stay fast, and visitors can see when prices were checked |
| Draw product packs as SVG from data | A new product needs a few lines of data, with no brand photos to license |

## Testing

`npm test` runs 12 automated tests. One checks 3,840 combinations of age, skin type, concern, safety and budget to confirm that each routine is safe, complete and within budget. Others check that children only receive mild products and that visual style never changes a recommendation.

## Run it locally

Requires Node.js 20.9 or later. No environment variables are needed.

```bash
git clone https://github.com/jasminejayasmita786-commits/my-glowup-guru.git
cd my-glowup-guru
npm install
npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm test` | Runs the automated tests |
| `npm run build` | Creates the production build |
| `npm run prices` | Refreshes store prices |

## Project structure

```text
app/          Pages, API routes and global styles
components/   Questionnaire, results, product shelf and illustrations
lib/          Recommendation engine, questions, catalogue and themes
scripts/      Price comparison
tests/        Recommendation and safety tests
docs/         Maintenance and deployment notes
```

See [docs/MAINTAINING.md](docs/MAINTAINING.md) to change products or questions, and [docs/DEPLOY.md](docs/DEPLOY.md) to deploy.

## Future scope

**Next**
- Have a dermatologist review the safety rules and the children's recommendations
- Replace the price script with official affiliate product feeds, including Nykaa and Tira where available
- Refresh prices on a schedule and show price history
- Add Hindi and other Indian languages

**Later**
- Optional accounts to save routines and track progress, with parental consent for minors
- Reminders for morning and evening steps, and for reapplying sunscreen
- Ingredient checker for products people already own
- Local weather and UV index to adjust daily advice

**Exploring**
- Opt-in skin photo analysis, tested for fairness across Indian skin tones before release
- Feedback from users to measure which routines people actually keep

## Limitations

This is general skincare guidance, not medical advice. Prices are snapshots and can change at any time. Nykaa and Tira don't allow automated checks, so their prices are entered by hand and never described as the lowest. Product names belong to their owners, the pack drawings are illustrations, and the project isn't affiliated with any brand or store.

## Author

**Jasmine Jayasmita**
[GitHub](https://github.com/jasminejayasmita786-commits) · [Instagram](https://www.instagram.com/jassharchive/) · [YouTube](https://www.youtube.com/@glowwidjass)

Product concept, questionnaire and original product selection by Jasmine. Developed with AI-assisted coding tools.
