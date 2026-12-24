# Roadmap

Phases are small: each one is a slice of the app that can be built, checked and
merged on its own. Work on one phase at a time, on its own branch
(`phase-N-short-name`), with one spec folder. Create the spec folder
`specs/YYYY-MM-DD-<feature>/` with `plan.md`, `requirements.md` and
`validation.md` when the phase starts; do not create all folders up front and do
not code before those three files are approved. This constitution update is on
`main`; phase work starts on its own branch.

## Phase 1 — Home screen and theme foundation
- [ ] Remove the example code of the Expo template (`npm run reset-project`)
- [ ] Install the two new dependencies with
      `npx expo install @react-native-async-storage/async-storage react-native-svg`
- [ ] Add centralized light/dark theme tokens in `src/constants/theme.ts`
      (colors, spacing, type sizes, touch targets)
- [ ] Follow the system color scheme by default, with a simple Light/Dark toggle
      on Home; save the choice in AsyncStorage
- [ ] Build the reusable `AdrasPatternStrip` component with `react-native-svg`;
      it reads the active palette's `adras` colors
- [ ] Tab bar with Home, Menu and Bookings (tab label `Bookings`)
- [ ] Home screen (defined in the starter roadmap): restaurant name, local
      placeholder photo, opening hours 11:00–23:00, `Book a table` and
      `View menu` buttons; no address or phone
- [ ] Use `AdrasPatternStrip` on the Home hero card edge only; no pattern behind
      text or buttons
- [ ] Manual check: toggle Light/Dark on Home, both palettes are readable,
      `npx tsc --noEmit` passes

## Phase 2 — Menu data and list
- [ ] `MenuItem` type and mock data in `src/data/menu.ts`: Tashkent Plov
      (45,000 UZS, 60 min), Achichuk Salad (15,000 UZS, 10 min), plus 2–4 more
      dishes in `Plov` and `Salads`
- [ ] Local placeholder images with `expo-image` (dish name on a calm colored
      block)
- [ ] Menu screen with All, Plov and Salads filters; `All` is a filter, not a
      category
- [ ] Dish cards: photo, name, price in UZS, prep time and `View`
- [ ] Bottom `Pre-order (n)` button: `n` = number of line items; before a
      booking draft exists, show `Book a table to pre-order`
- [ ] Use `AdrasPatternStrip` as the section header divider
- [ ] Manual check: filters show the right dishes; prices and prep times match
      the mock data; `npx tsc --noEmit` passes

## Phase 3 — Dish details
- [ ] Route `/menu/[id]` with Back and a `Dish details` title
- [ ] Big photo, name, price, prep time and description
- [ ] Quantity stepper and `Add to pre-order`
- [ ] Add or update the dish in the booking draft; the `Pre-order (n)` count
      updates
- [ ] If there is no booking draft, show a clear `Book a table first` message;
      Phase 4 replaces this with a redirect to the form and keeps the selected
      dish
- [ ] Manual check: add 1 Plov and 2 Salads to a draft; the draft has 2 line
      items and the right quantities; the `Book a table first` message appears
      when there is no booking draft; `npx tsc --noEmit` passes

## Phase 4 — Book a table form
- [ ] Book a table screen with Date chips (next 14 days), Time slots
      (18:00–21:30 every 30 minutes, Asia/Tashkent) and a Guests stepper (1–8)
- [ ] `Check availability` button (Phase 5 wires it to availability)
- [ ] Wire the Menu `Book a table to pre-order` and Dish details
      `Add to pre-order` actions to this form; keep the selected dish
- [ ] Validate date, time and guests; larger parties see a message that the app
      supports up to 8 guests
- [ ] Use `AdrasPatternStrip` as the section header divider
- [ ] Manual check: pick a date, time and guests; invalid states show clear
      messages; `npx tsc --noEmit` passes

## Phase 5 — Availability and suggest other times
- [ ] `Table` type and mock data in `src/data/tables.ts`: 8 tables with seats
      2, 2, 4, 4, 4, 6, 6, 8
- [ ] `findFreeTable(date, time, guests)` and `isTableFree` in
      `src/services/booking-service.ts`: `seats >= guests`, no `confirmed`
      booking overlaps `[time, time + 2 hours)`, smallest suitable table
