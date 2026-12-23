# Phase 3 Plan — Book a Table & BookingService

## Task Group 1: Tables Data & Occupancy Seeds
1. Create `src/data/tables.ts` containing:
   - `TABLES` (6 restaurant tables: 2-seat, 4-seat, 6-seat, 8-seat)
   - `BOOKING_DATES` (`Thu, Dec 24`, `Fri, Dec 25`, `Sat, Dec 26`, `Sun, Dec 27`)
   - `BOOKING_TIMES` (`17:00`, `18:00`, `19:00`, `20:00`, `21:00`)
   - `SEEDED_OCCUPANCY` representing other guests' busy Friday/Saturday reservations (leaving Table #4 free on `Fri, Dec 25` at `19:00`, while filling `Fri, Dec 25` at `20:00` and `Sat, Dec 26` at `19:00` for 4+ guests so guests can experience alternative-time suggestions).

## Task Group 2: BookingService & Bookings Context
1. Create `src/services/bookingService.ts` following `docs/uml/sequence-diagram.png`:
   - `isTableFree(table, date, time, activeBookings): boolean`
   - `findFreeTable(date, time, guests, activeBookings): Table | null` (picks smallest fitting free table)
   - `suggestAlternativeTimes(date, currentTime, guests, activeBookings): string[]`
   - `notifyKitchen(booking): boolean` (simulated kitchen notification returning `true`)
   - `createBooking({ customer, table, date, time, guests, preOrderItems, notes }): Booking` (generates `#SRK-XXXX` confirmation number, sets status `'confirmed'`, computes `PreOrder` total and `kitchenStartTime`)
2. Create `src/context/BookingsContext.tsx` to store active bookings, expose `addBooking`, `cancelBooking`, and `getBookingById`, and provide combined restaurant occupancy (seeded + user bookings).
3. Wrap `src/app/_layout.tsx` in `<BookingsProvider>` and add routes for `pre-order` and `booking-confirmed`.

## Task Group 3: Book a Table Screen
1. Replace `src/app/book.tsx` matching `docs/wireframes/04-book-a-table.png`:
   - Step indicator ("Step 1 of 2")
   - Guest Name and Phone Number text inputs (matching `Customer` class)
   - Date selector chips (defaulting to `Fri, Dec 25`)
   - Time slot selector chips (`17:00`–`21:00`, defaulting to `19:00`)
   - Large `−` / `+` guest count stepper (1–8 guests, defaulting to 4)
   - Live availability card calling `BookingService.findFreeTable`:
     - Green card when available: `Table #4 (4 seats) is free!`
     - Amber card when full: `No table free for N guests at HH:MM` with tappable alternative time chips from `suggestAlternativeTimes`
   - Primary button (`>= 56px`): "Next: Pre-order dishes" -> navigates to `/pre-order` passing booking draft params (and `preselectDishId` if came from Dish Details)
   - Secondary button (`>= 56px`): "Confirm without pre-order" -> creates booking immediately and navigates to `/booking-confirmed`

## Task Group 4: Type Check & Verification
1. Run `npx tsc --noEmit` and verify zero errors.
