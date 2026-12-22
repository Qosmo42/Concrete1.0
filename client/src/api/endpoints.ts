import { http } from './client';
import type {
  Budget,
  Category,
  Period,
  Report,
  Summary,
  Transaction,
  TransactionInput,
  TxListResponse,
  TxQuery,
  User,
} from '@/types';

interface AuthResponse {
  token: string;
  user: User;
}

export const authApi = {
  login: (body: { username: string; password: string }) =>
    http.post<AuthResponse>('/auth/login', body).then((r) => r.data),
  register: (body: { username: string; password: string; nickname?: string }) =>
    http.post<AuthResponse>('/auth/register', body).then((r) => r.data),
  me: () => http.get<{ user: User }>('/auth/me').then((r) => r.data.user),
  changePassword: (body: { oldPassword: string; newPassword: string }) =>
    http.put('/auth/password', body).then((r) => r.data),
};

export const txApi = {
  list: (params: TxQuery) => http.get<TxListResponse>('/transactions', { params }).then((r) => r.data),
  create: (body: TransactionInput) =>
    http.post<{ item: Transaction }>('/transactions', body).then((r) => r.data.item),
  update: (id: number, body: TransactionInput) =>
    http.put<{ item: Transaction }>(`/transactions/${id}`, body).then((r) => r.data.item),
  remove: (id: number) => http.delete(`/transactions/${id}`).then(() => id),
  import: (items: TransactionInput[]) =>
    http.post<{ imported: number }>('/transactions/import', { items }).then((r) => r.data.imported),
};

export const budgetApi = {
  list: (month: string) =>
    http.get<{ month: string; items: Budget[] }>('/budgets', { params: { month } }).then((r) => r.data.items),
  upsert: (body: { month: string; category: string; limit_cents: number }) =>
    http.put('/budgets', body).then((r) => r.data),
  remove: (id: number) => http.delete(`/budgets/${id}`),
};

export const categoryApi = {
  list: () => http.get<{ items: Category[] }>('/categories').then((r) => r.data.items),
  create: (body: Omit<Category, 'id'>) => http.post<{ item: Category }>('/categories', body).then((r) => r.data.item),
  remove: (id: number) => http.delete(`/categories/${id}`),
};

export const analyticsApi = {
  summary: (month: string) => http.get<Summary>('/analytics/summary', { params: { month } }).then((r) => r.data),
  report: (period: Period, anchor?: string) =>
    http.get<Report>('/analytics/report', { params: { period, anchor } }).then((r) => r.data),
};

export const exportApi = {
  all: () => http.get('/export').then((r) => r.data),
};
