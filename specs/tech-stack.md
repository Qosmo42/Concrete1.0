# Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (strict mode) | Types catch mistakes early, and the agent writes better code with them |
| Framework | React Native with **Expo** (SDK 58) | One codebase for Android, iPhone (Aziza's requirement), and Web preview |
| Navigation | Expo Router (file-based `Tabs` + `Stack`) | Built into the Expo template; clean bottom tabs for `Home`, `Menu`, `My Bookings` and stack screens for booking flow and dish details |
| Data | Mock data in `src/data/` TypeScript files + `src/services/bookingService.ts` | Menu items (`MENU_ITEMS`), restaurant tables (`TABLES`), and initial busy Friday/Saturday reservations live locally in TypeScript without needing a backend server |
| Saving bookings | `@react-native-async-storage/async-storage` (wrapped in React Context) | Persists the guest's bookings on Android/iOS (and `localStorage` on web) across reloads so `My Bookings` survives app restarts |
| Styling | React Native `StyleSheet` + centralized theme in `src/constants/theme.ts` | Simple, zero-dependency styling with Silk Road warm palette: Deep Registan Teal (`#0F4C5C`), Saffron Gold (`#C26D1F`), Warm Cream (`#FAF6F0`), Surface White (`#FFFFFF`), Dark Ink (`#1C1917`); accessible typography (`18pt` button text, `>= 56px` button height, `>= 16pt` body text) designed for Aziza's parents |
| Images | Bundled local dish & restaurant JPGs in `assets/images/dishes/` via React Native `Image` | Reliable offline rendering with fast load times and no broken external image links |

## Data model
The data model in `src/models/` follows the UML class diagram in `docs/uml/class-diagram.png`:

- **`Customer`**: `name: string`, `phone: string`
- **`BookingStatus`**: `'requested' | 'confirmed' | 'cancelled'`
- **`Table`**: `number: number`, `seats: number`, `isFree(date, time, existingBookings): boolean`
- **`MenuItem`**: `id: string`, `name: string`, `category: MenuCategory`, `priceUZS: number`, `prepTimeMinutes: number`, `description: string`, `image: ImageSourcePropType`, `formattedPrice(): string`
- **`OrderItem`**: `menuItem: MenuItem`, `quantity: number`, `subtotal(): number`
- **`PreOrder`**: `items: OrderItem[]`, `submittedAt: string`, `notes: string`, `total(): number`, `kitchenStartTime(bookingTime: string): string`
- **`Booking`**: `id: string`, `confirmationNumber: string`, `customer: Customer`, `table: Table`, `date: string`, `time: string`, `guests: number`, `status: BookingStatus`, `preOrder?: PreOrder`, `confirm()`, `cancel()`
- **`BookingService`** (`src/services/bookingService.ts`): follows `docs/uml/sequence-diagram.png` with `findFreeTable(date, time, guests, existingBookings)`, `suggestAlternativeTimes(date, time, guests, existingBookings)`, and `createBooking(...)` (which creates the `Booking` and optional `PreOrder`, notifies the simulated `Kitchen`, and returns a confirmation number like `SRK-4821`).

## Running the app
- `npx expo start`, then scan the QR code with the Expo Go app,
  or press `w` to open the app in a web browser (`npx expo start --web`).
- `npx tsc --noEmit` must pass with zero errors before finishing any phase.

## What we are not using
- No backend server, REST API, or remote database in the first version
- No third-party UI component libraries (keep components simple React Native primitives for first-year readability)
- No payment SDKs or user authentication
- No Redux or external state libraries (plain React Context + AsyncStorage)
