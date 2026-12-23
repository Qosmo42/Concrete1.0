export function consumeOpenStudioIntent<T extends object>(state: T): T & { openStudio: false } {
  return { ...state, openStudio: false };
}

let pendingOpenStudioIntent = false;
let pendingAppNavigationIntent = false;

export function markAppNavigationIntent(): void {
  pendingAppNavigationIntent = true;
}

export function consumeAppNavigationIntent(): boolean {
  const wasPending = pendingAppNavigationIntent;
  pendingAppNavigationIntent = false;
  return wasPending;
}

export function isPendingSasPayReturnForUser(
  value: string | null,
  userId: string | undefined,
): boolean {
  if (!value || !userId) return false;
  try {
    const payment = JSON.parse(value) as Record<string, unknown>;
    return (
      payment.customerUid === userId &&
      typeof payment.paymentId === "string" &&
      payment.paymentId.trim().length > 0 &&
      typeof payment.confirmationToken === "string" &&
      payment.confirmationToken.trim().length > 0
    );
  } catch {
    return false;
  }
}

export function markOpenStudioIntent(): void {
  pendingOpenStudioIntent = true;
}

export function consumePendingOpenStudioIntent(): boolean {
  const wasPending = pendingOpenStudioIntent;
  pendingOpenStudioIntent = false;
  return wasPending;
}
