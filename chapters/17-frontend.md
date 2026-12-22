# Chapter 17 — The Frontend

**Goal:** understand how the Next.js app is organised, how it streams tokens from the API, and how every part of
the screen maps to a component.

```
 Where we are:  [BROWSER: React components ─► lib/api.ts] ─HTTP─► FastAPI
```

## 17.1 Files

```
frontend/
├── package.json              dependencies: next, react, react-dom; dev: tailwindcss, typescript
├── next.config.mjs           Next.js settings (strict mode)
├── postcss.config.mjs        hooks Tailwind into the CSS build
├── tsconfig.json             TypeScript settings; "@/…" import alias
├── .env.local.example        NEXT_PUBLIC_API_URL=http://localhost:8000
├── app/
│   ├── layout.tsx            <html><body> shell, page title, global CSS
│   ├── page.tsx              the page: layout + state + polling
│   └── globals.css           @import "tailwindcss"
├── components/
│   ├── ChatPanel.tsx         message list, input, streaming, example prompts
│   ├── AssistantMessage.tsx  one AI answer: timeline (generations, tool cards, errors) + final text
│   ├── TokenStream.tsx       token chips coloured by probability + legend
│   ├── ModelInfoPanel.tsx    parameter count, architecture, breakdown, tools
│   ├── TrainingPanel.tsx     start/stop training, progress, metrics
│   ├── LossChart.tsx         tiny SVG line chart (no chart library)
│   └── SettingsPanel.tsx     temperature, top-k, max tokens, tool/token toggles
└── lib/
    ├── api.ts                every HTTP call, incl. the NDJSON stream reader
    └── types.ts              TypeScript shapes of all API data
```

