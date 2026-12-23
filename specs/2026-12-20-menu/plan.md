# Phase 2 Plan — Menu & Dish Details

## Task Group 1: Domain Models Matching UML Class Diagram
1. Create `src/models/types.ts` defining `Customer`, `BookingStatus`, `Table`, `MenuCategory`, `MenuItem`, `OrderItem`, `PreOrder`, and `Booking` matching `docs/uml/class-diagram.png`.
2. Create `src/models/helpers.ts` implementing clean helper functions for:
   - `formatUZS(amount: number): string` (e.g., `65,000 UZS`)
   - `computeOrderItemSubtotal(item: OrderItem): number`
   - `computePreOrderTotal(items: OrderItem[]): number`
   - `computeKitchenStartTime(bookingTime: string, items: OrderItem[]): string`

## Task Group 2: Bundled Dish Photos & Mock Menu Data
1. Add optimized local Uzbek food photographs in `assets/images/dishes/`.
2. Create `src/data/menu.ts` with `MENU_CATEGORIES`, `MENU_ITEMS` (7 authentic dishes covering Plov & Mains, Salads, Soups, and Tea & Drinks), and `getMenuItemById(id: string)`.

## Task Group 3: Menu Screen & Dish Details Screen
1. Replace `src/app/(tabs)/menu.tsx` with the Menu screen matching `docs/wireframes/02-menu.png`:
   - Category filter pills (`All`, `Plov & Mains`, `Salads`, `Soups`, `Tea & Drinks`)
   - Dishes grouped under clear category headings
   - Large tappable cards showing photo, dish name, prep time in minutes, and UZS price
2. Create `src/app/dish/[id].tsx` matching `docs/wireframes/03-dish-details.png`:
   - Large dish photo, category badge, dish name, UZS price, prep time callout
   - Dish description
   - Large button (`>= 56px` tall, `18pt` text) "Book & pre-order this dish" navigating to `/book?preselectDishId=<id>`
3. Register `dish/[id]` in `src/app/_layout.tsx` with title `"Dish Details"`.

## Task Group 4: Type Check & Verification
1. Run `npx tsc --noEmit` and verify zero errors.
