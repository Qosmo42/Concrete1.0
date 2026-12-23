# Phase 2 Requirements — Menu & Dish Details

## Scope
Implement the full domain data types from `docs/uml/class-diagram.png`, authentic Uzbek mock menu data with local dish photographs, the **Menu** tab screen (`docs/wireframes/02-menu.png`), and the **Dish details** stack screen (`docs/wireframes/03-dish-details.png`).

## Stakeholder Context
- **Guests** want to browse photos and clear prices in UZS before choosing what to pre-order.
- **Malika (head chef)** wants guests to see dish preparation times (especially 60 min for Tashkent Plov) so they understand why pre-ordering matters.
- **Aziza (manager)** wants readable prices, spacious cards, and simple navigation back to the menu.

## Decisions
- Prices are stored as integer `priceUZS` and formatted consistently as `65,000 UZS`.
- Dishes taking `>= 45` minutes display a gentle "Pre-order recommended" note on Dish Details.
- Tapping "Book & pre-order this dish" passes `preselectDishId` via URL query params to `/book`, ready to carry forward into Phase 4's Pre-order screen.
