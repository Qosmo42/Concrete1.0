# Contributing

Thanks for considering a contribution. This project stays small and readable
on purpose -- please keep that in mind in reviews and PRs.

## Setup

```bash
npm install
cp config/config.example.yaml config/config.yaml
cp .env.example .env   # then export the keys, or source it in your shell
```

## Before opening a PR

```bash
npm run typecheck
npm run lint
npm run format:check   # or `npm run format` to auto-fix
npm test
npm run build
```

All five must pass; CI runs the same checks on Node 18, 20 and 22.

## Adding a new provider

1. Create `src/providers/<name>.ts` implementing the `Provider` interface
   from `src/providers/base.ts` (`chat()` and `chatStream()`).
2. Register it in the `switch` in `src/providers/index.ts`.
3. Add the provider `kind` to the zod enum in `src/types/config.ts`.
4. Add an example entry to `config/config.example.yaml`.
5. Add tests. If the provider needs HTTP, favor testing the request/response
   *translation* functions directly over mocking `fetch` end-to-end.

## Adding a new wire format (a new "frontend" API shape)

Wire formats live in `src/server/*-wire.ts`: a `parseXRequest` function into
the neutral `ChatRequest` shape, a `toXResponse` function back out, and an
SSE writer for streaming. Wire them up to a route in `src/server/app.ts`.

## Code style

- TypeScript strict mode is on; please don't add `any` without a comment
  explaining why it's unavoidable.
- Prefer small, named functions with doc comments over long inline logic.
- Keep provider adapters free of routing/retry logic -- that belongs in
  `src/core/router.ts`, not in a provider.

## Commit messages

Plain, descriptive, imperative mood ("Add Groq example to config", not
"Added" or "Adding"). No strict format enforced, but keep the first line
under ~72 characters.
