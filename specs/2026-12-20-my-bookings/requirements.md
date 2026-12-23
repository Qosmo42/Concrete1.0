# Phase 5 Requirements — My Bookings & Persistence

## Scope
Persist guest reservations on-device with AsyncStorage and build the complete **My Bookings** tab screen (`docs/wireframes/07-my-bookings.png`) with easy booking cancellation.

## Stakeholder Context
- **Dilshod (owner)** wants guests who cannot make it to cancel easily so their table opens back up for walk-ins or other families.
- **Guests** want their confirmed booking and pre-order receipt saved on their phone even after closing and reopening the app.
- **Aziza (manager)** wants clear status labels and a safeguard against accidental cancellation taps.

## Decisions
- Use an inline two-step confirmation bar ("Cancel this booking? Keep / Yes, cancel") instead of `Alert.alert` so the confirmation dialog behaves consistently across Android, iOS, and Web browsers.
- Cancelling a booking updates its status to `'cancelled'` (matching `Booking.cancel()` in `docs/uml/class-diagram.png`) rather than deleting history, and immediately frees its table slot in `BookingService`.
