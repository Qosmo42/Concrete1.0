// Display formatting helpers for prices and guests.

// 45000 -> "45,000 UZS"
export function formatPrice(amount: number): string {
  const digits = String(Math.round(amount));
  let withCommas = '';

  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) {
      withCommas += ',';
    }
    withCommas += digits[index];
  }

  return `${withCommas} UZS`;
}

// 1 -> "1 guest", 4 -> "4 guests"
export function formatGuests(guests: number): string {
  return `${guests} ${guests === 1 ? 'guest' : 'guests'}`;
}

// Booking confirmation numbers are shown with a leading # (#SRK-1042).
export function formatConfirmationNumber(confirmationNumber: string): string {
  return `#${confirmationNumber}`;
}
