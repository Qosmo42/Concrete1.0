import type { JobPosting } from '../types.ts';

export interface ProviderFetchParams {
  city: string;
  query?: string;
  now: number;
}

export interface ProviderResult {
  jobs: JobPosting[];
  scamBlocked: number;
  expiredSkipped: number;
  error?: string;
}

export interface RuntimeApiKeys {
  rapidApiKey?: string;
  serpApiKey?: string;
  adzunaAppId?: string;
  adzunaAppKey?: string;
}

export const TTL_HOURS = 36;
export const THIRTY_SIX_HOURS_MS = TTL_HOURS * 60 * 60 * 1000;
