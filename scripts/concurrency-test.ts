// Fires several booking requests for the SAME room and dates at the same moment.
// Usage:  npm run test:concurrency
// Needs the dev server running on http://localhost:3000 and a seeded database.

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const HOTEL_ID = "pink-city-haveli-jaipur";
const ROOM_ID = "pink-city-haveli-jaipur-suite"; // the Family Suite has only 3 rooms
const CHECK_IN = "2028-03-10";
const CHECK_OUT = "2028-03-12";
const ATTEMPTS = 8;

async function book(n: number) {
  const response = await fetch(`${BASE_URL}/api/reservations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      guestName: `Test Guest ${n}`,
      email: `guest${n}@example.com`,
      phone: "+91 98765 43210",
      hotelId: HOTEL_ID,
      roomId: ROOM_ID,
      checkIn: CHECK_IN,
      checkOut: CHECK_OUT,
      guests: 2,
      numberOfRooms: 1,
    }),
  });
  const body = (await response.json()) as { bookingId?: string; error?: string };
  return { n, status: response.status, bookingId: body.bookingId, error: body.error };
}

async function main() {
  const before = await (
    await fetch(
      `${BASE_URL}/api/availability?hotelId=${HOTEL_ID}&roomId=${ROOM_ID}&checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`
    )
  ).json();
  console.log("Availability before:", before);

  const results = await Promise.all(Array.from({ length: ATTEMPTS }, (_, i) => book(i + 1)));
  results.forEach((r) => console.log(r));

  const created = results.filter((r) => r.status === 201).length;
  const rejected = results.filter((r) => r.status === 409).length;
  const other = results.length - created - rejected;

  const after = await (
    await fetch(
      `${BASE_URL}/api/availability?hotelId=${HOTEL_ID}&roomId=${ROOM_ID}&checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}`
    )
  ).json();
  console.log("Availability after:", after);
  console.log(`\nCreated: ${created}, rejected as full: ${rejected}, other: ${other}`);

  const expected = before.availableRooms as number;
  if (created === Math.min(expected, ATTEMPTS) && other === 0 && after.availableRooms === Math.max(expected - created, 0)) {
    console.log("PASS: no overbooking.");
  } else {
    console.log("FAIL: the result does not match the room inventory.");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});