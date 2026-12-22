# Telegram AI Customer Support & Order Bot

Production-ready Node.js Telegram bot for small businesses in Cambodia. It answers customer inquiries via **text** and **voice messages** (Khmer & English), strictly follows a live product catalog in **Google Sheets**, collects customer order details, and saves confirmed orders back to Google Sheets.

## Project Structure

```
index.js                    Entry point: starts the HTTP server and the bot
prisma/schema.prisma        Database schema (PostgreSQL); migrations in prisma/migrations/
scripts/create-user.js      Create / reset a web view user (use it for the first admin)
prisma/seed.js              Creates the first admin from USER_EMAIL / PASSWORD (runs after migrate)
public/                     Web view (plain HTML/CSS/JS, no build step), served at /
  js/app.js                 Shows login or inbox
  js/inbox.js               Conversation list, filters, live updates (Server-Sent Events)
  js/chat.js                Chat header controls, messages, reply box
  js/details.js             Customer panel: phone, internal note
src/
  config.js                 All environment variables, checked at startup
  db.js                     Shared Prisma client
  server.js                 Express app: /telegram/webhook, /api, /healthz, web view
  events.js                 In-process change events pushed to open web views
  bot/
    bot.js                  grammy bot: /start, /reload, text & voice handlers, spam/length/duration guards
    recording.js            Stores every message the bot receives or sends
    chatStore.js            Customers, conversations, messages; agent replies
    webhook.js              Webhook endpoint: dedupe, fast 200, per-chat ordering, crash recovery
    telegramFiles.js        Download files customers sent
    gemini.js               Gemini AI replies, saveOrder tool calling, .ogg voice input
    sheets.js               Google Sheets product catalog (5-minute cache) and Orders append
    rateLimiter.js          Per-user daily cap (25/day), 3-second cooldown, 6-message AI memory
  auth/
    passwords.js            scrypt password hashing
    sessions.js             Cookie sessions (hashed tokens in the database)
    loginLimiter.js         Failed-login throttling
  api/
    index.js                Route list for the web view API
    http.js                 Errors, validation, JSON helpers
    routes/                 auth, conversations, messages, customers, attachments, users, agents, events
```

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Create a Telegram Bot & Get Your Admin ID

1. Open [@BotFather](https://t.me/BotFather) on Telegram, run `/newbot`, and copy the `TELEGRAM_BOT_TOKEN`.
2. Open [@userinfobot](https://t.me/userinfobot) to get your numeric Telegram user ID for `ADMIN_TELEGRAM_ID` (used for `/reload`).

### 3. Get a Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/).
2. Create an API key and set it as `GEMINI_API_KEY`.

### 4. Enable Google Sheets API & Create a Service Account

1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (or select an existing one).
3. Navigate to **APIs & Services > Library**, search for **Google Sheets API**, and click **Enable**.
4. Navigate to **APIs & Services > Credentials > Create Credentials > Service Account**.
5. Give the service account a name (e.g., `telegram-order-bot`) and click **Done**.
6. Click the newly created Service Account, go to the **Keys** tab, click **Add Key > Create new key > JSON**, and download the JSON file.
7. From the downloaded JSON file:
   - Copy `client_email` into `GOOGLE_SERVICE_ACCOUNT_EMAIL`.
   - Copy `private_key` into `GOOGLE_PRIVATE_KEY` (keep it wrapped in double quotes in `.env`, preserving the `\n` characters).

### 5. Prepare Your Google Sheet

1. Create a Google Sheet and copy its ID from the URL:
   `https://docs.google.com/spreadsheets/d/<GOOGLE_SHEET_ID>/edit`
2. Click **Share** (top-right) and share the sheet with your `GOOGLE_SERVICE_ACCOUNT_EMAIL` as **Editor**.
3. Create two tabs with exact names:
   - **`Products`** — Row 1 headers: `Product Name` | `Price` | `Stock Status` | `Notes/Details`. Add your products starting at `A2:D100`.
   - **`Orders`** — Row 1 headers: `Timestamp (Phnom Penh time)` | `Telegram User ID` | `Customer Name` | `Phone Number` | `Delivery Location` | `Product` | `Quantity`.

### 6. Configure `.env` & Run

```bash
cp .env.example .env
# Fill in the variables in .env (DATABASE_URL points to your PostgreSQL database)
npm run db:deploy                 # create / update the database tables
npm run user:create -- --email admin@shop.com --name "Shop Admin" --role ADMIN
npm start
```

**Webhook (required).** Customer messages reach the app only through Telegram's webhook; there is no polling.
Set `WEBHOOK_URL` to the app's public HTTPS address and `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`);
on start the app registers `<WEBHOOK_URL>/telegram/webhook` with Telegram.
For local development, expose port 3000 with a tunnel (`ngrok http 3000`) and use its https URL.
Run a single instance: per-chat message ordering is kept in memory.

**Message flow.**
- Customer → Telegram → `POST /telegram/webhook` → message stored → AI reply (only if AI auto-reply is on for that chat) → AI reply stored.
- Agent → web view → `POST /api/conversations/:id/messages` → bot sends to the customer's Telegram chat → stored after Telegram accepts it.
  If Telegram refuses (e.g. the customer blocked the bot), nothing is stored and the agent sees the reason.

**Database changes.** Edit `prisma/schema.prisma`, then `npm run db:migrate -- --name <change>` to create a migration.
Deploy with `npm run db:deploy`.

### Web View

Open `http://localhost:3000` (or your `WEBHOOK_URL`) and log in. New messages appear live.

### Web View API

All routes are under `/api` and need a logged-in session (cookie set by `POST /api/auth/login`),
except login itself. The full route list is at the top of `src/api/index.js`.

- When an agent replies, the AI auto-reply is switched off for that chat (`botEnabled: false`), the chat
  becomes `PENDING` and is assigned to the agent if unassigned. `PATCH /api/conversations/:id { "botEnabled": true }` hands it back to the AI.
- Ids of messages and attachments, and Telegram ids, are sent as strings.
- Lists page with cursors: conversations return `nextCursor`; messages use `before=<id>` (older) and `after=<id>` (new since last poll).

### Admin Commands

- `/reload` — (Admin only) Immediately clears the 5-minute product catalog cache and re-fetches `Products!A2:D100`.
