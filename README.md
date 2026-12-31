# Basic Mod Bot

A modular Discord moderation bot built with Python and `discord.py`. It provides slash commands and prefix commands for common server moderation tasks, role management, channel controls, autoroles, and message management.

The bot loads extensions from the `cogs/` directory and watches Python files for changes so extensions can be loaded, reloaded, or unloaded while the bot is running.

## Features

- **Member moderation:** Ban, kick, softban, unban, and timeout members.
- **Role management:** Add and remove roles, create and delete roles, and bulk-assign or bulk-remove a role.
- **Channel moderation:** Lock, unlock, hide, and unhide the current channel.
- **Message management:** Bulk-delete recent messages or messages from a selected member.
- **Autoroles:** Configure roles that are automatically assigned when a member joins.
- **Custom command prefix support:** The bot reads additional per-server prefixes from `data/prefixes.json`.
- **Slash and prefix commands:** Most moderation commands are available through both Discord application commands and traditional prefix commands.
- **Automatic cog management:** New, modified, and deleted Python extensions are detected by the file watcher.
- **JSON persistence:** Autorole settings, prefix data, and softban records are stored in JSON files.

## Project Structure

```text
BASIC/
├── bot.py
├── cogs/
│   ├── autorole.py
│   ├── ban.py
│   ├── hide.py
│   ├── kick.py
│   ├── lock.py
│   ├── purge.py
│   ├── role-slash.py
│   ├── say.py
│   ├── softban.py
│   ├── timeout.py
│   └── unban.py
├── config/
│   ├── config.json
│   └── status.json
├── data/
│   ├── autorole.json
│   ├── prefixes.json
│   └── softban.json
└── utils/
    ├── colors.py
    └── time.py
```

## Requirements

- Python 3.10 or newer
- A Discord bot application and bot token
- `discord.py`
- `watchdog`

Install the Python dependencies:

```bash
python -m pip install -U discord.py watchdog
```

The repository does not include a dependency lockfile or `requirements.txt`. The packages above are the external imports used by the project.

## Configuration

Open `config/config.json`:

```json
{
  "token": "YOUR_DISCORD_BOT_TOKEN",
  "prefix": "$"
}
```

- `token`: Your Discord bot token.
- `prefix`: The default prefix used for traditional commands. The included configuration uses `$`.

**Keep your bot token private.** Do not commit a real token to a public repository. If a token has been exposed, regenerate it in the Discord Developer Portal.

## Discord Developer Portal Setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications).
2. Create an application and add a bot.
3. Copy the bot token into `config/config.json`.
4. Enable the **Server Members Intent** and **Message Content Intent** under Bot → Privileged Gateway Intents. The source enables `discord.Intents.all()`, so other privileged intents requested by the bot may also need to be enabled.
5. Invite the bot to your server with the permissions required by the commands you intend to use.

The bot uses application commands, so invite it with the `applications.commands` scope as well as the `bot` scope.

## Running the Bot

Run the following commands from inside the `BASIC/` directory:

```bash
python bot.py
```

On startup, the bot:

1. Reads `config/config.json`.
2. Creates `data/prefixes.json` if it does not exist.
3. Loads Python extensions from `cogs/`.
4. Starts watching the `cogs/` directory for file changes.
5. Synchronizes application commands when the bot becomes ready.

Keep the process running for the bot to remain online.

## Commands

The default prefix in the supplied configuration is `$`. Replace `$` below with your configured prefix if you change it.

### Moderation

| Command | Type | Description |
|---|---|---|
| `/ban user [reason]` | Slash | Ban a user from the server. |
| `$ban <user> [reason]` | Prefix | Ban a user from the server. |
| `/kick user [reason]` | Slash | Kick a user from the server. |
| `$kick <user> [reason]` | Prefix | Kick a member from the server. |
| `/softban user [duration] [reason]` | Slash | Softban a user, optionally with a duration. |
| `$softban <user> [duration] [reason]` | Prefix | Softban a user, optionally with a duration. |
| `/unban user [reason]` | Slash | Unban a user by ID or username. |
| `$unban <user> [reason]` | Prefix | Unban a user by ID or username. |
| `/timeout add member duration [reason]` | Slash | Apply a timeout to a member. |
| `/timeout remove member` | Slash | Remove a member's timeout. |
| `$timeout <member> <duration> [reason]` | Prefix | Apply a timeout. The prefix command also has the `to` alias. |

**Duration format:** The time converter accepts a positive integer followed by one unit:

- `s` — seconds
- `m` — minutes
- `h` — hours
- `d` — days
- `w` — weeks

Examples: `30s`, `10m`, `2h`, `3d`, `1w`.

### Channel Management

| Command | Type | Description |
|---|---|---|
| `/lock` | Slash | Lock the current channel. |
| `$lock` | Prefix | Lock the current channel. |
| `/unlock` | Slash | Unlock the current channel. |
| `$unlock` | Prefix | Unlock the current channel. |
| `/hide` | Slash | Hide the current channel from everyone. |
| `$hide` | Prefix | Hide the current channel from everyone. |
| `/unhide` | Slash | Unhide the current channel. |
| `$unhide` | Prefix | Unhide the current channel. |

