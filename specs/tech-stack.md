# Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript | Types catch mistakes early, and the agent writes better code with them |
| Framework | React Native with **Expo** | One codebase for Android and iPhone (Aziza's requirement) |
| Navigation | Expo Router (file-based, tabs) | Comes with the default Expo template |
| Data | Mock data in TypeScript files, no server yet | Menu items live in `src/data/menu.ts`; tables live in `src/data/tables.ts`. Menu data is static; table availability is checked against those tables plus bookings saved on the phone. |
| Saving bookings | `@react-native-async-storage/async-storage` | Bookings, the confirmation counter and the light/dark theme preference survive app restarts. No server in the MVP. |
| Styling | React Native `StyleSheet` + centralized theme tokens | Light and dark palettes, large type and high contrast for Aziza's parents. |
| Theme | System color scheme + a Light/Dark toggle on Home | Follows the phone by default; the guest's choice is saved with AsyncStorage. |
| Adras accents | `react-native-svg` | One reusable `AdrasPatternStrip` component with colors from the active palette. |
| Images | `expo-image` | Local placeholder photos; no `ImageBackground` (deprecated in Expo SDK 58). |

Only new dependencies in the MVP: `@react-native-async-storage/async-storage`
and `react-native-svg`. Phase 1 installs them with `npx expo install`.

## Theme tokens
All colors live in `src/constants/theme.ts`. Both palettes use the same token
names, so screens switch theme without conditional colors.

| Token | Light (beige & milk) | Dark (black, gray & burgundy) | Use |
|---|---|---|---|
| `background` | `#FAF6EE` | `#111113` | Screen background |
| `surface` | `#EAE0CE` | `#1F2024` | Cards, inputs, tab bar |
| `border` | `#D6C7B0` | `#34363D` | Borders and dividers |
| `primaryButton` | `#4E3929` | `#7B1E2E` | Primary buttons |
| `primaryButtonText` | `#FAF6EE` | `#F2EFEA` | Text on primary buttons |
| `accent` | `#4E3929` | `#D47886` | Active tab and accent text |
| `text` | `#2E2219` | `#F2EFEA` | Main text |
| `textMuted` | `#5C4A3A` | `#A8A8B0` | Secondary text |
| `success` | `#2E7D32` | `#4CAF50` | Confirmed and success |
| `danger` | `#B3261E` | `#EF5350` | Errors and cancel |
| `adras` | `['#FAF6EE', '#EAE0CE', '#C7B293', '#8E755A']` | `['#111113', '#2B2D33', '#5A5D66', '#7B1E2E', '#4A111B']` | `AdrasPatternStrip` motif colors |

Rules:
- Body text 18, button text 20, headings 28–32. Touch targets at least 56×56.
- Keep high contrast in both themes; do not put text on a pattern.
- The Home screen has a simple Light/Dark toggle. The choice is saved in
  AsyncStorage; otherwise the app follows the system color scheme.
- `AdrasPatternStrip` uses `react-native-svg` and reads the `adras` colors from
  the active palette. It cycles through those colors, so the light and dark
  palettes can have different numbers of motif colors.
- Use small strips only: Home hero card edge, Menu/Book a table section header
  divider, and Booking confirmed accent band. Never place patterns behind body
  text or buttons.
- Avoid `ImageBackground` (deprecated in Expo SDK 58). Use `expo-image` or
  `Image` with `StyleSheet.absoluteFill` if a raster background is needed.

## Data model
The data model follows the class diagram in `docs/uml/`. Use plain TypeScript
types and helper functions, not classes, so the data is easy to keep in React
state and AsyncStorage. (`ImageSourcePropType` comes from `react-native`.)

```ts
type BookingStatus = 'requested' | 'confirmed' | 'cancelled';

type Customer = {
  name: string;
  phone: string;
};

type Table = {
  id: string;
  number: number;
  seats: number;
};

type MenuItem = {
  id: string;
  name: string;
  category: 'Plov' | 'Salads';
  description: string;
  price: number; // UZS
  prepTime: number; // minutes
  image: ImageSourcePropType;
  isAvailable: boolean;
};

type OrderItem = {
  id: string;
  menuItemId: string;
  quantity: number;
};

type PreOrder = {
  notes: string;
  items: OrderItem[];
};

type Booking = {
  id: string;
  confirmationNumber: string; // "SRK-1042"
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  guests: number;
  status: BookingStatus;
  customer: Customer;
  tableId: string;
  preOrder?: PreOrder;
  createdAt: string; // ISO timestamp
};
```

How the class diagram maps to the code:

| Class diagram | In the app |
|---|---|
| `Customer` 1 → 0..* `Booking` | `customer` is embedded in each `Booking`; there is no separate customer list and no login. |
| `Booking` 0..* → 1 `Table` | `Booking.tableId` points to a `Table` in `src/data/tables.ts`. |
| `Booking` 1 → 0..1 `PreOrder` | `Booking.preOrder?` is optional. `Skip pre-order` leaves it undefined. |
| `PreOrder` 1 → 1..* `OrderItem` | `PreOrder.items` holds the line items. |
| `OrderItem` 0..* → 1 `MenuItem` | `OrderItem.menuItemId` points to an item in `src/data/menu.ts`. |
| `BookingStatus` | `'requested' \| 'confirmed' \| 'cancelled'`. The MVP creates bookings as `confirmed` immediately; `requested` is kept for the diagram but is not shown. |

Service modules (plain functions, following the sequence diagram):
- `src/services/booking-service.ts` — `isTableFree`, `findFreeTable`,
  `subtotal`, `total`, `startCookingTime`, `createBookingAndPreOrder`,
  `nextConfirmationNumber`.
- `src/services/kitchen.ts` — `sendPreOrder` and `acknowledge`, mocked to
  succeed; no staff screen in the MVP.
- `src/services/storage.ts` — load/save bookings, the confirmation counter and
  the theme preference with AsyncStorage.

Business rules:
- Dates are `YYYY-MM-DD` and times are `HH:mm` strings in restaurant local time
  (Asia/Tashkent). Do not convert time zones in the MVP.
- Booking dates: next 14 days. Dinner slots: 18:00–21:30 every 30 minutes.
  Guests: 1–8; larger parties see a message that the app supports up to 8
  guests.
- A table is free when `seats >= guests` and no `confirmed` booking overlaps
  `[time, time + 2 hours)`. Assign the smallest free table that fits.
- Pre-orders close 2 hours before the booking. Kitchen start = booking time −
  the longest `prepTime` in the pre-order; ready by = booking time.
- If a guest books less than 2 hours ahead, allow the table booking but disable
  pre-order with a clear message.
- Confirmation numbers are sequential from `SRK-1042` and stored with the
  bookings.
- `Past` is derived from the booking date/time, not stored. Cancelled bookings
  stay visible with a `Cancelled` badge.

Formatting and validation:
- Prices: `45,000 UZS` (comma thousands).
- Dates: `Fri, Dec 18` (no year). Times: 24-hour `19:00`.
- Name required. Phone required with at least 9 digits; allow spaces and
  `+998`.
- Show clear inline error messages.

## Running the app
- `npx expo start`, then scan the QR code with the Expo Go app,
  or press `w` to open the app in a web browser.
- Android and iPhone are the targets; the web version is a development preview
  only.
- `npx tsc --noEmit` must pass before a phase is done.
- Each feature folder has a manual validation checklist in `validation.md`.

## What we are not using
- No backend server or database in the first version
- No Redux or Zustand; use React state/context
- No NativeWind or Tamagui; use React Native `StyleSheet`
- No payment SDK, authentication, push/SMS, maps or analytics
- No date-picker library; use custom date chips and time-slot buttons
- No automated test library; use manual validation and `npx tsc --noEmit`
- No real-time availability across devices
- No staff app
- No `ImageBackground` (deprecated in Expo SDK 58); use `expo-image` or `Image`
  with `StyleSheet.absoluteFill` if needed
- No multi-language support (English only in the MVP)
