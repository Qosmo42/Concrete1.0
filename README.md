# Next Template

A starting point for landing pages and web apps: Next.js App Router, React, TypeScript, Material UI, Tailwind CSS, i18next, TanStack Query and Zustand.

## Getting started

Requires Node.js 20.9 or later and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

| Command          | What it does                                |
| ---------------- | ------------------------------------------- |
| `pnpm dev`       | Starts the development server               |
| `pnpm build`     | Creates a production build                  |
| `pnpm start`     | Serves the production build                 |
| `pnpm check`     | Checks formatting, lint rules and types     |
| `pnpm format`    | Formats every file with Prettier            |
| `pnpm lint`      | Runs ESLint                                 |
| `pnpm typecheck` | Generates the route types, then type checks |

## Starting a new project

1. Change `name` in `package.json` and `src/config/site.ts`.
2. Set `NEXT_PUBLIC_SITE_URL` in every environment. Without it, canonical URLs and the sitemap point to `localhost`.
3. Set colors and typography in `src/theme/theme.ts`.
4. Set the languages in `src/i18n/config.ts` and edit the files in `src/i18n/locales`.
5. Replace `src/app/favicon.ico`.
6. Implement `sendContactMessage` in `src/features/contact/contact-service.ts`. Until then the contact form returns an error in production, so no message is lost silently.

### Landing page only

1. Delete the web app code:

   ```bash
   rm -rf .next "src/app/[lng]/(app)" src/app/api src/features/tasks src/stores \
     src/lib/query-client.ts src/providers/query-provider.tsx src/providers/ui-store-provider.tsx \
     src/components/layout/app-shell.tsx src/components/layout/app-nav.tsx \
     src/i18n/locales/*/dashboard.json
   pnpm remove zustand @tanstack/react-query @tanstack/react-query-devtools
   ```

2. Remove `dashboard` and `tasks` from `src/config/routes.ts`.
3. Run `pnpm typecheck` and remove the references it reports.

### Web app

Replace the demo in `src/features/tasks`, which keeps its data in memory, and add [authentication](#authentication).

## Folder structure

```text
src/
├── app/                  Routes only: pages, layouts, route handlers
│   ├── [lng]/            Root layout, one URL per language
│   │   ├── (marketing)/  Public pages with header and footer
│   │   ├── (app)/        Web app pages with sidebar and client state
│   │   └── [...rest]/    Translated 404 page
│   └── api/              Route handlers
├── components/
│   ├── layout/           Header, footer, app shell
│   └── ui/               Reusable components without business logic
├── config/               Site name, routes, environment variables
├── features/             One folder per feature: components, actions, data, schemas
├── i18n/                 Language settings and translation files
├── lib/                  Shared helpers
├── providers/            React context providers
├── stores/               Zustand store factories
├── theme/                MUI theme
└── proxy.ts              Redirects to the visitor's language
```

Pages in `app/` stay thin and compose features. A feature can import from the shared folders, but not from another feature.

## Routing

Every page lives under `src/app/[lng]`. To add one:

1. Create `page.tsx` in `(marketing)` or `(app)`. Route groups choose the layout and do not appear in the URL.
2. Add its path to `src/config/routes.ts`, and to `publicPaths` if it belongs in the sitemap.
3. Link to it with `localizePath(routes.example, lng)`.

## State and data

Use the first option that fits:

| Need                                            | Use                                                     |
| ----------------------------------------------- | ------------------------------------------------------- |
| Show data                                       | Server Component that reads the data directly           |
| Show data that can be shared and reused         | The same, with `"use cache"` and `cacheLife`            |
| Submit a form                                   | Server Action with `useActionState`, validated with Zod |
| Filters, tabs, pagination                       | URL search params                                       |
| State of one component                          | `useState`                                              |
| Server data that changes while the page is open | TanStack Query                                          |
| Client state shared by distant components       | Zustand                                                 |

Cache Components is enabled, so anything that depends on the request, such as cookies or uncached data, goes inside `<Suspense>`. See `src/app/[lng]/(app)/dashboard/page.tsx`.

## Styling

Use MUI for components and Tailwind for layout and spacing. `src/theme/theme.ts` defines the colors, and `src/app/globals.css` exposes them to Tailwind (`text-primary`, `bg-background-paper`, `border-divider`). Tailwind classes override MUI styles because of the CSS layer order.

MUI components with an `href` use `next/link` automatically.

## Translations

- Server Components and Server Actions: `const { t } = await getT("home")` from `@/i18n/server`.
- Client Components: `const { t } = useT("contact")` from `next-i18next/client`. Wrap them in `<TranslationsProvider namespaces={["contact"]}>`; `common` is always available.
- New namespace: add the JSON file for each language and register it in `src/i18n/types.ts`. Keys are type-checked against the English files.

## Authentication

Not included: the pages in `(app)` are public. When you add it, check the session next to the data, inside the functions in `features/*/*-data.ts` and in every Server Action, not only in a layout or in `proxy.ts`. See the Next.js guides on [authentication](https://nextjs.org/docs/app/guides/authentication) and [authentication with Cache Components](https://nextjs.org/docs/app/guides/authentication-with-cache-components).
