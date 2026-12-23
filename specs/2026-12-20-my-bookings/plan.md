# Phase 5 Plan — My Bookings & Persistence

## Task Group 1: AsyncStorage Persistence
1. Install `@react-native-async-storage/async-storage` via `npx expo install` (approved in `specs/tech-stack.md`).
2. Upgrade `src/context/BookingsContext.tsx` to load saved bookings from AsyncStorage (`@silk_road_kitchen/bookings_v1`) on mount and persist every addition or cancellation back to storage.

## Task Group 2: My Bookings Screen
1. Replace `src/app/(tabs)/bookings.tsx` matching `docs/wireframes/07-my-bookings.png`:
   - Empty state showing a warm welcome message and a large "Book a table" button (`>= 56px`)
   - Booking cards listing:
     - Date, time, and confirmation reference (`#SRK-XXXX`)
     - High-contrast status badge (`Confirmed`, `Requested`, or `Cancelled`)
     - Party size, assigned table number, and customer name
     - Pre-order breakdown (every dish with quantity, optional notes, total in UZS, and kitchen start time) or "Table reservation only (no pre-order)"
     - Large "Cancel booking" button on non-cancelled bookings with an accessible inline confirmation prompt ("Keep booking" / "Yes, cancel") that works cleanly on iOS, Android, and Web
   - "+ Book another table" button at the bottom of the list

## Task Group 3: Type Check & Verification
1. Run `npx tsc --noEmit` and verify zero errors.
