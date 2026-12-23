# Phase 1 Requirements — Home Screen & Tab Navigation

## Scope
Build the clean app foundation after removing the Expo template code, establish the bottom tab bar (`Home`, `Menu`, `My Bookings`), and build the **Home** screen matching `docs/wireframes/01-home.png`.

## Stakeholder Context
- **Aziza (manager)** wants an app her parents can use effortlessly: large buttons (`>= 56px` high, `18pt` font), high contrast, and minimal clutter.
- **Guests** immediately need to recognize the restaurant, see opening hours, and find "Book a table" and "View menu" without searching.

## Decisions
- Use Expo Router route group `src/app/(tabs)/` for the 3 persistent tab screens (`Home`, `Menu`, `My Bookings`) and top-level stack routes (`dish/[id]`, `book`, `pre-order`, `booking-confirmed`) so the tab bar appears only on the screens where it belongs (per Homework 13 wireframe rules).
- Bundle a local restaurant hero photograph in `assets/images/dishes/hero-restaurant.jpg` so the Home screen renders reliably offline on Expo Go and web.
- Keep `app.json` web output configured cleanly for both `npx expo start --web` and mobile Expo Go.

## Out of Scope (for Phase 1)
- Menu items and dish details (Phase 2)
- Table availability logic and booking form (Phase 3)
- Pre-order selection and booking confirmation (Phase 4)
- Persistent My Bookings list and cancellation (Phase 5)
