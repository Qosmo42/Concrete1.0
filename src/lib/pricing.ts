export const TAX_RATE = 0.12;

export function calculateNights(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const msPerDay = 1000 * 60 * 60 * 24;
  const nights = Math.round((end.getTime() - start.getTime()) / msPerDay);
  return Number.isFinite(nights) && nights > 0 ? nights : 0;
}

export type PriceBreakdown = {
  nights: number;
  pricePerNight: number;
  rooms: number;
  subtotal: number;
  taxes: number;
  total: number;
};

export function calculatePrice(
  pricePerNight: number,
  nights: number,
  rooms: number
): PriceBreakdown {
  const subtotal = pricePerNight * nights * rooms;
  const taxes = Math.round(subtotal * TAX_RATE);
  return { nights, pricePerNight, rooms, subtotal, taxes, total: subtotal + taxes };
}