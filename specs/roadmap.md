# Roadmap

Phases are small: each one is a slice of the app that can be built, checked
and merged on its own. Each phase follows `docs/wireframes/` and `docs/uml/`.

## Phase 1 — Home screen
- [x] Remove the example code of the Expo template (`npm run reset-project`)
- [x] Centralized theme (`src/constants/theme.ts`) with warm Silk Road palette and large accessible typography (buttons `>= 56px` tall, `18pt` text)
- [x] Bottom tab bar with `Home`, `Menu`, and `My Bookings`
- [x] Home screen as in `docs/wireframes/01-home.png`: restaurant name ("Silk Road Kitchen"), hero photo, opening hours (`Open daily 11:00–23:00`), "Book a table" and "View menu" buttons

## Phase 2 — Menu
- [x] Domain models (`src/models/types.ts`, `src/models/helpers.ts`) matching `docs/uml/class-diagram.png`
- [x] Mock menu data (`src/data/menu.ts`) with Uzbek dishes, bundled photos, categories, prices in UZS, and prep times in minutes
- [x] Menu screen (`docs/wireframes/02-menu.png`) grouped by category with category filter pills, dish photo, name, prep time, and UZS price
- [x] Dish details screen (`docs/wireframes/03-dish-details.png`) with large photo, category badge, price in UZS, prep time notice, description, and "Book & pre-order this dish" button

## Phase 3 — Book a table
- [x] Mock tables (`src/data/tables.ts`) and seeded busy weekend bookings so guests can see both available and full time slots
- [x] `BookingService` (`src/services/bookingService.ts`) matching `docs/uml/sequence-diagram.png`: `findFreeTable`, `suggestAlternativeTimes`, and `createBooking`
- [x] Book a table screen (`docs/wireframes/04-book-a-table.png`): guest name and phone, date selector, time selector, large `−` / `+` guest stepper, live availability banner, alternative time suggestions when no table is free, "Next: Pre-order dishes" and "Confirm without pre-order" buttons

## Phase 4 — Pre-order
- [x] Pre-order screen (`docs/wireframes/05-pre-order.png`): displays chosen slot and Malika's 2-hour lead-time notice, dish list with large `−` / `+` quantity controls, live item subtotals, total in UZS, and computed `kitchenStartTime`
- [x] Pre-selects a dish automatically when the guest arrived from Dish Details
- [x] Booking confirmed screen (`docs/wireframes/06-booking-confirmed.png`): displays confirmation number (`#SRK-XXXX`), date, time, guests, assigned table, status (`Confirmed`), pre-order dish quantities, UZS total, kitchen start time, and buttons to "View My Bookings" or "Back to Home"

## Phase 5 — My Bookings
- [x] Install and configure `@react-native-async-storage/async-storage` in `BookingsContext` so bookings persist across app restarts
- [x] My Bookings screen (`docs/wireframes/07-my-bookings.png`): lists all user bookings with status badges (`Confirmed`, `Requested`, `Cancelled`), table number, guest count, pre-order items with quantities, UZS total, and kitchen start time
- [x] "Cancel booking" action with confirmation that changes status to `Cancelled` (via `cancel()`) and immediately frees the table for future bookings
- [x] Empty state with a large "Book a table" button when no bookings exist

Later (not planned yet): online payment, reviews, loyalty points.
