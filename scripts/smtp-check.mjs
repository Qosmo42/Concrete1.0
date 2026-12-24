#!/usr/bin/env node
/**
 * SMTP check: tells you whether the SMTP settings in your .env actually work.
 * Needs no Supabase access. Uses the nodemailer already in this project.
 *
 *   node scripts/smtp-check.mjs                  -> logs in to the SMTP server (sends nothing)
 *   node scripts/smtp-check.mjs --to me@x.com    -> also sends one test email to that address
 *
 * Reads SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS from the environment or the .env file.
 * The password is never printed.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let nodemailer;
try { nodemailer = require('nodemailer'); } catch { console.error('nodemailer is not installed. Run: npm install'); process.exit(1); }

// minimal .env reader (no extra dependency); real environment variables win
const env = { ...process.env };
for (const file of ['.env.local', '.env']) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (env[m[1]] === undefined || env[m[1]] === '') env[m[1]] = v;
  }
}

const host = env.SMTP_HOST, port = parseInt(env.SMTP_PORT || '465', 10), user = env.SMTP_USER, pass = env.SMTP_PASS;
const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Missing in .env: ${missing.join(', ')}`);
  console.error('Ask your lead which variable names hold the SMTP settings; this script reads SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS.');
  process.exit(1);
}

const maskUser = user.replace(/^(.{2}).*(@.*)$/, '$1***$2');
const isGmail = /gmail\.com|googlemail\.com/i.test(host) || /@gmail\.com$/i.test(user);
console.log(`Server : ${host}:${port} (${port === 465 ? 'SSL/TLS' : 'STARTTLS'})`);
console.log(`User   : ${maskUser}`);
console.log(`Type   : ${isGmail ? 'GMAIL' : 'Own / hosted mail server (not Gmail)'}`);
if (isGmail) console.log('Note   : Gmail needs an App Password (2-Step Verification on), host smtp.gmail.com, port 465 or 587. Your normal Gmail password will be rejected.');

const transporter = nodemailer.createTransport({
  host, port, secure: port === 465, auth: { user, pass },
  connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
});

const explain = (e) => {
  const t = `${e.code ?? ''} ${e.responseCode ?? ''} ${e.message ?? ''}`;
  if (/EAUTH|535|534|Invalid login|authentication/i.test(t)) return 'LOGIN REJECTED: wrong user or password' + (isGmail ? ' (Gmail needs an App Password)' : '') + '.';
  if (/ENOTFOUND|EAI_AGAIN/i.test(t)) return 'HOST NOT FOUND: SMTP_HOST is wrong or you are offline.';
  if (/ECONNREFUSED/i.test(t)) return 'CONNECTION REFUSED: wrong port, or the server blocks it.';
  if (/ETIMEDOUT|ESOCKET|timeout/i.test(t) && /wrong version|ssl|tls/i.test(t)) return 'TLS MISMATCH: port 465 needs SSL; 587 uses STARTTLS.';
  if (/ETIMEDOUT|timeout/i.test(t)) return 'TIMEOUT: a firewall / office network may be blocking this SMTP port.';
  if (/wrong version number|ssl/i.test(t)) return 'TLS MISMATCH: port 465 needs SSL; 587 uses STARTTLS.';
  return `ERROR: ${e.message}`;
};

try {
  await transporter.verify();
  console.log('\nRESULT : OK. The server accepted the login. These credentials work.');
} catch (e) {
  console.error(`\nRESULT : FAILED. ${explain(e)}`);
  process.exit(2);
}

const toIdx = process.argv.indexOf('--to');
if (toIdx > -1) {
  const to = process.argv[toIdx + 1];
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { console.error('Give a valid address: --to you@example.com'); process.exit(1); }
  try {
    const info = await transporter.sendMail({ from: user, to, subject: 'SignuDoc SMTP test', text: 'If you can read this, the CRM SMTP settings work.' });
    console.log(`SENT   : test email accepted for ${to} (id ${info.messageId}). Check the inbox and the spam folder.`);
  } catch (e) {
    console.error(`SEND FAILED. ${explain(e)}`);
    process.exit(3);
  }
}
