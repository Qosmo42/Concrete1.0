# Contributing

Thanks for helping! Small, focused pull requests are easiest to review.

1. `bun install`
2. `bun run dev` and make your change.
3. Add or update tests next to the code you changed.
4. `bun run check` must pass (typecheck, lint, format check, tests).
5. Open a pull request that explains the problem and the change.

Code style:

- Strict TypeScript, no `any`. Validate untrusted data with zod.
- Prefer small, named functions and clear names over comments; comment the _why_.
- Format with Prettier (`bun run format`).

Please open an issue first for large changes so we can agree on the approach.
