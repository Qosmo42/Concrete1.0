# Notion (optional)

Deciplain can take approved work from a Notion workspace that you share with it, and report progress back to the
same pages. It is entirely optional. Without it, everything happens in Deciplain's own chat and project views.

!!! note "Advanced"
    In this release the connection is set up from the terminal with `deciplain cli notion`, which is available on
    Linux. Run `deciplain cli notion --help` and `deciplain cli notion <command> --help` for every option.

## What it does

- **Reads** tasks from one Projects data source and one Tasks data source that you choose.
- **Asks you first.** When you paste a Notion project link in the chat, **Review linked project** shows which tasks
  would be included and why others are left out. For example, a task may be on hold, already done, have no
  instructions, or ask for an action only you can allow. Nothing is approved until you confirm it.
- **Writes back** status and evidence to the tasks it worked on. It never forges the identity of a person who
  edited a page.

## Setting it up

1. In Notion, create an **internal integration** (or a personal access token) and share only the pages and data
   sources Deciplain should see with it.
2. Store the token in your system keyring: `deciplain cli notion connect`. The token is never printed and never
   written to a project file.
3. Check the connection: `deciplain cli notion status`. This only reads who the integration is.
4. Register your Projects and Tasks sources with `deciplain cli notion sources`. Then bind a Deciplain project to its
   Notion project page with `deciplain cli notion bind`. Both are signed with your owner confirmation.
5. Optional: `deciplain cli notion probe` checks access and classifies linked pages **without writing anything**.

To stop, use `deciplain cli notion unbind` for one project, or `deciplain cli notion disconnect` to remove the token.
