export const BOOTSTRAPPED_ADMIN_EMAIL = 'guddetivishnuvardhanreddy2@gmail.com';

export type PortalMode = 'user' | 'admin';
export type UserRole = 'user' | 'admin';

export interface AuthSessionUser {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  photoURL: string;
  role: UserRole;
  isAdmin: boolean;
}

export function isBootstrappedAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean
): boolean {
  if (!emailVerified || !email) return false;
  return email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export function resolveEffectiveRole(params: {
  email: string | null | undefined;
  emailVerified: boolean;
  hasAdminRecord: boolean;
}): { role: UserRole; isAdmin: boolean } {
  const admin =
    isBootstrappedAdminEmail(params.email, params.emailVerified) ||
    (params.emailVerified && params.hasAdminRecord);

  return {
    role: admin ? 'admin' : 'user',
    isAdmin: admin,
  };
}

export function evaluatePortalEntry(
  selectedPortal: PortalMode,
  isAdmin: boolean
): { allowed: boolean; reason?: string } {
  if (selectedPortal === 'admin' && !isAdmin) {
    return {
      allowed: false,
      reason:
        'Your Google account currently has Student/User access. Administrator access requires an authorized admin account.',
    };
  }
  return { allowed: true };
}

export function sanitizeFirestoreDocId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function validateSnippetPayload(input: {
  title: string;
  code: string;
  overview: string;
}): string | null {
  const title = input.title.trim();
  const code = input.code;
  const overview = input.overview.trim();

  if (!title || title.length > 160) {
    return 'Snippet title must be between 1 and 160 characters.';
  }
  if (!code.trim() || code.length > 25000) {
    return 'Code must be non-empty and under 25,000 characters.';
  }
  if (!overview || overview.length > 4000) {
    return 'Program overview must be between 1 and 4,000 characters.';
  }
  return null;
}
