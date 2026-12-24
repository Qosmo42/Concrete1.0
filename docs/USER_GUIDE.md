# User & Server Admin Guide

Getting this bot running on your server takes a few roles, a handful of channels, and three slash commands. Here's how to set everything up and what to expect once it's live.

## 1. Set Up Roles and Channels

Before you fill out `config.js`, make sure these roles and channels exist in your server.

### Roles

| Role                       | Config Key     | Notes                                                                                           |
| -------------------------- | -------------- | ----------------------------------------------------------------------------------------------- |
| Bot Role                   | —              | Drag this **above** `Client`, `INDONESIAN`, and `ENGLISH` so the bot can assign and remove them |
| Verified Member (`Client`) | `memberRoleId` | Given when someone clicks **Verify Me**                                                         |
| Indonesian Language        | `idRoleId`     | Unlocks your Indonesian chat category                                                           |
| English Language           | `enRoleId`     | Unlocks your English chat category                                                              |
| Staff (`@TEAM`)            | `staffRoleId`  | Can see and reply inside open tickets                                                           |
| Auditor                    | —              | Gets access to the private force-delete alert channel                                           |

### Channels

| Channel                      | Config Key                   | Who Should See It                                              |
| ---------------------------- | ---------------------------- | -------------------------------------------------------------- |
| `#verify`                    | `verifyChannelId`            | `@everyone` (read-only)                                        |
| `#welcome`                   | `welcomeChannelId`           | Verified members or `@everyone` (read-only)                    |
| `#leave`                     | `leaveChannelId`             | Staff / Admin                                                  |
| `👥 Total Member: X` (Voice) | `counterChannelId`           | Locked voice channel (`Connect: false`)                        |
| Tickets Category             | `ticketCategoryId`           | Private category — the bot handles channel permissions         |
| `#ticket-log`                | `ticketLogChannelId`         | Staff / Admin (transcripts when tickets close)                 |
| `#ticket-media-log`          | `ticketMediaLogChannelId`    | Staff / Admin (archived attachments when tickets close)        |
| `#ticket-audit-log`          | `ticketAuditLogChannelId`    | **Auditors only** (alerts when someone force-deletes a ticket) |
| `#ticket-backup-chat`        | `ticketBackupChatChannelId`  | Staff / Auditors (automatic backups every few messages)        |
| `#ticket-backup-media`       | `ticketBackupMediaChannelId` | Staff / Auditors (real-time copy of uploaded files)            |

## 2. Slash Commands

Only members with **Manage Server** (`ManageGuild`) can run these.

| Command                                   | What It Does                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `/setup-verify`                           | Posts the bilingual verification embed with **Verify Me** and **Choose Language** buttons        |
| `/setup-ticket`                           | Posts the bilingual support embed with the **Create Ticket** button                              |
| `/test-member event:<join\|leave> [user]` | Triggers a real join or leave event so you can preview the embeds without using a second account |

## 3. How Everything Works Day to Day

### Verification & Language Roles

1. New members click **Verify Me** in `#verify`. They get the `Client` role plus a private confirmation message with a disabled green **Verified** button. If they click **Verify Me** again, the bot simply replies `You have been verified`.
2. Once verified, they click **Choose Language** to open their own private menu. Clicking a language toggles it on (**green**) or off (**gray**), and members can pick both `INDONESIAN` and `ENGLISH` at the same time.
3. If staff manually remove the `Client` role from someone, the bot automatically strips any active `INDONESIAN` or `ENGLISH` roles too. Just make sure the bot has **Manage Roles** and sits above those roles in the role list.

### Tickets

1. Clicking **Create Ticket** checks the user's Discord ID first. If they already have an open ticket, the bot stops them and links straight to the existing channel.
2. Each new ticket hides itself from `@everyone` and `Client`, and blocks both the ticket owner and Staff from deleting it (`ManageChannels: false`).
3. While people chat:
    - Any file up to `maxFileBytes` (default **8 MB**) gets copied straight to `#ticket-backup-media` so Discord CDN links never break later.
    - Every **`backupBatchSize`** messages (default **10**), the bot saves a `.json` backup and text preview (with `Username`, `User ID`, and permanent media links) to `#ticket-backup-chat`.
4. When someone clicks **Close Ticket**:
    - The bot saves the transcript (up to `maxTranscriptMessages`, default **1000**) and archives attachments to `#ticket-log` and `#ticket-media-log`.
    - If saving the transcript fails for any reason, the close is **cancelled** so you don't lose the conversation.
    - Once saved, the channel deletes itself after **5 seconds**.

### Force-Delete Protection & Auditor Alerts

Regular members and non-admin Staff can't delete ticket channels manually because `ManageChannels` is denied. That said, Discord always lets the **Server Owner** and anyone with **Administrator** bypass channel overwrites. If a ticket gets deleted manually without **Close Ticket**, the bot sends a red alert to `#ticket-audit-log` with:

- The channel name and ID
- Who opened the ticket (mention + ID)
- Who deleted it (pulled from Discord's Audit Log)
- Any buffered messages that hadn't hit the next auto-backup yet (`.json` + preview)

## 4. Technical Settings (`config.js`)

| Key                     | Default               | What It Controls                                       |
| ----------------------- | --------------------- | ------------------------------------------------------ |
| `timezone`              | `"Asia/Makassar"`     | IANA timezone used in log timestamps                   |
| `backupBatchSize`       | `10`                  | How many messages trigger an automatic ticket backup   |
| `maxTranscriptMessages` | `1000`                | Max messages fetched when closing a ticket             |
| `maxFileBytes`          | `8388608` (8 MB)      | Max attachment size the bot will forward or archive    |
| `counterPrefix`         | `"👥 Total Member: "` | Text before the member count in the voice channel name |
