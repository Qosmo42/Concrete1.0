// Creates a web view user, or updates one (name, role, password) and reactivates it.
// Use it for the first admin; after that, admins can manage users in the web view.
//
//   npm run user:create -- --email admin@shop.com --name "Shop Admin" --role ADMIN
//
// The password is asked for interactively, or read from NEW_USER_PASSWORD.
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import { prisma } from '../src/db.js';
import { hashPassword, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '../src/auth/passwords.js';
import { revokeUserSessions } from '../src/auth/sessions.js';

const USAGE = 'Usage: npm run user:create -- --email <email> --name <name> [--role ADMIN|AGENT]';

function readArgs() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string', default: 'AGENT' },
    },
  });
  const email = values.email?.trim().toLowerCase();
  const name = values.name?.trim();
  const role = values.role.toUpperCase();

  if (!email || !name) throw new Error(USAGE);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Invalid email: ${email}`);
  if (!['ADMIN', 'AGENT'].includes(role)) throw new Error('--role must be ADMIN or AGENT');
  return { email, name, role };
}

/** Prompts without echoing what is typed. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    // Replace output only after the question is printed: hides the typed characters.
    rl._writeToOutput = () => {};
  });
}

async function readPassword() {
  let password = process.env.NEW_USER_PASSWORD;
  if (!password) {
    password = await askHidden('Password: ');
    if ((await askHidden('Repeat password: ')) !== password) throw new Error('Passwords do not match');
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new Error(`Password must be ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters`);
  }
  return password;
}

async function main() {
  const { email, name, role } = readArgs();
  const passwordHash = await hashPassword(await readPassword());

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name, role, passwordHash },
    update: { name, role, passwordHash, isActive: true },
  });
  if (existing) await revokeUserSessions(user.id);

  console.log(`${existing ? 'Updated' : 'Created'} ${user.role} ${user.email}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
