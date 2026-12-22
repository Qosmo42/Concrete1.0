# Contributing

Pull requests are welcome: new themes, new card layouts, translations, bug fixes.

1. Fork the repo and create a branch.
2. `npm install`, then `npm run preview` to render sample cards without Discord.
3. If you change the card, regenerate `assets/` with `npm run preview` and `node scripts/banner.js` and include the new images in the PR.
4. Open the PR and describe what changed and why.

Adding a theme is one object in `THEMES` in `src/card.js`.

Keep secrets out of commits. `.env` is already ignored.
