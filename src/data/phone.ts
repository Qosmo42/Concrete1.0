import type { PhoneState, PhoneThread, PlayerProgression } from '../types/game';

export interface Contact {
  id: string;
  name: string;
  role: string;
  color: string;
}

export const CONTACTS: Contact[] = [
  { id: 'jules', name: 'Jules', role: 'Swift Couriers', color: '#f59e0b' },
  { id: 'mom', name: 'Mom', role: 'Family', color: '#ec4899' },
  { id: 'marcus', name: 'Marcus Bell', role: 'Bell’s Corner Market', color: '#ea580c' },
  { id: 'thorne', name: 'Dr. Aris Thorne', role: 'Genesis Lab', color: '#10b981' },
  { id: 'vance', name: 'Capt. Elena Vance', role: '9th Precinct', color: '#38bdf8' },
  { id: 'rosa', name: 'Rosa Vega', role: 'Harborfront Docks', color: '#0ea5e9' },
  { id: 'dev', name: 'Dev Patel', role: 'Rail Yard', color: '#fbbf24' },
  { id: 'radio', name: 'Police scanner', role: 'Dispatch', color: '#ef4444' },
  { id: 'silk', name: 'Silk', role: 'Velvet Crown informant', color: '#d946ef' },
];

export const CONTACT_INDEX: Record<string, Contact> = Object.fromEntries(CONTACTS.map((c) => [c.id, c]));

/** Match a comms speaker name to a contact (falls back to the scanner). */
export function contactForSpeaker(speaker: string): string {
  const s = speaker.toLowerCase();
  for (const c of CONTACTS) {
    const first = c.name.toLowerCase().replace(/^(dr\.|capt\.)\s*/, '').split(' ')[0];
    if (s.includes(first)) return c.id;
  }
  return 'radio';
}

export interface ReplyPrompt {
  id: string;
  contactId: string;
  options: { label: string; reply: string; trust?: number; fear?: number }[];
}

/** Scripted questions you answer from the phone. */
export const REPLIES: Record<string, ReplyPrompt> = {
  jules_rush: {
    id: 'jules_rush',
    contactId: 'jules',
    options: [
      { label: 'On my way!', reply: 'Legend. Pick it up from Marcus at Bell’s Market, two doors down from you. Then Genesis Lab, Midtown.' },
      { label: 'Double pay? Deal.', reply: 'Ha, knew that would wake you up. Marcus at Bell’s Market has it. Deliver to Genesis Lab, Midtown.' },
    ],
  },
  thorne_wake: {
    id: 'thorne_wake',
    contactId: 'thorne',
    options: [
      { label: 'Is everyone okay?', reply: 'Everyone’s alive. Thanks to you. Come when you can stand.', trust: 3 },
      { label: 'Where is he. Now.', reply: 'You can’t beat him yet. Come to the lab first. Please.', fear: 3 },
    ],
  },
  mom_rent: {
    id: 'mom_rent',
    contactId: 'mom',
    options: [
      { label: 'Working on it, love you', reply: 'Love you too. Eat breakfast! ❤️' },
      { label: 'Big job today, don’t worry', reply: 'That’s my kid. Call me tonight.' },
    ],
  },
};

const thread = (contactId: string, texts: string[], pendingReply: string | null = null): PhoneThread => ({
  contactId,
  messages: texts.map((text) => ({ from: 'them', text, time: '7:4' + (texts.indexOf(text) + 1) })),
  unread: texts.length,
  pendingReply,
});

/** Messages already waiting on the morning the game starts. */
export function startingPhone(): PhoneState {
  return {
    threads: [
      thread('mom', ['Morning sweetie. Rent is due Friday, did you get paid yet?'], 'mom_rent'),
    ],
  };
}

/** Jules' rush job arrives during the apartment tutorial. */
export const JULES_RUSH: string[] = [
  'RUSH JOB 🚨 you up??',
  'Parcel at Bell’s Market → Genesis Lab. Pays double.',
];

export function emptyPhone(): PhoneState {
  return { threads: [] };
}

/** Pure helpers (return new state) ------------------------------------------------- */

export function addMessages(phone: PhoneState, contactId: string, texts: string[], pendingReply?: string | null): PhoneState {
  const threads = phone.threads.filter((t) => t.contactId !== contactId);
  const cur = phone.threads.find((t) => t.contactId === contactId) ?? { contactId, messages: [], unread: 0, pendingReply: null };
  const next: PhoneThread = {
    ...cur,
    messages: [...cur.messages, ...texts.map((text) => ({ from: 'them' as const, text }))].slice(-40),
    unread: cur.unread + texts.length,
    pendingReply: pendingReply === undefined ? cur.pendingReply : pendingReply,
  };
  return { threads: [next, ...threads] };
}

export function markRead(phone: PhoneState, contactId: string): PhoneState {
  return { threads: phone.threads.map((t) => (t.contactId === contactId ? { ...t, unread: 0 } : t)) };
}

export function answer(phone: PhoneState, contactId: string, optionIndex: number): PhoneState {
  const t = phone.threads.find((x) => x.contactId === contactId);
  if (!t || !t.pendingReply) return phone;
  const prompt = REPLIES[t.pendingReply];
  const opt = prompt?.options[optionIndex];
  if (!opt) return phone;
  const next: PhoneThread = {
    ...t,
    messages: [...t.messages, { from: 'me', text: opt.label }, { from: 'them', text: opt.reply }],
    pendingReply: null,
    unread: 0,
  };
  return { threads: [next, ...phone.threads.filter((x) => x.contactId !== contactId)] };
}

export function unreadCount(prog: Pick<PlayerProgression, 'phone'>): number {
  return (prog.phone?.threads ?? []).reduce((n, t) => n + t.unread, 0);
}
