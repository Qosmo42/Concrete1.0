# Mission

## Why
Silk Road Kitchen loses money every busy evening: some guests book and do not
come, and others wait too long for dishes that take an hour to cook.
This app gives guests a simple, reliable way to reserve a real table with instant
confirmation and pre-order slow-cooked dishes like plov ahead of arrival, cutting
wait times from 40 minutes to near zero and helping the kitchen plan accurately.

## What the app does
A mobile app where guests browse the menu, book a table, and pre-order their
dishes so the food is ready when they arrive.

## Who it serves
- **Guests (families and older diners)** — Tashkent residents and visitors who
  want to view dish photos and prices in UZS, pick a date and time with large,
  easy-to-read controls, confirm a table, and pre-order food so it arrives promptly.
- **Kitchen staff (Malika, head chef)** — Need pre-orders submitted at least 2 hours
  before the booking time, showing every dish, its quantity, and the exact time
  the kitchen must start cooking.
- **Restaurant management (Dilshod, owner & Aziza, manager)** — Want fewer
  no-shows through clear booking confirmation and easy cancellation, and a friendly
  iOS + Android interface that Aziza's parents can navigate without help.

## Scope of the first version (MVP)
- Home screen with restaurant photo, opening hours (`11:00–23:00`), and large
  "Book a table" and "View menu" buttons, plus a 3-tab bar (`Home`, `Menu`, `My Bookings`).
- Browse the menu grouped by category with dish photos, prices in UZS, and
  preparation time in minutes.
- Dish details screen showing photo, category, UZS price, prep time, description,
  and a direct "Book & pre-order this dish" shortcut.
- Book a table screen where guests enter name and phone, pick date, time, and
  number of guests, see live table availability, and get alternative time
  suggestions when a slot is full.
- Pre-order screen where guests pick dishes and quantities, see subtotals, total
  price in UZS, kitchen start-cooking time, and the 2-hour lead-time notice.
- Booking confirmed screen showing confirmation reference number, table assignment,
  pre-order items, UZS total, and kitchen start time.
- My Bookings screen persisted locally on the device (`AsyncStorage`), showing
  confirmed and cancelled bookings with the option to cancel a booking and free
  its table.

## Not in the first version
- Online payment or deposits
- Backend server, cloud database, or SMS verification
- Separate kitchen tablet portal or staff login
- Delivery / takeaway ordering
- Guest reviews, ratings, or loyalty points

## What success looks like
- Average wait time for pre-ordered plov on Friday and Saturday evenings drops
  from 40 minutes to under 10 minutes after seating.
- At least 30% of Friday/Saturday dinner bookings include a pre-order submitted
  2+ hours ahead.
- First-time guests (including older family members) can complete a table booking
  with a pre-order in under 2 minutes with zero staff assistance.
- Easy self-service cancellation reduces unannounced no-show tables on peak nights
  by at least 25%.
