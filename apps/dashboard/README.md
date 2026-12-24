# @openmodmail/dashboard

React 18 + TypeScript + Vite web dashboard. Design system lives in `packages/ui` (`@openmodmail/ui`).

```
pnpm --filter @openmodmail/dashboard dev        # http://localhost:5173, proxies /api and /socket.io to :3000
pnpm --filter @openmodmail/dashboard typecheck | build | test
```

## Structure (`src/`)

| Path                | Purpose                                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/`              | `client.ts` fetch wrapper (CSRF header, `ApiError`, 401 handling), `types.ts` response types, one module per area (`auth`, `tickets`, `admin`), `queryKeys.ts` |
| `auth/`             | `AuthProvider`/`useAuth()` (`can()`, `hasAccess`), `RequireAuth`, `RequirePermission`, `safeNext` redirect helpers, `usePreferences()`                         |
| `theme/`            | `ThemeProvider`/`useTheme()` (dark/light/system, localStorage + `PATCH /auth/preferences`)                                                                     |
| `realtime/`         | `SocketProvider` (`useRealtimeEvents`, `useWatchTicket`, presence) and `RealtimeSync` (events -> query invalidation)                                           |
| `layouts/`          | `AuthLayout`, `DashboardLayout` (sidebar, topbar, `<RightPanel>` slot), **`nav.ts` = sidebar + breadcrumb table**                                              |
| `features/tickets/` | Conversation, composer, details panel, filters, hooks shared by Inbox and `/tickets/:id`                                                                       |
| `pages/<area>/`     | Lazy-loaded route components (default export)                                                                                                                  |
| `routes.tsx`        | The route table                                                                                                                                                |
| `components/`       | App-level shared bits (`PageHeader`/`Page`, `QueryState`, `Brand`/`Credit`, error boundary)                                                                    |

## Adding a page

1. Create `src/pages/<area>/FooPage.tsx` with a default export. Wrap in `<Page>` + `<PageHeader>`.
2. In `routes.tsx` add `const FooPage = lazy(() => import(...))` and a route inside the protected block.
   Use `gated("permission.name", <FooPage />)` to require a permission (any-of with an array).
3. If it belongs in the sidebar, add an entry to `layouts/nav.ts` (items are hidden automatically without the permission).
4. Fetch with TanStack Query: add a typed function in `api/*.ts`, a key in `api/queryKeys.ts`, then `useQuery`. Mutations: `useMutation` and `invalidateQueries`. Use `useToast()` for errors, `ErrorBlock`/`LoadingBlock` for states.

Rules: styles via CSS Modules and tokens from `packages/ui/src/styles/tokens.css` only (no hard-coded colours); no `any`.

## Status

Implemented: Login, Register, Forgot/Reset password, Auth error, Overview, Inbox, Tickets, ticket conversation/details.
**Placeholders ("Coming soon")** to replace: Customers, Customer detail, Staff, Teams, Roles, Analytics, Activity logs, all `/settings/*`, all `/account/*`.
API modules for those areas already exist in `api/admin.ts` / `api/auth.ts` (webhook and Discord-integration mutations and guild config are not wrapped yet).

Notes: the tickets API has no sort parameter (always newest activity first), so the table has no sortable columns. The `.test.ts` files also run from the repo root (`pnpm test`).
