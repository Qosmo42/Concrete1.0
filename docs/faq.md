# FAQ

**What is modmail?** A support pattern for Discord: members send a private message to a bot, and the staff team answers from a shared place. Each conversation is a thread with a history.

**Do I need Discord to try it?** No. The dashboard and API run without a bot token. The bot stays idle until `DISCORD_TOKEN` is set.

**Is the bot production-ready?** The bot has unit and adapter tests (slash commands, staff channels, delivery, status), and DM threads plus dashboard replies were confirmed on a live Discord server. Staff-channel creation and slash commands in a real server are covered by simulated tests only, so try them on a test server first. The status is tracked in [DEVELOPMENT.md](../DEVELOPMENT.md).

**Can members see which staff member replied?** By default they see the staff member's name. A staff member can set a **hidden name** in **Profile**; members then see that name instead, including for replies sent from Discord. Your team always sees the real name.

**Are internal notes private?** Notes are never sent to Discord. They are included in `message.created` webhook payloads with `isInternal: true`, so only point webhooks at trusted systems. See [Webhooks](api/webhooks.md).

**Can I use it commercially?** Yes, including for a paid community or service. You must credit the project, and you may not sell the software itself. See [LICENSE](../LICENSE).

**Can I host several communities?** The platform is single-workspace by design. Run one stack per community.

**How do I back it up?** Back up PostgreSQL and the uploads volume. See [Backups and restore](installation/backups.md).

**Where do I report a security issue?** Privately, through GitHub's private vulnerability reporting. See [SECURITY.md](../SECURITY.md).

**How can I support the project?** On [Ko-fi](https://ko-fi.com/derechtealec). Contributions are welcome through forks and pull requests; see [CONTRIBUTING.md](../CONTRIBUTING.md).
