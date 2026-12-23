# Phase 3 Validation — Book a Table & BookingService

- [x] Book a Table screen displays Name, Phone, Date chips, Time chips, and large `−` / `+` guest stepper.
- [x] Choosing `Fri, Dec 25`, `19:00`, `4 guests` shows an available 4-seat table (`Table #4`).
- [x] Choosing a busy slot (`Fri, Dec 25`, `20:00`, `4 guests`) displays a "No table free" message with tappable alternative times (`17:00`, `18:00`, `19:00`, `21:00`).
- [x] Tapping a suggested alternative time updates the selected time and displays the newly found table.
- [x] Attempting to continue with empty Name or Phone displays a clear validation message.
- [x] Tapping **Next: Pre-order dishes** navigates to `/pre-order` with slot and customer parameters.
- [x] Tapping **Confirm without pre-order** creates a confirmed booking and navigates to `/booking-confirmed`.
- [x] `npx tsc --noEmit` exits with code 0 and zero errors.
