import type { Room } from "@/types/hotel";

export type ReservationFormValues = {
  guestName: string;
  email: string;
  phone: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  numberOfRooms: number;
};

export type FormErrors = Partial<Record<keyof ReservationFormValues, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function todayString(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

export function validateReservation(
  values: ReservationFormValues,
  room: Room,
  today: string = todayString()
): FormErrors {
  const errors: FormErrors = {};

  if (values.guestName.trim().length < 2) {
    errors.guestName = "Please enter the guest's full name.";
  }
  if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }
  const phoneDigits = values.phone.replace(/[\s\-+()]/g, "");
  if (!/^\d{10,15}$/.test(phoneDigits)) {
    errors.phone = "Enter a phone number with 10 to 15 digits.";
  }

  if (!values.checkIn) {
    errors.checkIn = "Select a check-in date.";
  } else if (values.checkIn < today) {
    errors.checkIn = "Check-in cannot be in the past.";
  }
  if (!values.checkOut) {
    errors.checkOut = "Select a check-out date.";
  } else if (values.checkIn && values.checkOut <= values.checkIn) {
    errors.checkOut = "Check-out must be after check-in.";
  }

  const rooms = values.numberOfRooms;
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > room.totalRooms) {
    errors.numberOfRooms = `Choose between 1 and ${room.totalRooms} rooms.`;
  }
  const maxGuests = room.capacity * Math.max(rooms, 1);
  if (!Number.isInteger(values.guests) || values.guests < 1 || values.guests > maxGuests) {
    errors.guests = `This selection fits 1 to ${maxGuests} guests.`;
  }

  return errors;
}