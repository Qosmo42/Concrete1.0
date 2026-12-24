# Requirements — Phase 1: Home screen and theme foundation

## Context

- Source of truth: `specs/mission.md`, `specs/tech-stack.md`, and Phase 1 of
  `specs/roadmap.md`.
- Design references: `docs/wireframes/` and `docs/uml/`. Follow their visual and
  structural intent; the detailed scope and decisions below are the approved
  contract for this phase.
- This phase removes the Expo example app and builds the foundation later phases
  depend on: shared light/dark theme tokens, a saved theme preference, the
  reusable adras pattern strip, the three-tab shell, and the Home screen.
- The app is a guest-facing prototype: no backend, no login, no payment, and no
  staff screens. The only new dependencies allowed are
  `@react-native-async-storage/async-storage` and `react-native-svg`.

## Scope

### In scope

- Reset the Expo template and remove unused template leftovers.
- Install the two approved dependencies with `npx expo install`.
- Central light/dark theme tokens in `src/constants/theme.ts`.
- Theme preference persistence in `src/services/storage.ts`.
- Theme context in `src/context/theme-context.tsx`: follows the system color
  scheme by default, with a Light/Dark toggle on Home saved to AsyncStorage.
- Reusable `AdrasPatternStrip` component built with `react-native-svg`.
- Tab bar with Home, Menu and Bookings (tab label `Bookings`).
- Simple themed placeholder screens for Menu and Bookings.
- Home screen with restaurant name, local placeholder photo, opening hours
  `Open daily 11:00–23:00`, a Light/Dark toggle, and the buttons `Book a table`
  and `View menu`.

### Out of scope (later phases)

- Menu data/list and filters (Phase 2), dish details (Phase 3).
- Booking form, availability and nearby suggestions (Phases 4–5).
- Pre-order cart, totals and kitchen timing (Phase 6).
- Customer details, confirmation and confirmation screen (Phases 7–8).
- My bookings list, cancellation, and final polish (Phases 9–10).
- Any address or phone number on Home.
- Adras patterns on other screens or behind body text/buttons.
- Any new icon library, backend, accounts, payments, or extra languages.

## Decisions

| Decision | Choice |
|---|---|
| Reset behavior | Run `npm run reset-project` and choose delete (`n`); remove leftover `scripts/reset-project.js`, the `reset-project` npm script, and unused template assets. |
| New dependencies | Only `@react-native-async-storage/async-storage` and `react-native-svg`. `expo-image` is already in `package.json`. |
| Theme default | Follow the system color scheme (`useColorScheme`). If the system value is unavailable, use light. |
| Theme toggle | Strictly Light/Dark; no `System` option. Selecting a mode saves `'light'` or `'dark'` and overrides the system from then on. |
| Startup flash | Hold app rendering (splash or a simple themed loading view) until the saved preference has loaded. |
| Theme sharing | React context in `src/context/theme-context.tsx`; no state library. |
| Theme storage | `src/services/storage.ts` now holds theme load/save functions; later phases add booking functions there. |
| Tab icons | Label-only tabs in Phase 1; no new icon library. |
| Placeholder photo | A calm colored placeholder block with the restaurant name, shown with `expo-image`; local only, no remote URLs. |
| Styling | React Native `StyleSheet` + tokens from `src/constants/theme.ts`; no hardcoded colors in screens/components. |

## Theme tokens (`src/constants/theme.ts`)

Both palettes use the same token names so screens never need conditional colors.

### Colors

| Token | Light (beige & milk) | Dark (black, gray & burgundy) |
|---|---|---|
| `background` | `#FAF6EE` | `#111113` |
| `surface` | `#EAE0CE` | `#1F2024` |
| `border` | `#D6C7B0` | `#34363D` |
| `primaryButton` | `#4E3929` | `#7B1E2E` |
| `primaryButtonText` | `#FAF6EE` | `#F2EFEA` |
| `accent` | `#4E3929` | `#D47886` |
| `text` | `#2E2219` | `#F2EFEA` |
| `textMuted` | `#5C4A3A` | `#A8A8B0` |
| `success` | `#2E7D32` | `#4CAF50` |
| `danger` | `#B3261E` | `#EF5350` |
| `adras` | `['#FAF6EE', '#EAE0CE', '#C7B293', '#8E755A']` | `['#111113', '#2B2D33', '#5A5D66', '#7B1E2E', '#4A111B']` |

### Spacing, radius, type and touch targets

- `spacing`: `4, 8, 12, 16, 24, 32` (named scale, e.g. `xs`–`xxl`).
- `radius`: `8, 12, 16`.
- `typography`: body `18`, button `20`, heading `28`, large heading `32`.
- `touchTarget`: `56`.

