import { env } from '@/config/env';

export class ServiceNotConfiguredError extends Error {
  constructor(serviceName: string, envKey: string) {
    super(`${serviceName} is not configured. Set ${envKey} in your environment to enable live requests.`);
    this.name = 'ServiceNotConfiguredError';
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

/**
 * Typed HTTP client reserved for the future CampusBite backend API.
 * Throws ServiceNotConfiguredError when VITE_API_BASE_URL is unset so no fake data is returned.
 */
export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  if (!env.apiBaseUrl) {
    throw new ServiceNotConfiguredError('CampusBite Backend API', 'VITE_API_BASE_URL');
  }

  const normalizedBase = env.apiBaseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await fetch(`${normalizedBase}${normalizedPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as TResponse;
}

export function isBackendApiConfigured(): boolean {
  return env.apiBaseUrl !== null;
}
