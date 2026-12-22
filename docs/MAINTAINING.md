# Maintaining the site

Day-to-day notes: where things live and how to change them.

## Where things live

| I want to change… | Open |
|---|---|
| A product, price or photo | `lib/catalogue.ts` |
| A question or its options | `lib/questions.ts` |
| How products are chosen, safety rules, habit advice | `lib/engine.ts` |
| Brand colours, and how each age or style looks | `lib/theme.ts` |
| Layout and spacing | `app/globals.css` |

## How it works

The browser keeps the answers in its own storage and posts them to `/api/recommend`.
That checks them, runs `lib/engine.ts`, and returns the routine. Nothing is stored on the server.

The engine (1) removes anything unsafe for the person, (2) scores what's left on skin type and
concerns, (3) compares every possible set and keeps the best one within budget.
Presentation style is never used to choose products.

## Adding a real product photo

1. Use a photo you have the right to publish.
2. Save it as `public/products/<product-id>.jpg`, portrait, about 900 × 1200.
3. In `lib/catalogue.ts`, add `image: "/products/<product-id>.jpg"` to that product.

## Prices and store links

`npm run prices` searches Amazon, Flipkart and Myntra for every product (about four minutes), keeps only
the same product in the same pack size, skips bundles and suspiciously cheap listings, and saves the result
to `lib/prices.json`. The site then links to the cheapest one. Read `.cache/price-report.txt` to double-check
the matches, then push the change so the live site updates. Once a week is plenty.

- **Nykaa and Tira** refuse automated visitors, and we respect that. Their prices are typed by hand in
  `scripts/manual-prices.json`, shown as "when last seen", and never claimed as the lowest.
- **What counts as the same product** is set in `scripts/price-targets.mjs`.
- The stores' terms restrict automated collection. Before growing this, apply for the Amazon Associates and
  Flipkart Affiliate programmes, which provide approved price feeds and can pay you commission.

## Kids (5 to 11)

Children get habits first, then three gentle basics a grown-up picks up: a mild wash, a moisturiser and a
mineral-only sunscreen. The preferred order is `KID_PICKS` in `lib/engine.ts`; the first with a price leads and
the others become cheaper or pricier swaps. Kids' products have `kids: "only"` in the catalogue, so they never
appear in anyone else's routine. To refresh just their prices: `npm run prices -- --only=id,id`.

## Product drawings

`lib/packs.ts` holds each pack's shape, colours and label text. They're our own drawings, not brand photos.
