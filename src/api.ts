import type {
  Activity,
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  ClientPayment,
  Course,
  CourseLesson,
  CourseModule,
  DashboardStats,
  EmployeePayout,
  EmployeeProfile,
  EmployeeSale,
  Lead,
  PaidClient,
  PaidClientsSummary,
  SheetSyncResult,
} from './types';

const SERVER_URL_STORAGE_KEY = 'bb_server_url';
const DEFAULT_NATIVE_SERVER_URL =
  (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL || 'http://192.168.31.210:4000';

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:';
}

function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim()) return normalizeServerUrl(saved);
  } catch {
    // ignore storage errors
  }
  return isNativeApp() ? normalizeServerUrl(DEFAULT_NATIVE_SERVER_URL) : '';
}

export function setServerUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeServerUrl(url);
    if (clean) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = getServerUrl();
  if (!base) return url;
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  // Bundled static files like /logo.jpg load directly from the APK assets
  if (!url.startsWith('/uploads/')) return url;
  const base = getServerUrl();
  return base ? `${base}${url}` : url;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 10_000);
  let res: Response;
  try {
    res = await fetch(resolveApiUrl(url), {
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
      signal: controller.signal,
      ...options,
    });
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getLeads: (params?: {
    q?: string;
    status?: string;
    priority?: string;
    hasLocation?: boolean;
  }) => {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.status && params.status !== 'All')
      search.set('status', params.status);
    if (params?.priority && params.priority !== 'All')
      search.set('priority', params.priority);
    if (params?.hasLocation) search.set('hasLocation', 'true');
    const qs = search.toString();
    return request<{ leads: Lead[] }>(`/api/leads${qs ? `?${qs}` : ''}`);
  },

  getLead: (id: string) =>
    request<{ lead: Lead; activities: Activity[] }>(`/api/leads/${id}`),

  createLead: (payload: Partial<Lead>) =>
    request<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLead: (id: string, payload: Partial<Lead>) =>
    request<{ lead: Lead }>(`/api/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteLead: (id: string) =>
    request<{ ok: boolean }>(`/api/leads/${id}`, {
      method: 'DELETE',
    }),

  logActivity: (
    leadId: string,
    payload: {
      type: Activity['type'];
      summary: string;
      details?: string;
    }
  ) =>
    request<{ activity: Activity }>(`/api/leads/${leadId}/activities`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStats: () => request<DashboardStats>('/api/stats'),

  getSettings: () => request<{ settings: AppSettings }>('/api/settings'),

  updateSettings: (payload: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  uploadLogo: async (file: File): Promise<{ logoUrl: string }> => {
    const form = new FormData();
    form.append('logo', file);
    const res = await fetch(resolveApiUrl('/api/upload-logo'), {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Logo upload failed');
    }
    return res.json();
  },

  syncGoogleSheet: (sheetId?: string) =>
    request<SheetSyncResult>('/api/sheets/sync', {
      method: 'POST',
      body: JSON.stringify(sheetId ? { sheetId } : {}),
    }),

  getAttendance: (params?: { month?: string; employeeName?: string }) => {
    const search = new URLSearchParams();
    if (params?.month) search.set('month', params.month);
    if (params?.employeeName) search.set('employeeName', params.employeeName);
    const qs = search.toString();
    return request<{ records: AttendanceRecord[] }>(
      `/api/attendance${qs ? `?${qs}` : ''}`
    );
  },

  uploadAttendanceSelfie: async (
    file: Blob,
    filename = 'selfie.jpg'
  ): Promise<{ selfieUrl: string }> => {
    const form = new FormData();
    form.append('selfie', file, filename);
    const res = await fetch(resolveApiUrl('/api/attendance/upload-selfie'), {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Selfie upload failed');
    }
    return res.json();
  },

  checkInAttendance: (payload: {
    employeeId?: string;
    employeeName: string;
    status: AttendanceStatus;
    notes?: string;
    location?: string;
    lat?: number | null;
    lng?: number | null;
    selfieUrl?: string;
    shopId?: string;
    shopName?: string;
    distanceMeters?: number | null;
    date?: string;
  }) =>
    request<{ record: AttendanceRecord }>('/api/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkOutAttendance: (payload: { employeeName: string; date?: string }) =>
    request<{ record: AttendanceRecord }>('/api/attendance/check-out', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAttendance: (
    id: string,
    payload: { notes?: string; status?: AttendanceStatus }
  ) =>
    request<{ record: AttendanceRecord }>(`/api/attendance/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAttendance: (id: string) =>
    request<{ ok: boolean }>(`/api/attendance/${id}`, {
      method: 'DELETE',
    }),

  // Courses & Video Classes
  getCourses: () =>
    request<{ courses: Course[]; completedLessonIds: string[] }>('/api/courses'),

  createCourse: (payload: Partial<Course>) =>
    request<{ course: Course }>('/api/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCourse: (id: string, payload: Partial<Course>) =>
    request<{ course: Course }>(`/api/courses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteCourse: (id: string) =>
    request<{ ok: boolean }>(`/api/courses/${id}`, {
      method: 'DELETE',
    }),

  createModule: (courseId: string, title: string) =>
    request<{ module: CourseModule }>(`/api/courses/${courseId}/modules`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  deleteModule: (id: string) =>
    request<{ ok: boolean }>(`/api/modules/${id}`, {
      method: 'DELETE',
    }),

  uploadCourseVideo: async (file: File): Promise<{ videoUrl: string }> => {
    const form = new FormData();
    form.append('video', file);
    const res = await fetch(resolveApiUrl('/api/courses/upload-video'), {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Video upload failed');
    }
    return res.json();
  },

  createLesson: (
    moduleId: string,
    payload: {
      title: string;
      description?: string;
      videoUrl?: string;
      duration?: string;
    }
  ) =>
    request<{ lesson: CourseLesson }>(`/api/modules/${moduleId}/lessons`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLesson: (id: string, payload: Partial<CourseLesson>) =>
    request<{ lesson: CourseLesson }>(`/api/lessons/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteLesson: (id: string) =>
    request<{ ok: boolean }>(`/api/lessons/${id}`, {
      method: 'DELETE',
    }),

  toggleLessonComplete: (id: string) =>
    request<{ completed: boolean }>(`/api/lessons/${id}/complete`, {
      method: 'POST',
    }),

  // Paid Clients & Monthly Payments
  getPaidClients: (month?: string) =>
    request<{
      clients: PaidClient[];
      payments: ClientPayment[];
      summary: PaidClientsSummary;
    }>(`/api/paid-clients${month ? `?month=${encodeURIComponent(month)}` : ''}`),

  createPaidClient: (payload: Partial<PaidClient>) =>
    request<{ client: PaidClient }>('/api/paid-clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePaidClient: (id: string, payload: Partial<PaidClient>) =>
    request<{ client: PaidClient }>(`/api/paid-clients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  recordClientPayment: (
    clientId: string,
    payload: {
      amount: number;
      paymentDate?: string;
      paymentMonth?: string;
      paymentMode?: string;
      notes?: string;
    }
  ) =>
    request<{ payment: ClientPayment }>(
      `/api/paid-clients/${clientId}/payments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deletePayment: (id: string) =>
    request<{ ok: boolean }>(`/api/payments/${id}`, {
      method: 'DELETE',
    }),

  // Employee Google Auth, Earnings & Sales
  googleJoinEmployee: (payload: {
    name?: string;
    email?: string;
    avatarUrl?: string;
    credential?: string;
    role?: 'admin' | 'employee';
    adminPin?: string;
  }) =>
    request<{ employee: EmployeeProfile }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEmployeeRole: (id: string, role: 'admin' | 'employee') =>
    request<{ employee: EmployeeProfile }>(`/api/employees/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  getEmployees: () =>
    request<{
      employees: EmployeeProfile[];
      sales: EmployeeSale[];
      payouts: EmployeePayout[];
    }>('/api/employees'),

  recordSale: (payload: {
    employeeId?: string;
    employeeName: string;
    leadId?: string;
    shopName?: string;
    packageName?: string;
    saleAmount?: number;
    commissionAmount?: number;
    saleDate?: string;
    notes?: string;
  }) =>
    request<{ sale: EmployeeSale }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordEmployeePayout: (
    employeeId: string,
    payload: { amount: number; paidDate?: string; notes?: string }
  ) =>
    request<{ payout: EmployeePayout }>(`/api/employees/${employeeId}/payout`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // WhatsApp QR Pairing & Direct Send
  getWhatsAppStatus: () =>
    request<{
      status: 'disconnected' | 'connecting' | 'qr' | 'connected';
      qrDataUrl: string;
      phoneNumber: string;
      lastError: string;
    }>('/api/whatsapp/status'),

  connectWhatsApp: () =>
    request<{
      status: 'disconnected' | 'connecting' | 'qr' | 'connected';
      qrDataUrl: string;
      phoneNumber: string;
      lastError: string;
    }>('/api/whatsapp/connect', { method: 'POST' }),

  disconnectWhatsApp: () =>
    request<{
      status: 'disconnected' | 'connecting' | 'qr' | 'connected';
      qrDataUrl: string;
      phoneNumber: string;
      lastError: string;
    }>('/api/whatsapp/disconnect', { method: 'POST' }),

  sendWhatsAppMessage: (phone: string, message: string) =>
    request<{
      ok: boolean;
      sentViaWhatsApp?: boolean;
      sentViaApi?: boolean;
      waUrl: string;
      error?: string;
    }>('/api/whatsapp/send', {
      method: 'POST',
      body: JSON.stringify({ phone, message }),
    }),

  // Google Firebase Cloud Firestore Sync & Status
  getFirebaseStatus: () =>
    request<{
      configured: boolean;
      connected: boolean;
      databaseExists: boolean;
      projectId: string;
      projectNumber: string;
      storageBucket: string;
      authMode: 'service_account' | 'api_key';
      lastCheckedAt: string | null;
      lastSyncedAt: string | null;
      lastError: string | null;
      syncedCounts: Record<string, number>;
    }>('/api/firebase/status'),

  syncFirebaseNow: () =>
    request<{
      ok: boolean;
      configured: boolean;
      connected: boolean;
      databaseExists: boolean;
      projectId: string;
      projectNumber: string;
      storageBucket: string;
      authMode: 'service_account' | 'api_key';
      lastCheckedAt: string | null;
      lastSyncedAt: string | null;
      lastError: string | null;
      syncedCounts: Record<string, number>;
    }>('/api/firebase/sync', { method: 'POST' }),
};
