<div align="center">

# 🧡 Swiggy Care-Drop
### Purpose-Locked Student Nutrition & Family Sponsorship Platform inside **Swiggy Student Rewards**

![Next.js 15](https://img.shields.io/badge/Next.js-15-black?style=for-the-badge&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Prisma SQLite](https://img.shields.io/badge/Prisma-SQLite-2D3748?style=for-the-badge&logo=prisma)
![Swiggy MCP](https://img.shields.io/badge/Swiggy_MCP-OAuth_2.1_%2B_PKCE-FC8019?style=for-the-badge)
![AI Evals](https://img.shields.io/badge/AI_%26_Safety_Evals-12%2F12_Passing-1BA672?style=for-the-badge)

*Built for **Swiggy Food for Thought 2.0** — turning low-margin student orders into a high-trust, multi-vertical, zero-CAC family nutrition loop across **Swiggy Food (EatRight)**, **Instamart**, and **Dineout**.*

</div>

---

## 🎯 The Problem We Solve

Hostel and outstation students face a broken three-way dynamic:

| Stakeholder | Core Problem | How Swiggy Care-Drop Solves It |
| :--- | :--- | :--- |
| **🎓 Students** | Skip nutritious meals during late-night exam prep or illness to save pocket money, or settle for cheap junk food. | Curated **5-item Care Boxes** (EatRight hot meals + Instamart fruits/hydration/snacks) sponsored by parents with **₹0 pocket money** + **DineCash** rewards. |
| **👨‍👩‍👦 Parents** | Want to send healthy food, **not raw UPI cash** that can be spent elsewhere—and have no way to proactively send meals or track delivery. | **100% Purpose-Locked UPI Checkout** showing exact kitchens, macros & hostel gate GPS—plus **Surprise Care-Drop** ordering & live pass tracking. |
| **🚀 Swiggy** | Standalone student orders suffer from low AOV (`₹175`), single-vertical attach (`1.0x`), and heavy promo burn (`~30%` / `-₹14` margin). | Lifts AOV to **`₹499–₹600+`**, attaches **2+ verticals (Food + Instamart)**, acquires parents at **Zero CAC**, and turns net margin positive (**`+₹64+/order`**). |

---

## 📸 Step-by-Step Walkthrough (Evaluator Guide)

### Step 1 — Role-Based Student & Parent Verification
Students verify their college email (`aarav.sharma@nmims.edu.in`) and Swiggy phone via OTP, while Parents verify their mobile number (`+91 98204-55102`) via OTP. Both accounts are persisted in SQLite (`StudentUser` & `ParentUser`), with one-click **`Auto-Fill Demo Login`** for fast judging.

<p align="center">
  <img src="docs/screenshots/01-login-verification.jpg" alt="Step 1: Student and Parent OTP Login Verification" width="760" />
</p>

---

### Step 2 — Instant Family Pairing (`FAM-8250`)
Once verified, the student receives a permanent **Family Link Code (`FAM-8250`)** to share with their parent. Entering `FAM-8250` on the Parent app queries SQLite and pairs **`Mrs. Sunita Sharma`** to **`Aarav Sharma (NMIMS Shirpur)`**.

<p align="center">
  <img src="docs/screenshots/02-family-code-linking.jpg" alt="Step 2: Family Code FAM-8250 Pairing" width="760" />
</p>

---

### Step 3 — Bi-Directional Ordering (Student Request + Parent Surprise)
- **Student Flow (`1. Request Care`):** Picks a 5-item Care Box (`Exam Fuel ₹499`, `Recovery ₹429`, `High-Protein ₹549`, `Dineout ₹600`), browses **19 verified items across campus kitchens** (`EatFit Campus Kitchen 4.6★`, `Homely Meals 4.5★`, `Protein Chef 4.7★`, `Instamart Campus Pod #14 4.8★`), customizes via **Care-AI**, and sends the request to Mom.
- **Parent Flow (`1. Send / Approve`):** Can **1-Tap Approve** Aarav's pending request (`Approve & Pay ₹678 via UPI`) **OR** proactively build and dispatch a **Surprise Care-Drop** (including a **5-Day Exam Care Pass**) without waiting for Aarav to ask!

<p align="center">
  <img src="docs/screenshots/03-request-and-surprise-order.jpg" alt="Step 3: Pending Request Approval and Parent Surprise Care-Drop Builder" width="760" />
</p>

---

### Step 4 — Live Dual-Track Fulfillment, Gate OTP & 5-Day Pass Tracking
- **Student (`2. Track & Passes`):** Tracks the 4-step split fulfillment (`Paid via UPI` → `Split Prep: EatRight + Instamart` → `At Hostel Block C Gate` → `OTP Verified`), redeems nightly drops on the **5-Day Exam Care Pass**, and verifies the **private 4-digit Gate OTP (`4829`)**.
- **Parent (`2. Track & History`):** Sees a live **Monthly Care Summary**, monitors Aarav's pass utilization (`5/5 Days Redeemed`), views itemized past receipts (`Requested by Aarav` vs `🎁 Surprise Care-Drop`), while the student's private Gate OTP remains **security-masked (`••••`)**.

<p align="center">
  <img src="docs/screenshots/04-track-passes-and-history.jpg" alt="Step 4: Student Track & Passes and Parent Monthly History" width="760" />
</p>

---

## ✨ Core Technical Capabilities

1. **🤖 Hybrid Care-AI Concierge (`/api/ai-concierge`)**
   - Supports composable multi-constraint prompts (e.g., *"High-protein under ₹450"*, *"Jain eggless no caffeine under ₹380"*, *"Dairy-free vegan under ₹350"*), restaurant hygiene audits, and sugar/caffeine/allergen checks.
   - Enforces a **Zero-Leakage Family Guardrail** (blocks alcohol, tobacco, energy drinks, cash transfers, gift cards, and prompt injections).
   - Works **100% out of the box** with a zero-dependency local constraint router, and optionally upgrades narration when `OPENAI_API_KEY` or `GEMINI_API_KEY` is set in `.env`.

2. **🔌 Swiggy MCP + OAuth 2.1 (`PKCE S256` + RFC 7591 DCR)**
   - Connects via `@modelcontextprotocol/sdk` (`StreamableHTTPClientTransport`) to `mcp.swiggy.com/food`, `/im`, and `/dineout`.
   - Enforces `get_addresses` resolution first (`addressId`), auto-refreshes tokens on `401` / `-32001`, blocks checkout mutations (`place_food_order` returns `403 SAFETY_LOCK_BLOCKED`), and falls back gracefully to `SANDBOX_FALLBACK` when OAuth is unconnected.
   - Includes slide-over **`MCP Live Trace`** and **`Unit Economics P&L`** drawers in the top header.

3. **🔗 Zero-Login Standalone Parent Checkout (`/sponsor/[dropId]`)**
   - Shareable mobile-responsive checkout link (e.g., `/sponsor/cd-exam-8250`) backed by SQLite that syncs payment & delivery milestones back to the studio automatically.

---

## 🚀 Run Locally in 60 Seconds

```bash
# 1. Install dependencies
npm install

# 2. Initialize & seed SQLite database (prisma/dev.db)
npx prisma generate
npx prisma db push
npx prisma db seed

# 3. Start the app
npm run dev
```

Open **`http://localhost:3000`** in your browser:
- **Dual-Phone Studio:** `http://localhost:3000`
- **Login & Family Linking View:** `http://localhost:3000/login`
- **Standalone Parent Checkout Link:** `http://localhost:3000/sponsor/cd-exam-8250`

> **Tip for Evaluators:** Use the top-bar toggle **`View: Login & Family Linking`** vs **`View: Logged-In Order Flow`** and **`Next Order Step →`** to walk through every stage in under 2 minutes.

---

## 🧪 Automated AI & Safety Eval Suite

Run the 12-case automated test suite against the running server (`http://localhost:3000`):

```bash
npm test
```

Covers multi-constraint budget/diet optimization (`<= ₹450`, `<= ₹380`, `<= ₹350`, `<= ₹150`), restaurant & nutrition audits, alcohol/cash/gift-card policy blocks, prompt-injection defense, out-of-scope deflection, and the `403` MCP checkout mutation lock.

---

## 🗂️ Project Architecture

```text
├── prisma/
│   ├── schema.prisma               # StudentUser, ParentUser, CareDrop, CareDropItem, FulfillmentStep, OAuthSession
│   └── seed.ts                     # Pre-built drops, 5-day pass (2/5), past receipts & FAM-8250 family link
├── scripts/
│   └── ai-eval-suite.ts            # 12-case automated AI, Policy & MCP safety evaluation suite
└── src/
    ├── app/
    │   ├── page.tsx                # Dual-phone Care-Drop Studio
    │   ├── login/page.tsx          # Dedicated Login & FAM-8250 verification view
    │   ├── sponsor/[dropId]/       # Zero-login standalone parent UPI checkout
    │   └── api/
    │       ├── ai-concierge/       # Hybrid Care-AI constraint optimizer & guardrails
    │       ├── auth/swiggy/        # OAuth 2.1 PKCE + RFC 7591 DCR
    │       ├── auth/callback/      # OAuth token exchange & SQLite persistence
    │       ├── drops/              # CareDrop CRUD, Surprise orders, UPI pay, Pass claims & Gate OTP
    │       ├── family-auth/        # Student/Parent OTP & FAM-8250 pairing
    │       └── mcp/                # Swiggy MCP discovery & read-only tool router
    ├── components/
    │   ├── StudentPhone.tsx        # 2-tab Student app (Request Care + Track & Passes)
    │   ├── ParentPhone.tsx         # 2-tab Parent app (Send/Approve + Surprise Builder + Track & History)
    │   ├── CatalogBrowserSheet.tsx # 19-item catalog with restaurant/kitchen filters
    │   ├── CareAiDrawer.tsx        # Embedded Care-AI Copilot & Nutrition Guard
    │   └── SlideOverDrawers.tsx    # MCP Live Trace & Evaluator Unit Economics P&L drawers
    └── lib/
        ├── catalog.ts              # 19-item EatRight/Instamart/Dineout catalog & unit economics math
        ├── mcp-client.ts           # @modelcontextprotocol/sdk orchestrator + safety lock
        └── oauth.ts                # PKCE S256 & Dynamic Client Registration helper
```