- [ ] Include bookings saved on the phone in the availability check
- [ ] Found: show a `Table #5 is free` card with `Continue to menu`
- [ ] Not found: show up to 3 inline nearby suggestions on the same date, then
      the next date; `pick new time` returns to the form with the new slot
- [ ] Manual check: with a test booking for Table #5 at 19:00, 19:00 does not
      return Table #5; a nearby slot is suggested; `npx tsc --noEmit` passes

## Phase 6 — Pre-order cart and totals
- [ ] Pre-order screen with the booking summary
      (`Fri, Dec 18 · 19:00 · 4 guests`)
- [ ] Wire the Menu `Pre-order (n)` button to this screen once a booking draft
      exists
- [ ] Line items with name, quantity stepper and line total in UZS
- [ ] `+ Add more dishes` returns to Menu
- [ ] Total in UZS; `Ready by` = booking time; `Kitchen starts` = booking time −
      the longest prep time
- [ ] Optional one-line `Notes for the kitchen` input
- [ ] Manual check: 1 Plov + 2 Salads = 75,000 UZS and kitchen starts 18:00 for
      a 19:00 booking; `npx tsc --noEmit` passes

## Phase 7 — Customer details and confirm booking
- [ ] Name and phone inputs: name required; phone required with at least
      9 digits, allow spaces and `+998`
- [ ] `Confirm booking` validates and calls `createBookingAndPreOrder()`; the
      new `Booking` has status `confirmed`
- [ ] `Skip pre-order` button for a table-only booking; the confirmation shows
      `No pre-order`
- [ ] Apply the 2-hour pre-order cutoff: if the booking is less than 2 hours
      away, allow the table booking but disable pre-order with a clear message
- [ ] Generate the next sequential confirmation number from `SRK-1042`, using
      the counter saved in AsyncStorage
- [ ] Mock `sendPreOrder(preOrder)` and `acknowledge()` in
      `src/services/kitchen.ts`; no staff screen
- [ ] Save the booking and the counter in AsyncStorage
- [ ] Manual check: confirm a booking, reload the app and the booking is still
      there; skip a booking and the saved booking has no pre-order;
      `npx tsc --noEmit` passes

## Phase 8 — Booking confirmed
- [ ] Booking confirmed screen with a check icon, `#SRK-1042`,
      date/time/guests, `Table #5`, item summary and total, `Kitchen starts`, or
      `No pre-order`
- [ ] `View my bookings` and `Back to Home` buttons; reset the booking draft
      when leaving
- [ ] Use `AdrasPatternStrip` as the accent band; no pattern behind text or
      buttons
- [ ] Manual check: confirmation matches the Pre-order screen; a skipped
      pre-order shows `No pre-order`; both buttons go to the right screens;
      `npx tsc --noEmit` passes

## Phase 9 — My bookings list
- [ ] Load saved bookings from AsyncStorage when the screen gets focus
- [ ] Screen title `My bookings`
- [ ] Show `Confirmed` and `Past` cards; `Past` is derived from date/time, not
      stored
- [ ] Show date/time/guests, table, confirmation number, item summary and total
- [ ] Empty state with a `Book a table` button
- [ ] Manual check: a future confirmed booking appears as Confirmed; a past test
      booking appears as Past; `npx tsc --noEmit` passes

## Phase 10 — Cancel booking, polish and checks
- [ ] `Cancel booking` on future confirmed bookings only; ask "Are you sure?"
      first
- [ ] Set status `cancelled`, free the table immediately, and keep the record
- [ ] Cancelled bookings show a `Cancelled` badge and no cancel button; past
      bookings cannot be cancelled
- [ ] Polish: large touch targets, accessibility labels, high contrast in both
      themes, clear error/empty states, currency and date formatting
- [ ] Full manual flow on Android and iPhone in Expo Go: Home → Book a table →
      availability → Menu → Dish details → Pre-order → Confirm booking →
      Booking confirmed → My bookings → Cancel
- [ ] `npx tsc --noEmit` passes
- [ ] Update the specs or docs if the code and spec disagree

Later (not planned yet): online payment and deposits, accounts/login, backend
and real-time availability, staff/kitchen/manager screens, push/SMS reminders,
reviews, loyalty points, delivery/takeaway, multi-language (Russian/Uzbek),
guest table selection, waitlist, maps, analytics, no-show tracking.
