# Contributing

Thanks for helping Unique Tickets grow! 💛

1. Fork the repo and create a branch: `git checkout -b feat/my-idea`
2. Install: `npm install`, copy `.env.example` to `.env` and use a **test server**
3. Keep the code style (ESM, small focused functions, no extra dependencies unless really needed)
4. Run `npm run dev` and test your change in Discord
5. Open a pull request describing *what* and *why*

**Adding a language:** add one more object to `src/lib/i18n.js` (copy `en`), add it to `dict`, and allow it in `config.js`.

**Never commit your `.env` or bot token.**
