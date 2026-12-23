import { maxItems } from './limits'

export function nextQuantity(count: number) {
  return Math.min(count + 1, maxItems)
}
