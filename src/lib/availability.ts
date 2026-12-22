// The overlap rule from the brief:
//   existingCheckIn < requestedCheckOut  AND  existingCheckOut > requestedCheckIn
// Dates are "YYYY-MM-DD" strings, so comparing them as strings is the same as
// comparing them as dates.
export function buildOverlapFilter(
  hotelId: string,
  roomId: string,
  checkIn: string,
  checkOut: string
) {
  return {
    hotelId,
    roomId,
    bookingStatus: "confirmed" as const, // cancelled reservations do not use up rooms
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn },
  };
}

export function sumRooms(reservations: { numberOfRooms: number }[]): number {
  return reservations.reduce((total, r) => total + r.numberOfRooms, 0);
}

export function remainingRooms(totalRooms: number, bookedRooms: number): number {
  return Math.max(totalRooms - bookedRooms, 0);
}