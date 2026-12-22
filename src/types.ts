export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Qualified'
  | 'Proposal Sent'
  | 'Negotiation'
  | 'Won'
  | 'Lost';

export type LeadPriority = 'Hot' | 'Warm' | 'Cold';

export interface Lead {
  id: string;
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
  lastContactedAt: string;
  googleMapsUrl: string;
  preparedWebsiteUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  leadId: string;
  type: 'call' | 'whatsapp' | 'note' | 'status_change' | 'meeting' | 'created';
  summary: string;
  details: string;
  createdAt: string;
  leadName?: string;
  leadCompany?: string;
}

export interface AppSettings {
  agencyName: string;
  logoUrl: string;
  googleMapsApiKey: string;
  whatsappTemplate: string;
  defaultCountryCode: string;
  googleSheetId: string;
  googleSheetAutoSync: string;
  lastSheetSyncAt: string;
  adminPin?: string;
  googleClientId?: string;
  helplineNumber?: string;
  whatsappPhoneNumberId?: string;
  whatsappAccessToken?: string;
  adminEmails?: string;
}

export interface CourseLesson {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  description: string;
  videoUrl: string;
  duration: string;
  sortOrder: number;
  createdAt: string;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  sortOrder: number;
  createdAt: string;
  lessons: CourseLesson[];
}

export interface Course {
  id: string;
  title: string;
  category: 'Web Design' | 'SEO' | 'Web Development' | string;
  description: string;
  instructor: string;
  level: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
  modules: CourseModule[];
}

export const COURSE_CATEGORIES = ['Web Design', 'SEO', 'Web Development'] as const;

export interface PaidClient {
  id: string;
  sourceRow: number | null;
  businessName: string;
  contactName: string;
  phone: string;
  whatsapp: string;
  websiteUrl: string;
  monthlyFee: number;
  billingDay: number;
  status: 'Active' | 'Paused';
  notes: string;
  totalPaid: number;
  paidThisMonth: number;
  lastPaymentDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientPayment {
  id: string;
  clientId: string;
  businessName: string;
  phone: string;
  amount: number;
  paymentDate: string;
  paymentMonth: string;
  paymentMode: string;
  notes: string;
  createdAt: string;
}

export interface PaidClientsSummary {
  currentMonth: string;
  totalCollectedAllTime: number;
  collectedThisMonth: number;
  activeClients: number;
  pendingThisMonthCount: number;
}

export interface EmployeeProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: 'employee' | 'admin';
  visitsCount: number;
  visitEarnings: number;
  salesCount: number;
  salesEarnings: number;
  totalEarned: number;
  totalPaidOut: number;
  balanceDue: number;
  createdAt: string;
}

export interface EmployeeSale {
  id: string;
  employeeId: string;
  employeeName: string;
  leadId: string;
  shopName: string;
  packageName: string;
  saleAmount: number;
  commissionAmount: number;
  saleDate: string;
  notes: string;
  createdAt: string;
}

export interface EmployeePayout {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  paidDate: string;
  notes: string;
  createdAt: string;
}

export interface SheetSyncResult {
  ok: boolean;
  sheetId: string;
  sheetUrl: string;
  pushed: number;
  pulled: number;
  createdFromSheet: number;
  deletedFromSheet: number;
  lastSyncedAt: string;
  error?: string;
}

export type AttendanceStatus =
  | 'Present'
  | 'WFH'
  | 'Half Day'
  | 'Leave'
  | 'Absent';

export interface AttendanceRecord {
  id: string;
  employeeName: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  notes: string;
  location: string;
  lat: number | null;
  lng: number | null;
  selfieUrl: string;
  shopId: string;
  shopName: string;
  distanceMeters: number | null;
  createdAt: string;
  updatedAt: string;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'Present',
  'WFH',
  'Half Day',
  'Leave',
  'Absent',
];

export const ATTENDANCE_COLORS: Record<AttendanceStatus, string> = {
  Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  WFH: 'bg-sky-50 text-sky-700 border-sky-200',
  'Half Day': 'bg-amber-50 text-amber-700 border-amber-200',
  Leave: 'bg-purple-50 text-purple-700 border-purple-200',
  Absent: 'bg-rose-50 text-rose-700 border-rose-200',
};

export interface DashboardStats {
  totalLeads: number;
  hotLeads: number;
  wonLeads: number;
  mappedCount: number;
  preparedWebsitesCount?: number;
  followUpsDue: number;
  totalPipelineValue: number;
  wonValue: number;
  conversionRate: number;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  recentActivities: Activity[];
}

export const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Negotiation',
  'Won',
  'Lost',
];

export const LEAD_PRIORITIES: LeadPriority[] = ['Hot', 'Warm', 'Cold'];

export const LEAD_SOURCES = [
  'Google Ads',
  'Meta Ads',
  'Website',
  'Referral',
  'Walk-in',
  'Cold Call',
  'WhatsApp',
  'Other',
];

export const SERVICE_OPTIONS = [
  'Full Digital Marketing',
  'Google Ads & Local SEO',
  'Meta Ads & Lead Gen',
  'Social Media Management',
  'Website Redesign & SEO',
  'Performance Marketing Retainer',
  'Video & Reels Production',
];

export const STATUS_COLORS: Record<
  LeadStatus,
  { bg: string; text: string; dot: string; hex: string }
> = {
  New: {
    bg: 'bg-sky-50 border-sky-200',
    text: 'text-sky-700',
    dot: 'bg-sky-500',
    hex: '#0284c7',
  },
  Contacted: {
    bg: 'bg-indigo-50 border-indigo-200',
    text: 'text-indigo-700',
    dot: 'bg-indigo-500',
    hex: '#4f46e5',
  },
  Qualified: {
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-700',
    dot: 'bg-amber-500',
    hex: '#d97706',
  },
  'Proposal Sent': {
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-700',
    dot: 'bg-purple-500',
    hex: '#9333ea',
  },
  Negotiation: {
    bg: 'bg-orange-50 border-orange-200',
    text: 'text-orange-700',
    dot: 'bg-orange-500',
    hex: '#ea580c',
  },
  Won: {
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500',
    hex: '#059669',
  },
  Lost: {
    bg: 'bg-slate-100 border-slate-200',
    text: 'text-slate-600',
    dot: 'bg-slate-400',
    hex: '#64748b',
  },
};

export const PRIORITY_COLORS: Record<LeadPriority, string> = {
  Hot: 'bg-rose-50 text-rose-700 border-rose-200',
  Warm: 'bg-amber-50 text-amber-700 border-amber-200',
  Cold: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function normalizePhoneForWhatsApp(
  phone: string,
  defaultCountryCode = '91'
): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (trimmed.startsWith('+') || digits.length > 10) {
    return digits;
  }
  return `${defaultCountryCode}${digits}`;
}

export function buildWhatsAppUrl(
  lead: Lead,
  template: string,
  defaultCountryCode = '91',
  customMessage?: string
): string {
  const number = normalizePhoneForWhatsApp(
    lead.whatsapp || lead.phone,
    defaultCountryCode
  );
  const msg = (customMessage ?? template)
    .replace(/\{\{name\}\}/g, lead.name)
    .replace(/\{\{company\}\}/g, lead.company || 'your business')
    .replace(/\{\{service\}\}/g, lead.serviceInterest || 'digital marketing');

  return `https://wa.me/${number}?text=${encodeURIComponent(msg)}`;
}

export function buildTelUrl(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned}`;
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
