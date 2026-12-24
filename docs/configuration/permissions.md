# Permissions and roles

OpenModmail checks permissions on the server for every operation, whether it comes from Discord, the dashboard, or the API. The client never decides what a user may do.

## Default roles

| Role       | Summary                                                                 |
| ---------- | ----------------------------------------------------------------------- |
| **Owner**  | Full access, including thread deletion. Only Owner can delete threads.  |
| **Admin**  | Full access except deleting threads.                                    |
| **Staff**  | Works threads: reads, replies, adds internal notes, claims, and closes. |
| **Viewer** | Read-only access to threads, customers, staff, and analytics.           |

The first account registered on a new installation becomes the Owner.

## Permission list

| Permission            | Allows                                                    |
| --------------------- | --------------------------------------------------------- |
| `tickets.read`        | View threads and their messages                           |
| `tickets.reply`       | Send a reply to the user                                  |
| `tickets.note`        | Add an internal note that is never delivered to Discord   |
| `tickets.claim`       | Claim a thread for yourself                               |
| `tickets.close`       | Close a thread                                            |
| `tickets.assign`      | Assign a thread to another staff member                   |
| `tickets.delete`      | Delete a thread                                           |
| `customers.read`      | View customer profiles                                    |
| `staff.read`          | View staff members                                        |
| `staff.manage`        | Add, change, or remove staff members                      |
| `roles.manage`        | Change role definitions and assignments                   |
| `settings.manage`     | Change workspace settings                                 |
| `integrations.manage` | Configure integrations, including the Discord integration |
| `analytics.read`      | View analytics                                            |
| `audit.read`          | View the audit log                                        |

## Default role matrix

| Permission            | Owner | Admin | Staff | Viewer |
| --------------------- | :---: | :---: | :---: | :----: |
| `tickets.read`        |  ✅   |  ✅   |  ✅   |   ✅   |
| `tickets.reply`       |  ✅   |  ✅   |  ✅   |        |
| `tickets.note`        |  ✅   |  ✅   |  ✅   |        |
| `tickets.claim`       |  ✅   |  ✅   |  ✅   |        |
| `tickets.close`       |  ✅   |  ✅   |  ✅   |        |
| `tickets.assign`      |  ✅   |  ✅   |       |        |
| `tickets.delete`      |  ✅   |       |       |        |
| `customers.read`      |  ✅   |  ✅   |  ✅   |   ✅   |
| `staff.read`          |  ✅   |  ✅   |  ✅   |   ✅   |
| `staff.manage`        |  ✅   |  ✅   |       |        |
| `roles.manage`        |  ✅   |  ✅   |       |        |
| `settings.manage`     |  ✅   |  ✅   |       |        |
| `integrations.manage` |  ✅   |  ✅   |       |        |
| `analytics.read`      |  ✅   |  ✅   |  ✅   |   ✅   |
| `audit.read`          |  ✅   |  ✅   |       |        |

## How checks work

- Each operation requires one or more permissions. The request is rejected if the caller does not hold them.
- API keys carry the permissions of the role they are issued for, so use the lowest role that does the job.
- Internal notes (`tickets.note`) are visible to staff only. They are never sent to the user in Discord.

## Granting and hidden names

- **You can only manage or grant roles whose permissions you hold.** An Admin cannot create or assign an Owner role, and cannot demote or remove an Owner.
- **API key scopes** are permission names. A key can never carry a scope its creator does not hold.
- **Hidden names:** any staff member can set an optional alias in **Profile**. Customers see the alias instead of the real name, and staff with `staff.read` still see the real name and the alias in the Staff list.

## Recommendations

- Keep the number of Owners small. Admins can manage staff and settings but cannot delete threads.
- Create API keys with only the scopes an integration needs, for example `tickets.read` for a reporting script.
- Review staff roles when someone leaves the team, and check the audit log.

## Related

- [Discord setup](discord.md), including role mapping
- [Architecture](../development/architecture.md), including how permissions are enforced
