# Phase 4 Requirements — Pre-order & Booking Confirmed

## Scope
Implement dish selection with quantities, live UZS totals, kitchen start-time calculation (`docs/wireframes/05-pre-order.png`), and the complete confirmation receipt (`docs/wireframes/06-booking-confirmed.png`).

## Stakeholder Context
- **Malika (head chef)** needs pre-orders at least 2 hours before arrival and must see every dish and its quantity plus when to start cooking.
- **Guests** want certainty that their table and dishes are booked, with a clear confirmation number and exact UZS total.

## Decisions
- Use `computePreOrderTotal` and `computeKitchenStartTime` from `src/models/helpers.ts` so calculations match the UML `PreOrder` methods directly.
- Highlight selected dish rows with a Registan teal border so guests can easily see what they picked.
- Use `router.replace` to navigate to `/booking-confirmed` so pressing Back does not accidentally submit a duplicate booking.
