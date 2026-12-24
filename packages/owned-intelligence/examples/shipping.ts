// Bounded shipping-rate function (cents): 7 cents per item + 25 cents base handling fee.
export function shipping(items: number): number {
  return items * 7 + 25;
}
