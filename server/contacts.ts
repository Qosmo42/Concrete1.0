import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ContactItem } from '../src/types';
import { APP_MODE } from './config';

const CONTACTS_FILE = path.resolve(process.cwd(), 'contacts.json');
let contacts: ContactItem[] = [];

export function loadContacts(): void {
  try {
    if (fs.existsSync(CONTACTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONTACTS_FILE, 'utf8')) as unknown;
      if (Array.isArray(parsed)) {
        contacts = parsed
          .filter(
            (c): c is ContactItem =>
              Boolean(c && typeof c === 'object' && 'name' in c && 'email' in c)
          )
          .slice(0, 200);
        return;
      }
    }
  } catch {
    // ignore malformed contacts.json
  }

  if (APP_MODE === 'DEMO') {
    contacts = [
      {
        id: crypto.randomUUID(),
        name: 'Tariq Mahmood',
        email: 'tariq@northstar.pk',
        relation: 'Project Lead',
        createdAt: Date.now() - 86_400_000 * 3,
      },
      {
        id: crypto.randomUUID(),
        name: 'Ayesha Khan',
        email: 'ayesha@studioflow.io',
        relation: 'Design Partner',
        createdAt: Date.now() - 86_400_000 * 2,
      },
    ];
  }
}

function persistContacts(): void {
  try {
    fs.writeFileSync(CONTACTS_FILE, JSON.stringify(contacts, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

export function getContacts(): ContactItem[] {
  return [...contacts];
}

export function addOrUpdateContact(
  name: string,
  email: string,
  relation?: string
): { ok: boolean; contact?: ContactItem; error?: string } {
  const cleanName = name.trim().slice(0, 80);
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) return { ok: false, error: 'Contact name is required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Valid email address is required.' };
  }

  const existingIdx = contacts.findIndex(
    (c) => c.name.toLowerCase() === cleanName.toLowerCase() || c.email.toLowerCase() === cleanEmail
  );

  if (existingIdx >= 0) {
    contacts[existingIdx] = {
      ...contacts[existingIdx],
      name: cleanName,
      email: cleanEmail,
      relation: relation?.trim().slice(0, 60) || contacts[existingIdx].relation,
    };
    persistContacts();
    return { ok: true, contact: contacts[existingIdx] };
  }

  const contact: ContactItem = {
    id: crypto.randomUUID(),
    name: cleanName,
    email: cleanEmail,
    relation: relation?.trim().slice(0, 60) || undefined,
    createdAt: Date.now(),
  };
  contacts.unshift(contact);
  if (contacts.length > 200) contacts.length = 200;
  persistContacts();
  return { ok: true, contact };
}

export function findContacts(query: string): ContactItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...contacts];
  return contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.relation || '').toLowerCase().includes(q)
  );
}

export function deleteContact(id: string): boolean {
  const before = contacts.length;
  contacts = contacts.filter((c) => c.id !== id);
  if (contacts.length !== before) {
    persistContacts();
    return true;
  }
  return false;
}
