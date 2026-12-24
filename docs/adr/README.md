# Architecture decision records

An ADR records one significant decision: the situation, what was decided, and what follows from
it. They are never rewritten; a changed decision gets a new ADR that supersedes the old one.

| #                                                | Decision                                         | Status   |
| ------------------------------------------------ | ------------------------------------------------ | -------- |
| [0001](0001-record-architecture-decisions.md)    | Record architecture decisions                    | Accepted |
| [0002](0002-tauri-for-web-and-desktop.md)        | One React codebase for web and desktop via Tauri | Accepted |
| [0003](0003-supabase-as-the-backend.md)          | Supabase as the whole backend                    | Accepted |
| [0004](0004-authorization-in-postgres.md)        | Authorization in Postgres (RLS), not app code    | Accepted |
| [0005](0005-supabase-js-and-tanstack-query.md)   | supabase-js + TanStack Query for data access     | Accepted |
| [0006](0006-heroui-and-tailwind.md)              | HeroUI v3 and Tailwind CSS 4 for UI              | Accepted |
| [0007](0007-admin-allowlist-and-required-2fa.md) | Admin allowlist and required two-factor          | Accepted |
| [0008](0008-free-tier-hosting.md)                | Free-tier hosting: Supabase + Cloudflare Pages   | Accepted |
| [0009](0009-diataxis-documentation.md)           | Diátaxis for documentation                       | Accepted |

## Writing a new one

Copy [template.md](template.md) to `NNNN-short-title.md` with the next number, fill it in, add
it to the table above, and commit it with the change it describes.
