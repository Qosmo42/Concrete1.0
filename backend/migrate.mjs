import { execFileSync } from 'node:child_process';

if (process.env.VERCEL_ENV === 'production') {
  const url = process.env.POSTGRES_URL_NON_POOLING;
  if (!url) throw new Error('POSTGRES_URL_NON_POOLING wajib diisi saat migrasi');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
