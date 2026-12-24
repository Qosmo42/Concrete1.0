# Projects and permissions

A project is a folder on your computer that you choose. Deciplain keeps the project's conversations, plans,
decisions and history in its own state folder, never inside your project folder.

## Opening a project

- **Open Folder**: an existing folder. The system's own folder dialog opens. Deciplain never scans your disk.
- **New Project**: a new, empty folder.

System folders, credential folders (such as `.ssh` or `.gnupg`) and Deciplain's own state folder cannot be opened as
projects.

## Conversations

Each project keeps its conversations. When you start a new conversation, Deciplain carries over your objective, the
completed tasks, the approved decisions and the open questions, so you can change topic without losing track.

## Permissions

Every project starts **read-only**: the Guide and the Architect can read, talk and plan. Anything more is your
decision, in **Project Controls → Permissions & Approvals**:

- **Which models a project may use.** A permission names the approved model routes. Changing a role's provider or
  model later never widens an existing permission: a new route needs your approval.
- **Scoped writes.** Optional, and only where coding agents are available (see
  [Platform support](../reference/platform-support.md)). Changes are limited to the paths you allow. A change is
  applied only after the project's own tests pass in an isolated copy.
- **Background work.** **Start background work** lets the Architect continue through approved tasks while you do
  something else, even with the window closed.

**Save permissions** signs them with this installation's key. A permission is bound to the project, its folder, the
approved actions, the approved model routes and the plan.

## Pause, stop, suspend and revoke

| Control | Effect |
|---|---|
| **Pause** | Pauses autonomous steps. Chat stays available. |
| **Stop** | Stops the project's background worker cleanly. Chat stays available. |
| **Suspend AI access** | Stops every model call for the project, including chat, until you restore it. Records are kept. |
| **Revoke** | Permanently ends the project's permissions and stops every model call. New permissions must be saved to continue. |

## Usage and cost

Deciplain sets no usage limits, message limits, budgets, spending caps or expiry of its own. Usage and billing stay
with your provider account. Deciplain records each call and shows its cost as the provider reported it, as an
estimate from the provider's listed prices, or as unknown.
