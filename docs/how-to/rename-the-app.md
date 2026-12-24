# Rename the app

Do this right after creating your repository from the template.

| What                    | Where                                                       | Example                         |
| ----------------------- | ----------------------------------------------------------- | ------------------------------- |
| Package name            | `package.json` → `name`                                     | `my-app`                        |
| Page title              | `index.html` → `<title>`                                    | `My App`                        |
| Header brand            | `src/components/Layout.tsx` (the `App` link text)           | `My App`                        |
| Welcome page            | `src/features/welcome/WelcomeContent.tsx`                   | replace with your own home page |
| Desktop name and window | `src-tauri/tauri.conf.json` → `productName`, window `title` | `My App`                        |
| Desktop identifier      | `src-tauri/tauri.conf.json` → `identifier`                  | `com.yourname.myapp`            |
| Rust package            | `src-tauri/Cargo.toml` → `name`, `description`, `authors`   | `my-app`                        |
| Local Supabase project  | `supabase/config.jsonc` → `project_id`                      | `my-app`                        |
| License holder          | `LICENSE`                                                   | your name                       |

The **identifier** must be unique to you, in reverse-domain form, and should never change after
you ship: operating systems use it to store the app's data and to recognize updates.

Changing `project_id` gives the local database a new name, so stop the old one first
(`npm run db:stop`), then `npm run db:start` and `npm run env:local`.

## Icons

Start from a square PNG, at least 1024×1024:

```bash
npx tauri icon path/to/icon.png
```

This writes every size to `src-tauri/icons/`. Replace `public/favicon.png` for the web.

## Replace the welcome and docs pages

The welcome page and the in-app **Docs** page are for people exploring the template. When you
build your app:

- Replace `src/features/welcome/WelcomeContent.tsx` with your own home page. Keep
  `SetupScreen.tsx` if you like: it is what shows when the backend settings are missing.
- Remove the docs page: delete `src/features/docs/`, the `docs/*` routes in `src/App.tsx` and
  `src/features/welcome/SetupApp.tsx`, and the **Docs** links in `src/components/Layout.tsx` and
  `SetupApp.tsx`, and the wider `/docs` layout (the `useMatch('/docs/*')` line) in both. Then
  remove `react-markdown`, `remark-gfm` and `@tailwindcss/typography`, plus the `@plugin` line
  and the `.docs-prose` styles in `src/index.css`, if nothing else uses them.

The Markdown files in `docs/` stay useful on GitHub; keep the ones that still apply and add your
own.
