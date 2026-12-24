# Mission

## Why
Silk Road Kitchen loses money on busy evenings: some guests book and do not
come, and others wait up to 40 minutes for dishes that take an hour to cook.
The app lets guests book a table and pre-order slow dishes before they arrive,
so the kitchen can start on time, tables turn over, and fewer guests wait.

## What the app does
A mobile app where guests browse the menu, book a table, and pre-order their
dishes so the food is ready when they arrive. Guests see a confirmed booking,
their table, the pre-order total, and the time the kitchen will start cooking.
The first version is a guest-facing prototype: bookings are saved on the phone
and the kitchen call is mocked, so the restaurant does not receive bookings yet.
There are no staff screens and no payment.

## Who it serves
- **Guests** — families and visitors in Tashkent, especially on Friday and
  Saturday evenings. They want to see the menu with photos and clear prices in
  UZS, pick a date, time and party size, know for sure their table is booked,
  and pre-order slow dishes so they do not wait.
- **Kitchen staff (Malika, head chef)** — Malika needs each pre-order at least
  2 hours before the booking, with each dish and its quantity (not just a total
  price) and the time to start cooking. In the first version the kitchen call is
  mocked; there is no separate staff screen.
- **Manager/owner (Aziza and Dilshod)** — Aziza needs a simple app with big
  buttons, few steps and clear prices in UZS that works on Android and iPhone.
  Dilshod needs fewer empty tables from no-shows and fewer long waits. The first
  version has no separate manager screen; they check the guest flow and the
  saved booking list.

## Scope of the first version (MVP)
- Browse the menu with photos, prices in UZS and prep times, filtered by All,
  Plov and Salads.
- Open a dish to see its photo, description, price, prep time and choose a
  quantity.
- Book a table: pick a date (next 14 days), a 30-minute dinner slot
  (18:00–21:30, Asia/Tashkent) and 1–8 guests.
- Check availability and show the assigned table; if no table is free, suggest
  up to 3 nearby times (same date, then next date).
- Pre-order dishes with quantities, line items and a total; show "Ready by" and
  "Kitchen starts" (booking time minus the longest prep time).
- Enter name and phone, confirm the booking, and get a confirmation number such
  as `#SRK-1042` with the table and order summary.
- Allow a table-only booking with `Skip pre-order`; the confirmation shows
  `No pre-order`.
- My bookings: confirmed and past bookings, with `Cancel booking` for future
  confirmed bookings.
- Save bookings, the confirmation counter and the light/dark theme preference on
  the phone.
- Work on Android and iPhone, with light and dark themes and large,
  high-contrast controls.
- Use small Uzbek adras pattern strips as decoration on the Home hero card,
  Menu/Book a table section headers and the Booking confirmed screen; never
  behind body text or buttons.

## Not in the first version
- Online payment or deposits
- Accounts, login or saved customer profiles
- Backend server, database or real-time availability across devices
- Staff, kitchen or manager screens (kitchen calls are mocked)
- Push notifications, SMS or reminders
- Reviews, ratings or loyalty points
- Delivery or takeaway orders
- Multiple languages (English only in the MVP)
- Letting the guest choose a specific table
- Waitlist
- Maps, directions or analytics
- No-show tracking inside the app

## What success looks like
Dilshod will know the app works when, within 3 months:
- 40% of Friday and Saturday bookings are made through the app.
- At least half of those bookings include a pre-order.
- The no-show rate falls by 25% compared with the same period last year.
- A guest can complete a booking in under 2 minutes.
- The average wait for pre-ordered main dishes falls from 40 minutes to
  15 minutes.

These are the pilot targets once bookings reach the restaurant. In the MVP
prototype the team validates the full flow with test bookings; the restaurant
starts counting live app bookings when the booking is sent to it (next phase).