All tokens are plain TypeScript objects and types. No classes.

## Theme behavior

- `src/services/storage.ts` exposes typed AsyncStorage helpers for loading and
  saving the theme preference (`'light' | 'dark'`). Use one stable AsyncStorage
  key for the preference. A missing, unreadable or invalid value means "no saved
  preference" and the app follows the system. Storage errors must not crash the
  app.
- `src/context/theme-context.tsx` exports `ThemeProvider` and a `useTheme` hook.
  It provides the active palette (`colors`), active `mode`, and a way to set the
  mode (`setTheme('light' | 'dark')`).
- On first launch with no saved preference, the active mode is the system color
  scheme. Once the guest taps Light or Dark, the choice is saved immediately and
  used on later launches even if the system scheme differs.
- While loading the saved preference, show a simple themed loading view or keep
  the splash screen visible so the app does not flash the wrong theme.
- The root layout wraps the app in `ThemeProvider`, sets the root background to
  the active `background`, and matches the status bar style to the theme.

## AdrasPatternStrip (`src/components/adras-pattern-strip.tsx`)

- Built with `react-native-svg`.
- A small horizontal strip of repeating diamond motifs that fills the available
  width and cycles through the active palette's `adras` colors. It must work with
  both the 4-color light palette and the 5-color dark palette.
- Accepts optional `height` (small default, e.g. `16`) and `style` props; updates
  when the active theme changes.
- Decorative only: hidden from accessibility (`accessible={false}`,
  `importantForAccessibility="no"`, and hidden from iOS accessibility) and not
  interactive.
- In Phase 1 it is used only on the top edge of the Home hero card. Never place
  it behind body text or buttons.

## Navigation and screens

### Tabs

- Expo Router tabs with three destinations in this order: Home (`index`), Menu,
  and Bookings. Home is the initial screen.
- Tab labels: `Home`, `Menu`, `Bookings`.
- Label-only tabs; no icon library is added.
- Tab bar uses theme tokens: `surface` background, `border` top border, `accent`
  for the active tab, `textMuted` for inactive tabs. Touch targets are at least
  56 high.
- `Menu` and `Bookings` are simple themed placeholder screens (title plus a short
  coming-soon message) until Phases 2 and 9.

### Home (`src/app/(tabs)/index.tsx`)

- Safe-area aware and scrollable if content overflows small screens.
- Shows the restaurant name `Silk Road Kitchen`.
- Hero card with `AdrasPatternStrip` along its top edge only.
- Local placeholder photo: a calm colored placeholder block showing the
  restaurant name, rendered with `expo-image`. No remote URLs.
- Opening hours text: `Open daily 11:00–23:00`.
- No address and no phone number.
- `Book a table` primary button navigates to the Bookings tab placeholder.
- `View menu` secondary button navigates to the Menu tab placeholder.
- A `ThemeToggle` component on Home: a simple two-option Light/Dark control with
  clear active state, calling `setTheme`. Each option has a touch target of at
  least 56×56 and accessible label/selected state.
- Buttons use `primaryButton`/`primaryButtonText` tokens for the primary action
  and readable theme tokens for the secondary action; all interactive targets
  are at least 56×56.

## Accessibility and formatting

- High contrast in both themes; targets: body text at least 4.5:1 and large
  text/controls at least 3:1 (WCAG AA).
- Body text 18, button text 20, headings 28–32.
- Interactive elements have visible labels, accessible roles, and (where
  relevant) selected/disabled state. The pattern strip is invisible to screen
  readers.
- Keep code simple enough for a first-year student to read. Use plain types,
  functions, and React context rather than classes.

## Proposed file map

- `src/constants/theme.ts` — palettes and spacing/radius/type/touch tokens.
- `src/services/storage.ts` — theme preference load/save with AsyncStorage.
- `src/context/theme-context.tsx` — `ThemeProvider`, `useTheme`.
- `src/components/adras-pattern-strip.tsx` — SVG pattern strip.
- `src/components/theme-toggle.tsx` — Light/Dark control.
- `src/app/_layout.tsx` — root providers and navigation.
- `src/app/(tabs)/_layout.tsx` — themed tab bar.
- `src/app/(tabs)/index.tsx` — Home screen.
- `src/app/(tabs)/menu.tsx` — Menu placeholder.
- `src/app/(tabs)/bookings.tsx` — Bookings placeholder.

## Validation reference

See `validation.md` for the static, visual, persistence, accessibility and
device checks required before this phase can be merged. If the code and this
spec disagree, raise it and update the spec as well as the code.
