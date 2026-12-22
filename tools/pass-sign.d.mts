export const REQUIRED_ENV: string[];

export class PassSignError extends Error {
  status: number;
  constructor(message: string, status?: number);
}

export interface PassPayload {
  passJson: Record<string, unknown>;
  images: Record<string, string>;
}

export interface SignerConfig {
  configured: boolean;
  missing: string[];
  passTypeIdentifier?: string;
  teamIdentifier?: string;
  key?: unknown;
  cert?: unknown;
  wwdr?: unknown;
  expiresAt?: number | null;
  warning?: string | null;
}

export function loadSignerConfig(env?: Record<string, string | undefined>): SignerConfig;

export function validatePassPayload(payload: unknown): {
  passJson: Record<string, unknown>;
  images: Record<string, Uint8Array>;
};

export function buildSignedPass(payload: unknown, config: SignerConfig): Uint8Array;