## 17.2 Screen → component map

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ MiniLLM  · A Transformer language model trained from scratch…          API docs ↗   │ page.tsx header
├─────────────────────────┬────────────────────────────────────────────────────────────┤
│ ┌─ Model ─────────────┐ │                                     ┌─────────────────────┐│
│ │ 4.56M parameters    │ │                                     │ What is 20% off $150?││ ChatPanel
│ │ layers 4 heads 4 …  │ │ ModelInfoPanel                      └─────────────────────┘│ (user bubble)
│ │ pretrained: none    │ │  (AI) ▸ Inside the model · 0.15s                            │ AssistantMessage
│ └─────────────────────┘ │       ┌ Generation 1 · tool call ───────────────────────┐  │
│ ┌─ Training ──────────┐ │       │ [<|tool_call|>][{"][name][":"][calculate]…      │  │ TokenStream
│ │ ███████░░ 1400/2000 │ │       └─────────────────────────────────────────────────┘  │
│ │ train 0.08 val 0.21 │ │ Train-│ 🔧 Tool call  calculate_price        validated     │  │ tool_call card
│ │  ╲___  loss chart   │ │ ing   │ { "price": 150, "discount": 20 }                │  │
│ │ [Train from random] │ │ Panel │ 📦 Tool result → injected into the prompt       │  │ tool_result card
│ └─────────────────────┘ │       │ { "final_price": 120.0, … }                     │  │
│ ┌─ Generation ────────┐ │       │ Generation 2 · text  …                          │  │
│ │ temperature ──●──── │ │       └─────────────────────────────────────────────────┘  │
│ │ top-k       ●────── │ │       ┌────────────────────────────────────────────────┐   │
│ │ ☑ execute tools     │ │       │ With a 20.0% discount the price drops from …   │   │ final text
│ │ ☐ show tokens       │ │       └────────────────────────────────────────────────┘   │
│ └─────────────────────┘ │ SettingsPanel                                              │
│                         │ [ Ask about blockchain…                  ][Send][Clear]    │ input
└─────────────────────────┴────────────────────────────────────────────────────────────┘
```

## 17.3 Where the state lives

```
  page.tsx (Home)
   ├── info      : ModelInfo        ◄── GET /model-info       ┐ polled every 8 s,
   ├── status    : TrainingStatus   ◄── GET /training-status  ┘ every 1.5 s while training
   ├── offline   : boolean          (true if the API can't be reached)
   └── settings  : Settings         (temperature, top_k, max_new_tokens, use_tools, showTokens)
        │
        ├──► ModelInfoPanel (info)
        ├──► TrainingPanel  (status, onChange=refresh)
        ├──► SettingsPanel  (settings, setSettings)
        └──► ChatPanel      (settings, modelReady = info.loaded)
               └── turns : Turn[]   (its own state: the conversation)
```

Data flows **down** as props; changes flow **up** through callbacks (`onChange`, `setSettings`).

## 17.4 Streaming a reply

```
 send("What is 20% off $150?")
   │ 1. add the user turn + an empty assistant turn {status:"streaming", timeline:[]}
   │ 2. streamChat(messages, settings, onEvent)                       lib/api.ts
   │       fetch POST /chat/stream
   │       reader = res.body.getReader()
   │       loop: read bytes → decode → split on "\n" → JSON.parse(line) → onEvent(event)
   │ 3. onEvent → reduce(turn, event)                                 ChatPanel.tsx
   │       phase_start  → push {kind:"generation", tokens:[]}
   │       token        → append to the last generation
   │       tool_call    → push tool card
   │       tool_result  → push result card
   │       error        → push error card
   │       final        → set turn.content
   │       done         → status "done"
   │ 4. React re-renders after every event → tokens appear live
   ▼
```

`reduce()` is a pure function (old turn + event → new turn). React state must be replaced, not mutated, so
every case returns a *new* object.

**Only final texts are sent back as history**, never tool traces (Chapter 15.8).

## 17.5 Token chips

```
   colour = probability the model gave to the token it picked
   ┌────────┐ p ≥ 0.9  emerald    very sure
   ├────────┤ p ≥ 0.6  sky
   ├────────┤ p ≥ 0.3  amber
   ├────────┤ p < 0.3  rose       unsure: often where mistakes happen
   └────────┘ <|…|>    violet     special token
   spaces are shown as "·", hover shows the token ID and exact probability
```

Raising the temperature makes rose chips appear more often, which shows sampling in action.

## 17.6 The loss chart without a library

`LossChart.tsx` maps data to SVG coordinates by hand:

```
   x(step)  = left + step / maxStep × width
   y(loss)  = top + (1 − (loss − min) / (max − min)) × height
   path     = "M x0,y0 L x1,y1 L x2,y2 …"
   + dashed violet line at ln(V): the "random guess" level the curve starts from
```

## 17.7 Tooling notes

* **Tailwind v4** has no config file: `@import "tailwindcss"` in `globals.css` plus the PostCSS plugin.
* **TypeScript is pinned to 5.9.** TypeScript 7 was the newest release, but Next.js 16 expects 5.x.
* `"use client"` at the top of `page.tsx`, `ChatPanel.tsx` and `TrainingPanel.tsx`: they use state, effects and
  browser APIs, so they must run in the browser, not on the server.
* The API URL comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). The `NEXT_PUBLIC_` prefix is
  what makes it visible to browser code.

---

### Try it
```bash
cd frontend
npm install
npm run dev               # http://localhost:3000   (the API must be running on :8000)
npm run build             # production build + type check
```
Then:
1. Click "What is 20% off $150?" and expand "Inside the model".
2. Tick "show individual tokens". Ask again at temperature 0 and at 1.2.
3. Untick "execute tool calls" and ask again.

### Check yourself
1. Which component owns the conversation state? *(`ChatPanel`.)*
2. How does the UI receive tokens one by one? *(It reads the NDJSON stream line by line with `getReader()`.)*
3. Why must `reduce()` return a new object? *(React detects changes by identity; mutating in place wouldn't re-render.)*

**Next:** [Chapter 18 — Tests](18-tests.md)
