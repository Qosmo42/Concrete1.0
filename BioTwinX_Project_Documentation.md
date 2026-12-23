# BioTwinX — Project Architecture & Technical Documentation

## 1. Project Overview

**BioTwinX** is a client-side web application built with **Next.js 13 (App Router)**, **TypeScript**, and **Tailwind CSS**. It acts as a multimodal personal wellness companion that lets users track biological age indicators, voice-based stress/fatigue levels, and emotional journal reflections, and then visualize trends and actionable wellness advice in an interactive dashboard.

> **Privacy-First Local Architecture:** All user data (`userProfile`, `selfieEntries`, `voiceEntries`, `journalEntries`, and `wellnessAdvice`) is stored locally in the browser using Zustand's `persist` middleware (`localStorage`). There is no backend database or user account system.

---

## 2. Technology Stack & Packages Used

Configured in `package.json`:

| Category | Package / Tool | Version | Purpose in BioTwinX |
| --- | --- | --- | --- |
| Framework | `next` | `13.5.1` | App Router, routing, static export (`output: 'export'`) |
| UI Runtime | `react`, `react-dom` | `18.2.0` | Component rendering, hooks, refs, and client-side state |
| Language | `typescript` | `5.2.2` | Static type safety for state, entries, and component props |
| Styling | `tailwindcss`, `tailwindcss-animate`, `clsx`, `tailwind-merge` | `3.3.3` | Utility-first styling, responsive layout, animations, and `cn()` helper |
| UI Components | `@radix-ui/*` (`shadcn/ui`), `class-variance-authority` | `1.x` / `2.x` | Accessible Cards, Buttons, Tabs, Dialogs, Sheets, Progress bars, Sliders, Tooltips, Toasts |
| Icons | `lucide-react` | `0.446.0` | Vector icons across navigation, cards, and feature pages |
| Animations | `framer-motion` | `11.0.3` | Page fade-in, staggered card transitions, and mobile menu animations |
| State Management | `zustand` | `4.5.0` | Global store (`useBioTwinXStore`) with `persist` middleware |
| Data Visualization | `recharts` | `2.15.3` | Responsive line and bar charts on the Insights dashboard |
| Theming | `next-themes` | `0.3.0` | Light / Dark / System theme switching via `ThemeProvider` and `ModeToggle` |
| Dates & Validation | `date-fns`, `zod`, `react-hook-form` | `3.6.0` / `3.23.8` / `7.53.0` | Timestamp formatting (`yyyy-MM-dd HH:mm:ss`) and form/schema utilities |

---

## 3. Project Directory Structure

```text
biotwinx-main/
├── app/
│   ├── layout.tsx            # Root layout: Inter font, ThemeProvider, SiteHeader, SiteFooter, Toaster
│   ├── globals.css           # Tailwind base styles and CSS theme variables
│   ├── page.tsx              # Home page: hero section and 4 animated feature cards
│   ├── selfie/page.tsx       # Biological age estimation via webcam or image upload
│   ├── voice/page.tsx        # Voice recording & stress/fatigue analysis
│   ├── journal/page.tsx      # Emotional journaling & AI reflection
│   └── insights/page.tsx     # Analytics dashboard (Recharts) & wellness advice checklist
├── components/
│   ├── layout/
│   │   ├── site-header.tsx   # Sticky navbar, route links, Theme toggle, mobile Sheet drawer
│   │   └── site-footer.tsx   # Footer branding & links
│   ├── ui/                   # Reusable shadcn/ui primitives (Button, Card, Progress, Tabs, etc.)
│   ├── theme-provider.tsx    # Wrapper around next-themes
│   └── mode-toggle.tsx       # Dark/Light mode switcher button
├── lib/
│   ├── store.ts              # Zustand global state + localStorage persistence
│   ├── ai-utils.ts           # AI analysis functions (MVP mock implementations)
│   └── utils.ts              # Tailwind className helper (cn)
├── data/
│   └── mockData.ts           # Sample datasets (mockBioAgeData, mockStressData, mockEmotionData)
├── hooks/
│   └── use-toast.ts          # Toast notification hook
├── next.config.js            # Static export config (output: 'export', images.unoptimized: true)
└── package.json              # Scripts and dependencies
```

---

## 4. How the Application Works (Architecture & Data Flow)

