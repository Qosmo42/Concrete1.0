# Phase 3 Requirements — Book a Table & BookingService

## Scope
Implement table availability checking (`Table.isFree` and `BookingService.findFreeTable`), alternative time slot suggestions (`[no free table]` branch of `docs/uml/sequence-diagram.png`), booking creation, and the **Book a Table** screen (`docs/wireframes/04-book-a-table.png`).

## Stakeholder Context
- **Guests** want to pick a date, time, and party size easily and know for sure whether a table is free — and if not, immediately tap another available time.
- **Dilshod (owner)** wants real table capacity tracking so Friday and Saturday evenings are never double-booked.
- **Aziza (manager)** wants big stepper buttons and clear, high-contrast status boxes.

## Decisions
- Pre-fill friendly defaults (`Fri, Dec 25`, `19:00`, `4 guests`) aligned with the Homework 13 user flow scenario while allowing easy editing of every field.
- Require non-empty guest Name and Phone before proceeding so every `Booking` is linked to a valid `Customer`.
- Choose the smallest free table whose `seats >= guests` so large 8-seat family tables are preserved for bigger groups.
