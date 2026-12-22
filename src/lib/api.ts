export function errorResponse(message: string, status: number, details?: unknown) {
  return Response.json(details ? { error: message, details } : { error: message }, { status });
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}