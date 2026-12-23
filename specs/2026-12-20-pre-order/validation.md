# Phase 4 Validation — Pre-order & Booking Confirmed

- [x] Pre-order screen shows the chosen date, time, guests, table #, and Malika's 2-hour notice.
- [x] Tapping `+` once on Tashkent Wedding Plov (65,000 UZS, 60 min) and twice on Achichuk Salad (20,000 UZS, 10 min) displays:
  - [x] `1× Tashkent Wedding Plov — 65,000 UZS`
  - [x] `2× Achichuk Salad — 40,000 UZS`
  - [x] `Total: 105,000 UZS`
  - [x] `Kitchen starts cooking at 18:00` (for a `19:00` booking)
- [x] Arriving from Dish Details pre-selects that dish with quantity `1`.
- [x] Tapping **Confirm booking & pre-order** creates the booking and shows the Booking Confirmed screen with `#SRK-XXXX`, status `Confirmed`, table #, dish quantities, UZS total, and kitchen start time.
- [x] Tapping **View My Bookings** navigates to the My Bookings tab; tapping **Back to Home** returns to Home.
- [x] `npx tsc --noEmit` exits with code 0 and zero errors.
