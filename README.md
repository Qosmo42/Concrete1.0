<div align="center">

<img src="assets/banner.png" alt="Unique Tickets" width="100%">

<br>

<img src="assets/logo.png" alt="Unique Tickets logo" width="110">

# Unique Tickets

### A premium, fully-featured Discord ticket bot — open source.

Claim · Priorities · HTML transcripts · Ratings · Auto-close · **English + فارسی (RTL)**

<br>

[![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.js.org)
[![Node](https://img.shields.io/badge/node-%E2%89%A518.17-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![License](https://img.shields.io/badge/license-AGPL--3.0-f5b83d?style=for-the-badge)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/ArshiaRahnama/Unique-Tickets/ci.yml?style=for-the-badge&label=CI)](https://github.com/ArshiaRahnama/Unique-Tickets/actions)
[![Stars](https://img.shields.io/github/stars/ArshiaRahnama/Unique-Tickets?style=for-the-badge&color=f5b83d)](https://github.com/ArshiaRahnama/Unique-Tickets/stargazers)

[**Quick start**](#-quick-start) · [**Features**](#-features) · [**Commands**](#-commands) · [**Troubleshooting**](#-troubleshooting) · [**فارسی**](#-راهنمای-فارسی)

*Part of [UniqueProject-X](https://github.com/ArshiaRahnama)*

</div>

---

## 🖼️ Preview

<p align="center">
  <img src="docs/discord-preview.png" alt="Ticket panel and ticket card" width="680">
</p>
<p align="center"><sub>The panel (<code>/panel</code>) and a live ticket card with claim, priority, close and transcript controls.</sub></p>

<p align="center">
  <img src="docs/transcript-preview.png" alt="HTML transcript" width="680">
</p>
<p align="center"><sub>Auto-generated HTML transcript — dark/light, searchable, RTL-aware and printable.</sub></p>

## ✨ Features

| | |
|---|---|
| 🎛️ **Slick panel** | Bundled banner + logo, feature cards and a category dropdown — works with zero hosting |
| 📝 **Modal form** | Members describe their issue *before* the channel is created |
| 🔒 **Private channels** | Only the owner, your support roles and the bot can see a ticket |
| 🙋 **Claim / unclaim** | Live status on the ticket card, one handler per ticket |
| 🚦 **Priorities** | Low · Normal · High · Urgent with colour-coded cards |
| 📜 **HTML transcripts** | Dark & light, searchable, attachments + embeds, sent to logs and DMs |
| ⭐ **Ratings** | 1–5 star feedback after closing, stored and logged |
| ♻️ **Reopen / Delete** | Controls on every closed ticket |
| ⏱️ **Auto-close** | Closes inactive tickets (configurable) |
| 🛡️ **Anti-spam** | Cooldown, max open tickets per member, blacklist |
| 📊 **/stats** | Totals, average rating, top categories |
| 🧾 **Log channel** | Every open / close / reopen / delete / rating |
| 🌍 **Bilingual** | English & Persian — switch with one env variable |
| 💾 **No database setup** | Tiny JSON store, no native modules |

## 🚀 Quick start

```bash
git clone https://github.com/ArshiaRahnama/Unique-Tickets.git
cd Unique-Tickets
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm start
```

### 1 · Create the bot
1. Open the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. **General Information** → copy the **Application ID** → this is `CLIENT_ID`.
3. **Bot** → **Reset Token** → copy it → this is `DISCORD_TOKEN`.
4. Still on **Bot**: turn on **Message Content Intent** and press **Save Changes** (needed for transcripts).

### 2 · Invite it
Replace `YOUR_CLIENT_ID` and open the link:

```
https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot%20applications.commands&permissions=268561424
```

It requests *Manage Roles, Manage Channels, View Channels, Send Messages, Manage Messages, Embed Links, Attach Files, Read Message History*.

> **Tip:** put the bot's role **above** your support role in *Server Settings → Roles*.

### 3 · Fill in `.env`
Turn on **Developer Mode** (*User Settings → Advanced*), then right-click → **Copy ID**.

| Variable | What to copy |
|---|---|
| `DISCORD_TOKEN`, `CLIENT_ID` | From the Developer Portal (required) |
| `GUILD_ID` | Right-click your **server** — makes commands appear instantly |
| `SUPPORT_ROLE_IDS` | Right-click your staff **role** (comma-separate several) |
| `TICKET_CATEGORY_ID` | Right-click a **category** (not a channel) |
| `CLOSED_CATEGORY_ID` | *(optional)* category for closed tickets |
| `LOG_CHANNEL_ID` | A private **channel** for logs + transcripts |
| `LANGUAGE` | `en` or `fa` |
| `BANNER_URL`, `LOGO_URL` | *(optional)* public `https://` link to override the bundled art |

### 4 · Use it
Run `/panel` in the channel where members should open tickets. That's it. 🎫

## 💬 Commands

| Command | Who | What |
|---|---|---|
| `/panel [channel]` | Manage Server | Send the ticket panel |
| `/ticket add <user>` / `remove <user>` | Support | Add or remove a member |
| `/ticket rename <name>` | Support | Rename the channel |
| `/ticket claim` | Support | Claim / release |
| `/ticket close [reason]` | Support / owner | Close with transcript |
| `/ticket transcript` | Support / owner | Get the HTML transcript |
| `/stats` | Manage Server | Statistics |
| `/blacklist add` / `remove <user>` | Manage Server | Block a member from opening tickets |

## ⚙️ Customise

Everything lives in [`config.js`](./config.js): colours, limits, auto-close time and the **ticket categories** (add as many as you like, up to 25). Each category supports bilingual labels, an emoji, an optional Discord category (`parentId`) and a custom `welcome` message.

Replace `assets/banner.png` and `assets/logo.png` with your own artwork — the bot attaches them automatically.

## 🩺 Troubleshooting

| Error | Fix |
|---|---|
| `Used disallowed intents` | Enable **Message Content Intent** in *Developer Portal → Bot* and save |
| `Missing Access` when registering commands | Re-invite the bot using the link above (needs `applications.commands`) and check `GUILD_ID` |
| `/panel` says *Something went wrong* | Leave `BANNER_URL` / `LOGO_URL` empty — they only accept `https://` links |
| `Invalid Form Body … parent_id` | `TICKET_CATEGORY_ID` must be a **category** ID, or leave it empty |
| Ticket channel is created but the bot can't post (`Missing Access`) | Give the bot role *Manage Roles* + *Manage Channels* (or Administrator while testing) |
| Transcript is empty | Message Content Intent is off |
| Slash commands don't show up | Set `GUILD_ID`, press `Ctrl+R` in Discord |

## 🗂️ Project structure

```
config.js              ← all settings & categories
assets/                ← banner.png, logo.png, logo.svg
docs/                  ← preview images
src/index.js           ← entry point
src/commands.js        ← slash commands
src/interactions.js    ← buttons / menus / modals router
src/lib/tickets.js     ← core ticket logic
src/lib/ui.js          ← embeds & components
src/lib/transcript.js  ← HTML transcript generator
src/lib/i18n.js        ← EN / FA strings
src/lib/store.js       ← JSON storage (data/db.json)
```

## 🛣️ Roadmap

- [ ] Per-category custom forms
- [ ] Web dashboard for transcripts
- [ ] More languages (PRs welcome!)

## 🇮🇷 راهنمای فارسی

<details>
<summary><b>نمایش راهنما</b></summary>

<br>

۱. تو [Developer Portal](https://discord.com/developers/applications) یه اپلیکیشن بساز، **Application ID** رو به‌عنوان `CLIENT_ID` و **توکن بات** رو به‌عنوان `DISCORD_TOKEN` کپی کن.
۲. تو بخش **Bot** گزینه‌ی **Message Content Intent** رو روشن و ذخیره کن.
۳. بات رو با لینک دعوتِ بالا به سرورت اضافه کن.
۴. `.env.example` رو کپی کن به `.env` و آیدی سرور، رول ساپورت، کتگوری و کانال لاگ رو پر کن. برای فارسی `LANGUAGE=fa` بذار.
۵. `npm install` و بعد `npm start`.
۶. تو کانال دلخواه دستور `/panel` رو بزن.

> ⚠️ توکن بات مثل رمز عبوره؛ هیچ‌وقت `.env` رو تو گیت‌هاب آپلود نکن (تو `.gitignore` هست) و عکسش رو هم جایی نفرست.

</details>

## 🤝 Contributing

PRs and ideas are very welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md). Adding a language only needs one more object in `src/lib/i18n.js`.

## 🔐 Security

Never commit your `.env` or bot token. If a token leaks, press **Reset Token** in the Developer Portal immediately.

## 📄 License

Released under the **GNU AGPL v3.0** — see [LICENSE](./LICENSE). If you run a modified version as a public service, you must share your changes.

<div align="center">

<br>

**If Unique Tickets helps you, drop a ⭐ — it really motivates me!**

Made with 💛 by [ArshiaRahnama](https://github.com/ArshiaRahnama) · UniqueProject-X

</div>