### 4.1 Global Layout & Navigation
- `app/layout.tsx` wraps every route in `ThemeProvider`, rendering a persistent `SiteHeader` at the top, a centered `<main>` container, `SiteFooter` at the bottom, and `Toaster` for notifications.
- `SiteHeader` highlights the active route using `usePathname()` and switches to a slide-out `Sheet` drawer on mobile screens.

### 4.2 Central State Management (`lib/store.ts`)
`useBioTwinXStore` is a Zustand store wrapped in `persist(...)` managing five slices of state:
- `userProfile`: `name`, `birthdate`, `gender`, `height`, `weight`
- `selfieEntries`: `SelfieEntry[]` (`id`, `imageUrl`, `bioAge`, `chronologicalAge`, `createdAt`, `notes`)
- `voiceEntries`: `VoiceEntry[]` (`id`, `audioUrl`, `transcription`, `stressLevel`, `fatigueLevel`, `createdAt`, `notes`)
- `journalEntries`: `JournalEntry[]` (`id`, `text`, `emotionalState`, `createdAt`, `reflection`)
- `wellnessAdvice`: `WellnessAdvice[]` (`id`, `text`, `category`, `createdAt`, `completed`)

Each new entry is assigned a unique ID via `crypto.randomUUID()` and a formatted timestamp via `date-fns` (`format(new Date(), 'yyyy-MM-dd HH:mm:ss')`), then prepended to its array.

---

## 5. Feature-by-Feature Breakdown

### 5.1 Home (`app/page.tsx`)
- Renders the hero section and 4 animated feature cards (`framer-motion`) linking to `/selfie`, `/voice`, `/journal`, and `/insights`.

### 5.2 Selfie / Biological Age (`app/selfie/page.tsx`)
- Checks camera availability via `navigator.mediaDevices.getUserMedia`.
- Supports live webcam capture (rendered to `<video>` and captured via `<canvas>`) or local image file upload.
- Calls `analyzeFacialImage(imageData)` to compute `bioAge`, `confidence`, and facial feature scores (`wrinkles`, `skinTexture`, `pigmentation`, `eyeAreaHealth`, `facialSymmetry`).
- Persists the entry via `addSelfieEntry()`.

### 5.3 Voice Analysis (`app/voice/page.tsx`)
- Records microphone audio in the browser using the `MediaRecorder` API and collects chunks into an audio `Blob`.
- Creates a playable preview URL via `URL.createObjectURL()` and tracks recording duration with a timer.
- Calls `analyzeVoice(audioData)` to return `stressLevel` (`0–100`), `fatigueLevel` (`0–100`), `emotionalTone`, and `transcription`.
- Persists the entry via `addVoiceEntry()`.

### 5.4 Emotional Journal (`app/journal/page.tsx`)
- Provides a reflection editor for daily entries.
- Calls `analyzeJournalText(text)` to classify one of 8 emotional states (`happy`, `sad`, `anxious`, `calm`, `stressed`, `energetic`, `tired`, `neutral`), a sentiment score (`-1` to `1`), and a reflection message.
- Persists the entry via `addJournalEntry()`.

### 5.5 Wellness Insights (`app/insights/page.tsx`)
- Reads stored entries from `useBioTwinXStore`; if no user entries exist yet, falls back to sample datasets in `data/mockData.ts`.
- Renders interactive `Recharts` visualizations (`LineChart` and `BarChart` inside `ResponsiveContainer`) for biological age vs. chronological age, stress/fatigue trends, and emotion counts.
- Calls `generateWellnessAdvice()` to create 5 categorized action items (`nutrition`, `exercise`, `sleep`, `mental`, `social`) that users can check off via `toggleWellnessAdviceCompleted()`.

---

## 6. AI Processing Layer (`lib/ai-utils.ts`)

Currently, `lib/ai-utils.ts` implements simulated/mock AI functions (`analyzeFacialImage`, `analyzeVoice`, `analyzeJournalText`, and `generateWellnessAdvice`) using asynchronous delays (`setTimeout`) and randomized/template outputs. To connect real models (such as HuggingFace Inference API or LLM endpoints), these four functions can be replaced with `fetch()` API calls without changing any UI page code.

---

## 7. How to Run the Project Locally

**Prerequisites:** Node.js (v18+ or v20 LTS recommended) and npm.

```bash
# 1. Navigate to the project folder
cd biotwinx-main

# 2. Install dependencies
npm install

# 3. Start the development server (http://localhost:3000)
npm run dev

# 4. Build static production output (optional)
npm run build
```
