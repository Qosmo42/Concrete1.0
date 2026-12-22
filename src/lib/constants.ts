export const PLATFORM_ADMIN_EMAIL = 'vivekchoudhary5606@gmail.com';

export function isPlatformAdminUser(
  user: { role?: string; email?: string } | null | undefined
): boolean {
  return Boolean(
    user &&
      user.role === 'super_admin' &&
      (user.email || '').trim().toLowerCase() === PLATFORM_ADMIN_EMAIL
  );
}
