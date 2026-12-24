# Discord setup

OpenModmail uses a Discord application with a bot account. Users message the bot directly, and staff reply from Discord or the dashboard.

## 1. Create the application

1. Open the [Discord Developer Portal](https://discord.com/developers/applications).
2. Select **New Application** and give it a name.

## 2. Create the bot and copy the token

1. In the application, open the **Bot** tab.
2. Select **Reset Token** (or **Copy** if the token is shown) and save the token as `DISCORD_TOKEN`.

Treat the token like a password. Anyone with it can control the bot. If it leaks, reset it immediately and update your `.env`.

## 3. Enable privileged intents

On the **Bot** tab, under **Privileged Gateway Intents**, enable:

- **Message Content Intent**: lets the bot read the text of direct messages.
- **Server Members Intent**: lets the bot read member and role information, which is needed for role mapping.

## 4. Copy the OAuth2 credentials

1. Open the **OAuth2** tab.
2. Copy the **Client ID** into `DISCORD_CLIENT_ID`.
3. Copy the **Client Secret** into `DISCORD_CLIENT_SECRET`.

## 5. Add the OAuth2 redirect URL

On the **OAuth2** tab, under **Redirects**, add:

```text
${APP_URL}/api/v1/auth/discord/callback
```

Replace `${APP_URL}` with the value you set in `.env`, for example `http://localhost:8080` or `https://support.example.com`. The URL must match exactly, including the scheme and port.

## 6. Invite the bot to your server

1. On the **OAuth2** tab, open **URL Generator**.
2. Under **Scopes**, select `bot`.
3. Under **Bot Permissions**, select the permissions the bot needs in your server:
   - **Manage Channels** (required: creates one private `modmail-<n>` channel per thread and renames it when the thread is closed)
   - View Channels
   - Send Messages
   - Embed Links
   - Attach Files
   - Read Message History

   The permission integer for exactly these is `117776`. Add it to the invite URL as `&permissions=117776`.

4. Open the generated URL, choose your server, and authorize the bot.

If the bot is already in your server, give its role **Manage Channels** under **Server Settings > Roles**, or re-open the invite URL and authorize again. Without Manage Channels the bot can still take direct messages, but no staff channels are created.

If you set a modmail category, the bot also needs access to that category.

## 7. Map Discord roles to OpenModmail roles

Staff permissions in OpenModmail come from roles. To give staff access based on their Discord roles:

1. Sign in to the dashboard as an Owner or Admin.
2. Open **Settings > Discord integration**.
3. Map each Discord role to an OpenModmail role (Owner, Admin, Staff, or Viewer).

The role matrix is described in [Permissions and roles](permissions.md).

> [!NOTE]
> Discord role mapping only affects OpenModmail permissions. Removing a Discord role takes effect the next time the mapping is evaluated for that member.

## 8. Bot status and slash commands

Under **Settings > Discord integration** you can set the bot's presence (online, idle, do not disturb, invisible), an activity type and a status text. The text accepts `{open}` (open threads) and `{servers}` (servers the bot is in), refreshed every 10 minutes. The default is `DM me for support · {open} open tickets`. Leave the text empty to show no status line. This is a plain status line, not Discord Rich Presence.

Slash commands registered in each linked server:

| Command     | Effect                           |
| ----------- | -------------------------------- |
| `/claim`    | Claim the thread in this channel |
| `/unclaim`  | Release it                       |
| `/close`    | Close it                         |
| `/reopen`   | Reopen it                        |
| `/note`     | Add an internal note             |
| `/priority` | Set the priority                 |
| `/assign`   | Assign it to a staff member      |

## 9. Link your Discord account

Staff can link a Discord account under **Profile > Discord**. The linked username is shown in the Staff list so your team can see which Discord account belongs to which staff member, and the account can be used to sign in. Unlinking is refused when Discord is the account's only sign-in; set a password first.

> [!WARNING]
> The bot has not yet been tested against a live Discord server. If you hit a problem, see [Troubleshooting](../troubleshooting.md) and open an issue.

## Related

- [Environment variables](environment.md)
- [Permissions and roles](permissions.md)
