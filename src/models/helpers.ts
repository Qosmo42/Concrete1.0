import { MenuItem, OrderItem } from '@/models/types';

/**
 * Formats an integer amount in Uzbek Som, e.g. 65000 -> "65,000 UZS".
 * Matches MenuItem.formattedPrice(): String from the UML class diagram.
 */
export function formatUZS(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} UZS`;
}

/**
 * Computes subtotal for one OrderItem (quantity * menuItem.priceUZS).
 * Matches OrderItem.subtotal(): int from the UML class diagram.
 */
export function computeOrderItemSubtotal(
  item: OrderItem,
  menuLookup: (id: string) => MenuItem | undefined
): number {
  const dish = menuLookup(item.menuItemId);
  if (!dish) return 0;
  return dish.priceUZS * item.quantity;
}

/**
 * Computes total price in UZS for a list of OrderItems.
 * Matches PreOrder.total(): int from the UML class diagram.
 */
export function computePreOrderTotal(
  items: OrderItem[],
  menuLookup: (id: string) => MenuItem | undefined
): number {
  return items.reduce(
    (sum, item) => sum + computeOrderItemSubtotal(item, menuLookup),
    0
  );
}

/**
 * Computes the time when the kitchen must start cooking so every dish
 * is ready right at bookingTime (e.g., "19:00" - 60 min plov = "18:00").
 * Matches PreOrder.kitchenStartTime(): Time from the UML class diagram.
 */
export function computeKitchenStartTime(
  bookingTime: string,
  items: OrderItem[],
  menuLookup: (id: string) => MenuItem | undefined
): string {
  const [hoursStr, minsStr] = bookingTime.split(':');
  const bookingMinutes = Number(hoursStr) * 60 + Number(minsStr);

  const longestPrep = items.reduce((maxPrep, item) => {
    const dish = menuLookup(item.menuItemId);
    if (!dish) return maxPrep;
    return Math.max(maxPrep, dish.prepTimeMinutes);
  }, 0);

  const startMinutes = Math.max(0, bookingMinutes - longestPrep);
  const startH = Math.floor(startMinutes / 60);
  const startM = startMinutes % 60;
  return `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
}
