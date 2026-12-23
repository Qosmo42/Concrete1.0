# Feature template

Copy this directory when adding a new business feature:

```bash
cp -R apps/web/src/features/_template apps/web/src/features/<feature-name>
```

Delete the folders you do not need. Keep the feature's public exports in `index.ts`.
See `apps/web/src/features/README.md` for the folder conventions.

## Server state

TanStack Query code lives in `api/`:

- `keys.ts`: query key factory
- `queries.ts`: `queryOptions` plus query hooks for reads
- `mutations.ts`: mutation hooks, cache invalidation, and optimistic updates
- `index.ts`: internal API barrel

The fetchers in `queries.ts` and `mutations.ts` are placeholders; replace them with
the feature's oRPC calls. The global `QueryClient` stays outside the feature in
`apps/web/src/utils/orpc.ts`.
