# Phase 1 Plan — Home Screen & Tab Navigation

## Task Group 1: Project Reset & Theme Foundation
1. Run `npm run reset-project` to remove the default Expo starter example code.
2. Create `src/constants/theme.ts` defining the Silk Road Kitchen palette (`#0F4C5C` Registan teal, `#C26D1F` saffron gold, `#FAF6F0` warm cream, `#FFFFFF` card surface, `#1C1917` dark ink, `#57534E` muted ink), spacing scale, border radii, and accessible button/font sizes (`minButtonHeight: 56`, `buttonFontSize: 18`).
3. Create reusable accessible button component `src/components/PrimaryButton.tsx` (`>= 56px` height, `18pt` bold label, primary and secondary variants).

## Task Group 2: Navigation Shell (Root Stack + Bottom Tabs)
1. Configure `src/app/_layout.tsx` with a root `<Stack>` hiding header on `(tabs)` and presenting booking/detail screens cleanly with clear back navigation.
2. Create `src/app/(tabs)/_layout.tsx` using Expo Router `<Tabs>` with three tabs matching `docs/wireframes/01-home.png`:
   - `index` -> **Home**
   - `menu` -> **Menu**
   - `bookings` -> **My Bookings**
3. Create clean placeholder screens for `src/app/(tabs)/menu.tsx` and `src/app/(tabs)/bookings.tsx` (to be completed in Phases 2 and 5) plus a placeholder route `src/app/book.tsx` so Home's "Book a table" button works right away.

## Task Group 3: Home Screen Implementation
1. Add the bundled restaurant hero photograph at `assets/images/dishes/hero-restaurant.jpg`.
2. Build `src/app/(tabs)/index.tsx` following `docs/wireframes/01-home.png`:
   - Header title "Silk Road Kitchen" and Tashkent location subtitle
   - Large rounded hero restaurant photograph
   - Opening hours badge: "Open daily 11:00–23:00"
   - Short friendly hospitality blurb explaining pre-ordering plov
   - Primary button: "Book a table" (`>= 56px` tall, `18pt` text) navigating to `/book`
   - Secondary button: "View menu" (`>= 56px` tall, `18pt` text) switching to the `Menu` tab

## Task Group 4: Type Check & Verification
1. Update `app.json` display name to `"Silk Road Kitchen"` and remove unused `reset-project` script from `package.json`.
2. Run `npx tsc --noEmit` and verify zero TypeScript errors.
