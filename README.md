# Hedge the vault: a gold hedging game

An illustrative game showing how a **short MCX gold futures hedge**, settled in cash at the close (mark-to-market), offsets changes in the value of **gold inventory**. Built to embed inside an article, so readers play it on the page without going anywhere else.

## The game

Your company holds gold (10 kg at ₹13,000 a gram by default, worth ₹13,00,00,000). The game plays **one trading day**, Budget day: gold could move up to **±4%**, and the **maximum loss allowed by the board** is **1.5%** of what the gold is worth (₹19,50,000 by default).

You hedge by **selling MCX gold futures**: **GOLD** (1 kg a lot) and **GOLD Mini** (100 g a lot), up to the gold you hold. While you choose, the page shows what a full 4% fall would cost you against the board's maximum.

Then the day trades. Its overall move is drawn at random inside ±4% (in 0.5% steps), and the price wanders around a straight line to it, shown on a live chart with what the futures would settle at if the day ended now. **At the close, MCX settles the futures once, in cash (mark-to-market)**: a short position pays MCX if gold closed higher and receives from MCX if it closed lower.

- **Net loss beyond the board's maximum:** 0 points out of 100.
- **Within it:** 50 points, plus up to 50 more for the share left unhedged (50 + (100 − hedge%) ÷ 2, rounded).

The best safe score comes from selling just enough lots; with the defaults that's 6 GOLD + 3 GOLD Mini (6.3 kg). After the day the game shows the smallest safe hedge, and **Play again** starts a fresh day.

Prices are shown per gram. (The maths works in whole rupees per 10 g, MCX's price step, so every amount is exact.) Points are a game score, not money. The price moves are random, not forecasts. Initial margin isn't modelled, and the futures are assumed to settle at the same price as the gold.

## The maths

With the vault's grams (g), the hedged grams (h, from the lots), the opening price p_open and the closing price p_close, both per gram:

| Result | How it's worked out |
|---|---|
| Your gold | g × (p_close − p_open) (an unrealised revaluation) |
| MTM settled with MCX | −h × (p_close − p_open) (negative: you pay MCX; positive: MCX pays you) |
| Net result | your gold + MTM |
| Maximum loss allowed by board | 1.5% × g × p_open |
| Smallest safe hedge | the fewest 100 g lots for which a 4% fall loses no more than the board's maximum |

Example: 10 kg at ₹13,000 a gram is worth ₹13,00,00,000, so the board's maximum is ₹19,50,000. Sell 6 GOLD + 3 GOLD Mini (6.3 kg), and say gold closes 4% up at ₹13,520: your gold gains ₹52,00,000, you pay MCX ₹32,76,000 in MTM at the close, and the net result is +₹19,24,000. A 4% fall would lose ₹19,24,000, within the board's maximum. With 6.2 kg it would lose ₹19,76,000, over it, so 6.3 kg is the smallest safe hedge.

## Setting the starting values

Add them to the address. Anything missing or out of range falls back to the defaults (10 kg at ₹13,000 per gram).

```
https://syed-abdullah-g.github.io/gold-hedge-simulator/?kg=10&price=13000&title=Try%20it
```

| Parameter | Meaning | Range |
|---|---|---|
| `kg` | gold inventory in kg | above 0 |
| `price` | starting price, ₹ per gram | above 0 |
| `title` | heading shown at the top | up to 140 characters |
| `theme` | `light` or `dark` (default: follows the reader's device) | |
| `seed` | a whole number: the game's price moves repeat exactly (for testing or a shared challenge) | 0 to 999999999 |


## Embedding

```html
<iframe src="https://syed-abdullah-g.github.io/gold-hedge-simulator/?kg=10&price=13000"
        title="Hedge the vault" style="width:100%;height:700px;border:0" loading="lazy"
        sandbox="allow-scripts allow-same-origin"></iframe>
```

When it's inside a frame, the page sends its height to the parent page:

```js
{ type: "tiple-embed:height", height: 700 }
```

The parent can resize the frame to that height so it never needs its own scrollbar. The page is plain HTML, CSS and JavaScript. It has no dependencies, no trackers and no network requests, and its own content security policy only allows its own files.

## Developing

```sh
npm start      # serves it at http://localhost:8080
npm test       # checks the maths, the game rules, formatting and address parsing (Node 20+)
```

| File | What's in it |
|---|---|
| `src/calc.js` | the maths and Indian number formatting (no DOM, fully tested) |
| `src/game.js` | the game's rules: MCX lots, the day's prices, MTM at the close, the board's maximum and points (no DOM, fully tested) |
| `src/app.js` | starts the game and sends the height message to the article |
| `src/play.js` | draws the game and the chart |
| `src/style.css` | the gold theme, in light and dark |
| `test/*.test.mjs` | the tests |
