import type { PreOrder } from '@/types/models';

// Mock kitchen calls for the MVP prototype. The kitchen does not receive real
// orders yet and there is no staff screen; these calls always succeed.

export async function sendPreOrder(preOrder: PreOrder): Promise<boolean> {
  return preOrder.items.length > 0;
}

export async function acknowledge(): Promise<void> {
  // Pretends the kitchen acknowledged the ticket. Real delivery arrives in a
  // later phase.
}
