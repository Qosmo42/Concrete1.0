import {
  DINNER_SLOTS,
  PRE_ORDER_CUTOFF_MINUTES,
  RESERVATION_MINUTES,
} from '@/constants/booking';
import { MENU_ITEMS } from '@/data/menu';
import { TABLES } from '@/data/tables';
import type {
  Booking,
  Customer,
  MenuItem,
  OrderItem,
  Table,
} from '@/types/models';
import {
  addDays,
  addMinutesToTime,
  getBookingStartDate,
  timeToMinutes,
} from '@/utils/date';

export type TimeSuggestion = {
  date: string;
  time: string;
};

export type CreateBookingInput = {
  confirmationNumber: string;
  date: string;
  time: string;
  guests: number;
  tableId: string;
  customer: Customer;
  items: OrderItem[];
  notes: string;
};

// ---- Availability --------------------------------------------------------

// A table is free when it seats the whole party and no confirmed booking for
// that table overlaps [time, time + 2 hours) on the same date.
export function isTableFree(
  table: Table,
  date: string,
  time: string,
  guests: number,
  bookings: Booking[],
): boolean {
  if (table.seats < guests) {
    return false;
  }

  const newStart = timeToMinutes(time);
  const newEnd = newStart + RESERVATION_MINUTES;

  return !bookings.some((booking) => {
    if (booking.status !== 'confirmed') {
      return false;
    }

    if (booking.tableId !== table.id || booking.date !== date) {
      return false;
    }

    const existingStart = timeToMinutes(booking.time);
    const existingEnd = existingStart + RESERVATION_MINUTES;

    return existingStart < newEnd && newStart < existingEnd;
  });
}

// Returns the smallest free table that fits the guests, or null if none.
export function findFreeTable(
  date: string,
  time: string,
  guests: number,
  bookings: Booking[],
  tables: Table[] = TABLES,
): Table | null {
  const freeTables = tables
    .filter((table) => isTableFree(table, date, time, guests, bookings))
    .sort((a, b) => a.seats - b.seats || a.number - b.number);

  return freeTables[0] ?? null;
}

// Up to 3 nearby free slots: first on the same date, then on the next date.
export function findNearbySlots(
  date: string,
  time: string,
  guests: number,
  bookings: Booking[],
  tables: Table[] = TABLES,
): TimeSuggestion[] {
  const suggestions: TimeSuggestion[] = [];
  const requestedMinutes = timeToMinutes(time);

  function sortByCloseness(slots: string[]): string[] {
    return [...slots].sort(
      (a, b) =>
        Math.abs(timeToMinutes(a) - requestedMinutes) -
        Math.abs(timeToMinutes(b) - requestedMinutes),
    );
  }

  const sameDateSlots = sortByCloseness(
    DINNER_SLOTS.filter(
      (slot) =>
        slot !== time &&
        findFreeTable(date, slot, guests, bookings, tables) !== null,
    ),
  );

  for (const slot of sameDateSlots) {
    if (suggestions.length < 3) {
      suggestions.push({ date, time: slot });
    }
  }

  if (suggestions.length < 3) {
    const nextDate = addDays(date, 1);
    const nextDateSlots = sortByCloseness(
      DINNER_SLOTS.filter(
        (slot) =>
          findFreeTable(nextDate, slot, guests, bookings, tables) !== null,
      ),
    );

    for (const slot of nextDateSlots) {
      if (suggestions.length < 3) {
        suggestions.push({ date: nextDate, time: slot });
      }
    }
  }

  return suggestions;
}

// ---- Prices and kitchen timing -------------------------------------------

export function findMenuItem(
  menuItemId: string,
  menu: MenuItem[] = MENU_ITEMS,
): MenuItem | undefined {
  return menu.find((item) => item.id === menuItemId);
}

// Sum of every line item in UZS.
export function subtotal(
  items: OrderItem[],
  menu: MenuItem[] = MENU_ITEMS,
): number {
  return items.reduce((sum, item) => {
    const menuItem = menu.find((entry) => entry.id === item.menuItemId);

    if (menuItem === undefined || item.quantity < 1) {
      return sum;
    }

    return sum + menuItem.price * item.quantity;
  }, 0);
}

// No fees or taxes are added in the MVP, so total equals subtotal.
export function total(
  items: OrderItem[],
  menu: MenuItem[] = MENU_ITEMS,
): number {
  return subtotal(items, menu);
}

// Kitchen start = booking time minus the longest prep time in the pre-order.
export function startCookingTime(
  bookingTime: string,
  items: OrderItem[],
  menu: MenuItem[] = MENU_ITEMS,
): string {
  let longestPrepTime = 0;

  for (const item of items) {
    if (item.quantity < 1) {
      continue;
    }

    const menuItem = menu.find((entry) => entry.id === item.menuItemId);

    if (menuItem !== undefined && menuItem.prepTime > longestPrepTime) {
      longestPrepTime = menuItem.prepTime;
    }
  }

  return addMinutesToTime(bookingTime, -longestPrepTime);
}

// Pre-orders close 2 hours before the booking time (Asia/Tashkent).
export function isPreOrderAllowed(
  date: string,
  time: string,
  now: Date = new Date(),
): boolean {
  const bookingStart = getBookingStartDate(date, time).getTime();
  const cutoffMs = PRE_ORDER_CUTOFF_MINUTES * 60 * 1000;

  return bookingStart - now.getTime() >= cutoffMs;
}

// ---- Confirmation and creation -------------------------------------------

// Formats the confirmation number for the next counter value.
// The counter starts at 1042, so nextConfirmationNumber(1042) is "SRK-1042".
export function nextConfirmationNumber(counter: number): string {
  return `SRK-${counter}`;
}

// Creates a confirmed booking. An empty item list means a table-only booking
// (no preOrder). The confirmation number is passed in so the caller can save
// the bumped counter next to the booking.
export function createBookingAndPreOrder(
  input: CreateBookingInput,
): Booking {
  const items = input.items
    .filter((item) => item.quantity > 0)
    .map((item) => ({ ...item }));

  const booking: Booking = {
    id: `booking-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
    confirmationNumber: input.confirmationNumber,
    date: input.date,
    time: input.time,
    guests: input.guests,
    status: 'confirmed',
    customer: {
      name: input.customer.name.trim(),
      phone: input.customer.phone.trim(),
    },
    tableId: input.tableId,
    createdAt: new Date().toISOString(),
  };

  if (items.length > 0) {
    booking.preOrder = {
      notes: input.notes.trim(),
      items,
    };
  }

  return booking;
}
