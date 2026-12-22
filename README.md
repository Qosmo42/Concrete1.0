# Cally

Find the date that works for everyone, without anyone signing up. Use it at <https://cally.rory.gg>.

You set up a loose plan with some possible dates and send one link to the group chat. Friends add a
name and mark each date free, maybe or busy. Cally ranks the dates and names who would miss out. You
pick the final one.

![The Cally home page with a working example: a calendar of answers and the best date so far](docs/screenshot.png)

- Whole days, or mornings, afternoons and evenings. Trips of several days work too.
- No accounts, email addresses, cookies or analytics.
- Each person gets a private link for changing their answers on another device.
- Runs on a single Cloudflare Worker with a D1 database.

Anyone who has an event's link can see its details, names and answers. Events stay until the host
deletes them.

## Run it locally

You need Node 22 or newer. You do not need a Cloudflare account.

```sh
npm ci
npm run dev
```

This creates a local database in `.wrangler/`, applies the migrations and starts Cally at
<http://localhost:5173>.

## Deploy your own

You need a Cloudflare account.

1. Sign in and create the database:

   ```sh
   npx wrangler login
   npx wrangler d1 create cally
   ```

2. Change three things in `wrangler.jsonc`, which is set up for <https://cally.rory.gg>:
   - `database_id`: the id printed in step 1.
   - `routes`: your own domain on Cloudflare, or delete the line to get a `workers.dev` address.
   - `namespace_id`: only if another Worker in your account already uses `1002` for a rate limit.

3. Build, create the tables and deploy:

   ```sh
   npm run build
   npx wrangler d1 migrations apply DB --remote
   npx wrangler deploy
   ```

To update later, pull the changes and repeat step 3.

## Check your changes

```sh
npm run check   # types, lint, formatting and tests
npm run build
npm run e2e     # the whole app in a browser; first run: npx playwright install chromium
```

`npm run format` fixes formatting.

## How changes reach cally.rory.gg

Every pull request runs the checks above, with the browser tests against the production build. Merging
to `main` runs them again, then waits for approval. Once approved, GitHub Actions applies any new
migrations, deploys, and checks that the live site serves the new build and can read its database.

- Migrations run before the new code, so each one must also work with the version already live.
- To go back to the previous version, run `npx wrangler rollback`. It does not undo migrations.

## How it fits together

| Path             | What is there                                                   |
| ---------------- | --------------------------------------------------------------- |
| `SPEC.md`        | What Cally does, and the API                                    |
| `DESIGN.md`      | How it looks and sounds, and why                                |
| `shared/`        | Data shapes, limits and date ranking, used by both sides        |
| `worker/`        | The API and link previews, on [Hono](https://hono.dev)          |
| `src/`           | The React app                                                   |
| `migrations/`    | The D1 schema                                                   |
| `scripts/brand/` | The link preview and app icons, drawn in HTML (`npm run brand`) |
| `test/`, `e2e/`  | API and ranking tests, and browser tests                        |

## Licence

[MIT](LICENSE)
