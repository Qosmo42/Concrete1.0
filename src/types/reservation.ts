export type BookingStatus = "confirmed" | "cancelled";

export type Reservation = {
  bookingId: string;
  guestName: string;
  email: string;
  phone: string;
  hotelId: string;
  roomId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  numberOfRooms: number;
  totalAmount: number;
  bookingStatus: BookingStatus;
  createdAt: string;
};
export type NewReservation = Omit<Reservation, "createdAt">;