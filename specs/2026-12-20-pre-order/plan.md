# Phase 4 Plan — Pre-order & Booking Confirmed

## Task Group 1: Pre-order Screen
1. Replace `src/app/pre-order.tsx` matching `docs/wireframes/05-pre-order.png`:
   - Step indicator ("Step 2 of 2") and booking summary strip (`Fri, Dec 25 • 19:00 • 4 guests • Table #4`)
   - Chef Malika's 2-hour lead-time notice banner
   - Full list of `MENU_ITEMS` with dish thumbnail, name, UZS price, prep time in minutes, and large `−` / `+` quantity buttons (`>= 44x44px`)
   - Automatically initializes quantity `1` for `preselectDishId` if passed from Dish Details
   - Optional kitchen notes input (`PreOrder.notes`)
   - Live Pre-order Summary card showing:
     - Each selected dish with quantity and `OrderItem.subtotal()` in UZS
     - Total price in UZS (`PreOrder.total()`)
     - Computed kitchen start-cooking time (`PreOrder.kitchenStartTime()`, e.g., `18:00` for a 60-min plov at a `19:00` booking)
   - Large button (`>= 56px`): "Confirm booking & pre-order" (or "Confirm table only" when 0 dishes selected) calling `BookingService.createBooking`, saving via `BookingsContext.addBooking`, and replacing route with `/booking-confirmed?bookingId=<id>`

## Task Group 2: Booking Confirmed Screen
1. Upgrade `src/app/booking-confirmed.tsx` matching `docs/wireframes/06-booking-confirmed.png`:
   - Celebratory confirmation header and prominent confirmation reference badge (`#SRK-XXXX`)
   - Reservation details card: Customer name & phone, Date & Time, Guests & Table #, Status (`Confirmed`)
   - Pre-order kitchen ticket card (when pre-order exists): every dish & quantity with subtotals, optional notes, Total in UZS, and exact Kitchen Start Time ("Kitchen starts cooking at 18:00 — ready at 19:00")
   - Primary button (`>= 56px`): "View My Bookings" -> replaces route with `/(tabs)/bookings`
   - Secondary button (`>= 56px`): "Back to Home" -> replaces route with `/(tabs)`

## Task Group 3: Type Check & Verification
1. Run `npx tsc --noEmit` and verify zero errors.