### Role Management

The role commands are slash-command groups:

| Command | Description |
|---|---|
| `/role add member role` | Add a role to a member. |
| `/role remove member role` | Remove a role from a member. |
| `/role create name color` | Create a role with a specified name and hex color. |
| `/role delete role` | Delete a role. |
| `/role giveall role` | Give a role to every member and bot in the server. |
| `/role removeall role` | Remove a role from every member and bot. |

Example color: `#ff0000`.

### Autoroles

| Command | Description |
|---|---|
| `/autorole add role` | Add a role to the autorole list. |
| `/autorole remove role` | Remove a role from the autorole list. |

When a member joins, the bot attempts to assign every configured autorole for that server.

Autorole settings are stored in `data/autorole.json`.

### Message Management

| Command | Type | Description |
|---|---|---|
| `/purge all count` | Slash | Delete a specified number of recent messages. |
| `/purge user user count` | Slash | Delete messages from a selected member. |
| `$purge [count]` | Prefix | Delete recent messages. |

The slash command descriptions specify a maximum of 1,000 messages. Discord's bulk-delete API has platform restrictions, including restrictions on deleting messages older than 14 days; the bot cannot bypass those restrictions.

### Say

| Command | Description |
|---|---|
| `/say message [channel]` | Send the supplied message through the bot, optionally to a selected text channel. |

## Permissions

Commands check moderator permissions in the source code, and the bot also needs the corresponding Discord permissions.

| Feature | Moderator permission used by the code | Bot permission typically required |
|---|---|---|
| Ban / unban / softban | Ban Members | Ban Members |
| Kick | Kick Members | Kick Members |
| Timeout | Moderate Members | Moderate Members |
| Lock / unlock / hide / unhide | Manage Channels | Manage Channels |
| Purge | Manage Messages | Manage Messages |
| Autorole configuration | Manage Roles | Manage Roles |
| Role management | Depends on the role command | Manage Roles |

For role assignment and creation, the bot's highest role must be above the roles it is expected to manage. Discord role hierarchy also applies to moderation actions.

Some commands perform additional checks in their implementations. Having a permission listed above does not override Discord's role hierarchy or API restrictions.

## Data Files

| File | Purpose |
|---|---|
| `config/config.json` | Bot token and default prefix. |
| `config/status.json` | Status-related JSON configuration included in the repository. |
| `data/autorole.json` | Per-server autorole role IDs. |
| `data/prefixes.json` | Per-server additional prefixes read by the prefix resolver. |
| `data/softban.json` | Softban persistence data. |

Back up the `data/` directory if you need to preserve server settings between deployments.

The included `prefixes.json`, `autorole.json`, and `softban.json` files are initialized as empty JSON objects. The bot reads additional prefixes from `prefixes.json`; this repository does not include a command for managing those additional prefixes.

## Automatic Cog Reloading

The bot uses `watchdog` to monitor the `cogs/` directory recursively.

- Creating a Python file triggers an extension load attempt.
- Modifying a loaded Python file triggers an extension reload.
- Deleting a loaded Python file triggers an extension unload.
- Application commands are synchronized after successful watcher operations.

This is intended to simplify development. For production deployments, test changes before applying them to a live bot. A syntax error or invalid extension can cause a reload to fail; check the terminal output for details.

## Notes and Limitations

- The project uses `discord.Intents.all()`. Configure the required privileged intents in the Developer Portal.
- The default prefix is `$`, but it can be changed in `config/config.json`.
- Additional per-server prefixes can be read from `data/prefixes.json`, but no prefix-management command is included.
- `config/status.json` is present in the repository, but the current `bot.py` does not load it or apply a status from it.
- The bot uses local JSON files for persistence. These files are not a shared database and can be vulnerable to concurrent-write or corruption issues.
- The source does not include a `requirements.txt`, automated tests, or deployment configuration.
- Command availability and successful execution depend on Discord permissions, role hierarchy, API limits, and the bot's connection.

## Troubleshooting

**Bot does not start**

- Confirm that Python is installed.
- Install `discord.py` and `watchdog`.
- Run `python bot.py` from the `BASIC/` directory.
- Check that `config/config.json` contains valid JSON and a valid bot token.

**Slash commands do not appear**

- Confirm that the bot was invited with the `applications.commands` scope.
- Check the terminal for application-command synchronization errors.
- Confirm that the bot is online and connected to Discord.

**Commands fail due to permissions**

- Check the moderator's server permissions.
- Check the bot's permissions in the target channel.
- Check role hierarchy and ensure the bot's highest role is sufficiently high.

**Prefix commands do not respond**

- Confirm the configured prefix.
- Enable Message Content Intent in the Developer Portal.
- Ensure the bot has permission to view the channel and read messages.

## Contributing

Contributions and improvements are welcome.

1. Fork the repository.
2. Create a branch for your changes.
3. Make and test your changes.
4. Open a pull request with a clear description.

When adding a cog, place the Python file inside `cogs/` and implement the `setup(bot)` extension entry point expected by `discord.py`.
