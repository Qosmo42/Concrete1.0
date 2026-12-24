# Documentation

You can read these docs on GitHub, in your editor, or inside the app (the **Docs** link in the
header, which works even with no backend).

These docs follow the [Diátaxis](https://diataxis.fr) framework. Each kind of document answers
a different need, so look in the folder that matches what you are trying to do:

| Folder                       | Use it when you want to…             | Start with                                      |
| ---------------------------- | ------------------------------------ | ----------------------------------------------- |
| [tutorials/](tutorials/)     | **learn** by doing, step by step     | [Getting started](tutorials/getting-started.md) |
| [how-to/](how-to/)           | **get a specific job done**          | [Go live](how-to/go-live.md)                    |
| [reference/](reference/)     | **look something up**                | [Commands](reference/commands.md)               |
| [explanation/](explanation/) | **understand why** it works this way | [Architecture](explanation/architecture.md)     |
| [adr/](adr/)                 | see **decisions** and their reasons  | [Decision log](adr/README.md)                   |

## Tutorials

1. [Getting started](tutorials/getting-started.md): run the app locally, sign in, set up
   two-factor auth as an admin, open the desktop window.
2. [Your first feature](tutorials/your-first-feature.md): add a table with security rules,
   tests, data hooks and a screen.

## How-to guides

Setting up real services (all have free tiers; nothing is connected by default):

- [Go live](how-to/go-live.md): the full checklist, in order
- [Create a hosted Supabase project](how-to/create-a-hosted-project.md)
- [Deploy the web app](how-to/deploy-the-web-app.md) (Cloudflare Pages)
- [Build and distribute the desktop app](how-to/build-the-desktop-app.md)
- [Add Google / GitHub sign-in](how-to/add-oauth-sign-in.md)
- [Add a CAPTCHA to sign-up](how-to/add-a-captcha.md)

Running the app:

- [Manage admins](how-to/manage-admins.md), including when an admin loses their phone
- [Back up and restore the database](how-to/back-up-and-restore.md)
- [Protect the main branch](how-to/protect-the-main-branch.md)

Building on it:

- [Rename the app](how-to/rename-the-app.md)
- [Add server-side code](how-to/add-server-side-code.md) (Edge Functions)
- [Add a desktop (native) feature](how-to/add-a-native-feature.md)
- [Show user-supplied links and HTML safely](how-to/handle-user-content-safely.md)

## Reference

- [Commands](reference/commands.md): every `npm run` script
- [Project structure](reference/project-structure.md): what each folder and file is for
- [Configuration](reference/configuration.md): environment variables and config files
- [Database](reference/database.md): tables, roles, functions and policies
- [Continuous integration](reference/ci.md): GitHub workflows and what they check

## Explanation

- [Architecture](explanation/architecture.md): how the pieces fit, and how it compares to
  GraphQL / REST servers
- [Security model](explanation/security-model.md): threats, defenses, OWASP Top 10 mapping
- [Roles and admins](explanation/roles-and-admins.md): why admins work the way they do

## Architecture decision records

See the [decision log](adr/README.md).
