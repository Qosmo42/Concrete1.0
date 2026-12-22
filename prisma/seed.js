// Seeds the first admin from .env (USER_EMAIL, PASSWORD; optional USER_NAME).
// Runs after every `npm run db:migrate` / `npm run db:deploy`, so it is safe to repeat:
// - user missing  -> created as ADMIN
// - user exists   -> left as is (a password changed in the web view is not overwritten)
import 'dotenv/config';
import { prisma } from '../src/db.js';
import { hashPassword, PASSWORD_MIN_LENGTH } from '../src/auth/passwords.js';

async function main() {
  const email = process.env.USER_EMAIL?.trim().toLowerCase();
  const password = process.env.PASSWORD;
  const name = process.env.USER_NAME?.trim() || 'Admin';

  if (!email || !password) {
    console.log('[Seed] USER_EMAIL / PASSWORD not set in .env: no admin seeded');
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    console.log(`[Seed] Admin ${email} already exists: unchanged`);
    return;
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    console.warn(
      `[Seed] Warning: PASSWORD is shorter than ${PASSWORD_MIN_LENGTH} characters. ` +
        'Change it after logging in (POST /api/auth/password).'
    );
  }

  await prisma.user.create({
    data: { email, name, role: 'ADMIN', passwordHash: await hashPassword(password) },
  });
  console.log(`[Seed] Created admin ${email}`);
}

main()
  .catch((err) => {
    console.error('[Seed] Failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
