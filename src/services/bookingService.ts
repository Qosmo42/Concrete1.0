import { getMenuItemById } from '@/data/menu';
import {
  BOOKING_TIMES,
  OccupiedSlot,
  SEEDED_OCCUPANCY,
  TABLES,
} from '@/data/tables';
import {
  computeKitchenStartTime,
  computePreOrderTotal,
} from '@/models/helpers';
import {
  Booking,
  Customer,
  OrderItem,
  PreOrder,
  Table,
} from '@/models/types';

/**
 * Builds the combined list of occupied table slots from seeded restaurant
 * bookings plus the guest's own active (non-cancelled) bookings.
 */
function getOccupiedSlots(userBookings: Booking[]): OccupiedSlot[] {
  const userSlots: OccupiedSlot[] = userBookings
    .filter((b) => b.status !== 'cancelled')
    .map((b) => ({
      tableNumber: b.tableNumber,
      date: b.date,
      time: b.time,
    }));

  return [...SEEDED_OCCUPANCY, ...userSlots];
}

/**
 * Checks whether a specific table is free at (date, time).
 * Matches Table.isFree(date, time): bool in the UML diagrams.
 */
export function isTableFree(
  table: Table,
  date: string,
  time: string,
  userBookings: Booking[]
): boolean {
  const occupied = getOccupiedSlots(userBookings);
  return !occupied.some(
    (slot) =>
      slot.tableNumber === table.number &&
      slot.date === date &&
      slot.time === time
  );
}

/**
 * Finds the smallest available table with enough seats for `guests`.
 * Matches BookingService.findFreeTable(date, time, guests) in the sequence diagram.
 */
export function findFreeTable(
  date: string,
  time: string,
  guests: number,
  userBookings: Booking[]
): Table | null {
  const candidates = TABLES.filter((t) => t.seats >= guests).sort(
    (a, b) => a.seats - b.seats
  );

  for (const table of candidates) {
    if (isTableFree(table, date, time, userBookings)) {
      return table;
    }
  }
  return null;
}

/**
 * Suggests alternative free times on the same date when the chosen slot is full.
 * Matches the [no free table] branch of the UML sequence diagram.
 */
export function suggestAlternativeTimes(
  date: string,
  currentTime: string,
  guests: number,
  userBookings: Booking[]
): string[] {
  return BOOKING_TIMES.filter(
    (t) => t !== currentTime && findFreeTable(date, t, guests, userBookings) !== null
  );
}

/**
 * Simulates sending a pre-order ticket to Chef Malika's kitchen.
 * Matches Kitchen.receivePreOrder(preOrder, kitchenStartTime): bool.
 */
export function notifyKitchen(booking: Booking): boolean {
  if (!booking.preOrder) {
    return true;
  }
  return booking.preOrder.items.length > 0;
}

function generateConfirmationNumber(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `SRK-${digits}`;
}

export interface CreateBookingInput {
  customer: Customer;
  table: Table;
  date: string;
  time: string;
  guests: number;
  preOrderItems?: OrderItem[];
  notes?: string;
}

/**
 * Creates and confirms a Booking (with optional PreOrder) and notifies the kitchen.
 * Matches BookingService.createBooking(...) in the UML sequence diagram.
 */
export function createBooking(input: CreateBookingInput): Booking {
  const nowIso = new Date().toISOString();
  const validItems = (input.preOrderItems ?? []).filter(
    (item) => item.quantity > 0
  );

  let preOrder: PreOrder | undefined;
  if (validItems.length > 0) {
    preOrder = {
      items: validItems,
      submittedAt: nowIso,
      notes: input.notes?.trim() ?? '',
      totalUZS: computePreOrderTotal(validItems, getMenuItemById),
      kitchenStartTime: computeKitchenStartTime(
        input.time,
        validItems,
        getMenuItemById
      ),
    };
  }

  const booking: Booking = {
    id: `bk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    confirmationNumber: generateConfirmationNumber(),
    customer: {
      name: input.customer.name.trim(),
      phone: input.customer.phone.trim(),
    },
    tableNumber: input.table.number,
    tableSeats: input.table.seats,
    date: input.date,
    time: input.time,
    guests: input.guests,
    status: 'confirmed',
    preOrder,
    createdAt: nowIso,
  };

  notifyKitchen(booking);
  return booking;
}
