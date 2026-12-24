# Manage admins

Admins are created in exactly two ways, both enforced by the database:

1. **The admin allowlist**: an email on the list is an admin, now or when they sign up. Managed
   with `npm run admin:*` from a terminal that has database access.
2. **The in-app Users page**: an existing admin (with two-factor) promotes someone.

There is no "edit the role column" step. Clients cannot write `profiles.role` at all. Why it
works this way: [Roles and admins](../explanation/roles-and-admins.md).

## Commands

| Command                                      | Effect                                                       |
| -------------------------------------------- | ------------------------------------------------------------ |
| `npm run admin:add -- you@example.com`       | Allow-list the email; promotes them now if already signed up |
| `npm run admin:remove -- you@example.com`    | Remove from the list; demotes them to `user`                 |
| `npm run admin:list`                         | Show the list, whether each has signed up, and their role    |
| `npm run admin:reset-2fa -- you@example.com` | Remove their authenticator and sign them out everywhere      |

They act on the **local** database by default. Add `--remote` to act on the hosted project you
linked with `npx supabase link`:

```bash
npm run admin:add -- you@example.com --remote
npm run admin:list -- --remote
```

Only people who can log in to your Supabase account (`npx supabase login`) can run them against
the hosted project.

## First admin on a hosted project

1. Link the project (see [Create a hosted project](create-a-hosted-project.md)).
2. `npm run admin:add -- you@yourdomain.com --remote`
3. Sign up (or sign in) in the app with that email and confirm it.
4. Open **Users**. The app asks you to set up two-factor; scan the QR code with an authenticator
   app and enter the code.

Order does not matter: you can add the email before or after signing up.

## More admins

Sign in as an admin, open **Users**, and click **Make admin** next to the person. They set up
two-factor the first time they open an admin page. Admins cannot demote themselves, so there
is always someone else to undo a mistake (if there are two or more admins).

## An admin lost their phone

Their password still works but they can't pass two-factor, so admin features are locked. From a
terminal with access to the project:

```bash
npm run admin:reset-2fa -- them@example.com --remote
```

This removes their authenticator and ends their sessions. Before you run it, confirm through a
channel you trust (a call, in person) that the request really comes from them. The next time they
open an admin page they set up a new authenticator.

## Removing an admin

- From the terminal: `npm run admin:remove -- them@example.com --remote`. This demotes them and
  takes them off the allowlist.
- In the app: another admin clicks **Make user**. If they were added with `admin:add`, also run
  `admin:remove`; otherwise they would become admin again if they ever re-created their account.

Run `npm run admin:list -- --remote` from time to time to see who is on the list.

Changes take effect on their next request; their open pages may show admin links until they
reload, but every admin action is checked by the database.
