/**
 * Definisi tipe Cloudflare Workers & D1 lokal (tanpa perlu dependensi tambahan
 * dan bebas konflik dengan tipe DOM di tsconfig.json).
 */

export interface D1Meta {
  changes?: number;
  duration?: number;
  last_row_id?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
  error?: string;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface WorkerAssetsFetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  DB?: D1Database;
  ASSETS?: WorkerAssetsFetcher;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  APP_ENV?: string;
}

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const REQUIRED_D1_TABLES = [
  'users',
  'sessions',
  'projects',
  'ideas',
  'scripts',
  'prompts',
  'clients',
  'calendar',
  'assets',
  'analytics',
  'chat_history',
] as const;
