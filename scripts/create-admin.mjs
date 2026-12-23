import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derivedKey}`;
}

async function main() {
  const email = (process.argv[2] || process.env.ADMIN_SEED_EMAIL || "").trim().toLowerCase();
  const password = process.argv[3] || process.env.ADMIN_SEED_PASSWORD || "";
  const name = (process.argv[4] || process.env.ADMIN_SEED_NAME || "Firm Administrator").trim();

  if (!email || !password || password.length < 10) {
    console.error(
      "Usage: node scripts/create-admin.mjs <email> <password(min 10 chars)> [name]\n" +
        "Or set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in .env."
    );
    process.exit(1);
  }

  const passwordHash = hashPassword(password);

  // Enforce single administrator account: replace any existing admin if email differs, or update password.
  const existingAdmins = await prisma.adminUser.findMany();
  if (existingAdmins.length > 0) {
    const primary = existingAdmins[0];
    if (existingAdmins.length > 1) {
      await prisma.adminUser.deleteMany({
        where: { id: { not: primary.id } },
      });
    }
    const updated = await prisma.adminUser.update({
      where: { id: primary.id },
      data: { email, name, passwordHash },
    });
    console.log(`Updated single administrator account: ${updated.email}`);
  } else {
    const created = await prisma.adminUser.create({
      data: { email, name, passwordHash },
    });
    console.log(`Created single administrator account: ${created.email}`);
  }
}

main()
  .catch((err) => {
    console.error("Failed to create administrator:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
