# Feature-first frontend structure

Business features live under `apps/web/src/features/<feature-name>/`. Route files in
`apps/web/src/routes/` stay thin and only handle URL matching, search validation,
`loader` / `beforeLoad`, and rendering the feature page.

## Adding a feature

Copy the template folder and rename it:

```bash
cp -R apps/web/src/features/_template apps/web/src/features/product-pool
```

Recommended internal layout (create only the folders a feature actually needs):

```text
features/<feature-name>/
├── api/          # TanStack Query: keys.ts, queries.ts, mutations.ts, oRPC calls
├── components/   # feature-specific UI components
├── hooks/        # feature-specific client-side UI hooks
├── lib/          # feature-specific pure logic
├── schemas/      # feature-level Zod schemas
└── index.ts      # public API of the feature
```

`api/` owns server state:

- `keys.ts` defines the feature query key factory.
- `queries.ts` defines `queryOptions` and read hooks (`useQuery` / `useSuspenseQuery`).
- `mutations.ts` defines write hooks, cache invalidation, and optimistic updates.
- The global `QueryClient` stays in `apps/web/src/utils/orpc.ts`; features never create one.

## Boundaries

- A feature must expose its public surface through `features/<feature-name>/index.ts`.
- Do not import another feature's internal files; move truly shared code to
  `src/components/`, `src/utils/`, or `src/observability/`.
- Shared UI primitives belong in `packages/ui`.
- Cross-cutting app infrastructure (`AppShell`, error boundaries, i18n, observability)
  stays outside `features/`.
- Keep route files as the only place that connects URL state to a feature page.
