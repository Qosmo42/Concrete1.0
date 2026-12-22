import type { LeadPriority, LeadStatus } from './db.js';

export const VALID_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Negotiation',
  'Won',
  'Lost',
];

export const VALID_PRIORITIES: LeadPriority[] = ['Hot', 'Warm', 'Cold'];

export const VALID_ACTIVITY_TYPES = [
  'call',
  'whatsapp',
  'note',
  'status_change',
  'meeting',
  'created',
] as const;

export interface LeadInput {
  name?: unknown;
  company?: unknown;
  phone?: unknown;
  whatsapp?: unknown;
  email?: unknown;
  address?: unknown;
  city?: unknown;
  lat?: unknown;
  lng?: unknown;
  status?: unknown;
  priority?: unknown;
  source?: unknown;
  serviceInterest?: unknown;
  estimatedValue?: unknown;
  notes?: unknown;
  nextFollowUp?: unknown;
  googleMapsUrl?: unknown;
  preparedWebsiteUrl?: unknown;
}

export function cleanString(val: unknown, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim();
}

export function parseCoordinate(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function validateLeadCreate(body: LeadInput): {
  error?: string;
  data?: {
    name: string;
    company: string;
    phone: string;
    whatsapp: string;
    email: string;
    address: string;
    city: string;
    lat: number | null;
    lng: number | null;
    status: LeadStatus;
    priority: LeadPriority;
    source: string;
    serviceInterest: string;
    estimatedValue: number;
    notes: string;
    nextFollowUp: string;
    googleMapsUrl: string;
    preparedWebsiteUrl: string;
  };
} {
  const name = cleanString(body.name);
  const phone = cleanString(body.phone);

  if (!name) return { error: 'Lead name is required.' };
  if (!phone) return { error: 'Phone number is required.' };

  const statusRaw = cleanString(body.status, 'New') as LeadStatus;
  if (!VALID_STATUSES.includes(statusRaw)) {
    return { error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}` };
  }

  const priorityRaw = cleanString(body.priority, 'Warm') as LeadPriority;
  if (!VALID_PRIORITIES.includes(priorityRaw)) {
    return {
      error: `Invalid priority. Allowed: ${VALID_PRIORITIES.join(', ')}`,
    };
  }

  const lat = parseCoordinate(body.lat);
  const lng = parseCoordinate(body.lng);
  if (lat !== null && (lat < -90 || lat > 90)) {
    return { error: 'Latitude must be between -90 and 90.' };
  }
  if (lng !== null && (lng < -180 || lng > 180)) {
    return { error: 'Longitude must be between -180 and 180.' };
  }

  const estimatedValueNum = Number(body.estimatedValue ?? 0);
  const estimatedValue =
    Number.isFinite(estimatedValueNum) && estimatedValueNum >= 0
      ? estimatedValueNum
      : 0;

  return {
    data: {
      name,
      company: cleanString(body.company),
      phone,
      whatsapp: cleanString(body.whatsapp) || phone,
      email: cleanString(body.email),
      address: cleanString(body.address),
      city: cleanString(body.city),
      lat,
      lng,
      status: statusRaw,
      priority: priorityRaw,
      source: cleanString(body.source, 'Website'),
      serviceInterest: cleanString(
        body.serviceInterest,
        'Full Digital Marketing'
      ),
      estimatedValue,
      notes: cleanString(body.notes),
      nextFollowUp: cleanString(body.nextFollowUp),
      googleMapsUrl: cleanString(body.googleMapsUrl),
      preparedWebsiteUrl: cleanString(body.preparedWebsiteUrl),
    },
  };
}
