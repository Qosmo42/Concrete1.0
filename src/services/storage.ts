import AsyncStorage from '@react-native-async-storage/async-storage';

import { FIRST_CONFIRMATION_NUMBER } from '@/constants/booking';
import type { ThemeMode } from '@/constants/theme';
import type { Booking } from '@/types/models';

const THEME_PREFERENCE_KEY = 'silk-road-kitchen.theme';
const BOOKINGS_KEY = 'silk-road-kitchen.bookings';
const NEXT_CONFIRMATION_NUMBER_KEY =
  'silk-road-kitchen.next-confirmation-number';

// ---- Theme preference ----------------------------------------------------

// Returns the saved theme, or null when there is no valid saved preference.
export async function loadThemePreference(): Promise<ThemeMode | null> {
  try {
    const savedValue = await AsyncStorage.getItem(THEME_PREFERENCE_KEY);

    if (savedValue === 'light' || savedValue === 'dark') {
      return savedValue;
    }

    return null;
  } catch {
    // A storage error means "no saved preference", not a crash.
    return null;
  }
}

export async function saveThemePreference(mode: ThemeMode): Promise<void> {
  try {
    await AsyncStorage.setItem(THEME_PREFERENCE_KEY, mode);
  } catch {
    // Ignore storage errors so saving a preference never crashes the app.
  }
}

// ---- Bookings ------------------------------------------------------------

function isBooking(value: unknown): value is Booking {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const booking = value as Partial<Booking>;

  return (
    typeof booking.id === 'string' &&
    typeof booking.confirmationNumber === 'string' &&
    typeof booking.date === 'string' &&
    typeof booking.time === 'string' &&
    typeof booking.guests === 'number' &&
    typeof booking.tableId === 'string' &&
    (booking.status === 'requested' ||
      booking.status === 'confirmed' ||
      booking.status === 'cancelled')
  );
}

// Loads all saved bookings. Bad or missing data returns an empty list.
export async function loadBookings(): Promise<Booking[]> {
  try {
    const savedValue = await AsyncStorage.getItem(BOOKINGS_KEY);

    if (savedValue === null) {
      return [];
    }

    const parsed: unknown = JSON.parse(savedValue);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isBooking);
  } catch {
    return [];
  }
}

export async function saveBookings(bookings: Booking[]): Promise<void> {
  try {
    await AsyncStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
  } catch {
    // Ignore storage errors so a failed write never crashes the app.
  }
}

// ---- Confirmation counter ------------------------------------------------

// The next confirmation number to use. Starts at 1042 (SRK-1042).
export async function loadNextConfirmationNumber(): Promise<number> {
  try {
    const savedValue = await AsyncStorage.getItem(NEXT_CONFIRMATION_NUMBER_KEY);
    const parsed = savedValue === null ? NaN : Number.parseInt(savedValue, 10);

    if (Number.isInteger(parsed) && parsed >= FIRST_CONFIRMATION_NUMBER) {
      return parsed;
    }

    return FIRST_CONFIRMATION_NUMBER;
  } catch {
    return FIRST_CONFIRMATION_NUMBER;
  }
}

export async function saveNextConfirmationNumber(
  nextNumber: number,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      NEXT_CONFIRMATION_NUMBER_KEY,
      String(nextNumber),
    );
  } catch {
    // Ignore storage errors so a failed write never crashes the app.
  }
}
