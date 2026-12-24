import { SetMetadata } from '@nestjs/common';

export type CliScope = 'read' | 'ops:write' | 'web:deploy' | 'auth:admin';

export interface RequestActor {
  actorType: 'admin' | 'cli_device' | 'system';
  actorId: string;
  actorLabel: string;
  role: 'super_admin' | 'ops' | 'agent' | 'cli';
  scopes: CliScope[];
  tenantId: string;
  username?: string;
  deviceId?: string;
  ip: string;
}

export const IS_PUBLIC_KEY = 'omnidesk:isPublic';
export const REQUIRED_SCOPES_KEY = 'omnidesk:requiredScopes';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequireScopes = (...scopes: CliScope[]) => SetMetadata(REQUIRED_SCOPES_KEY, scopes);

export function roleToScopes(role: string): CliScope[] {
  if (role === 'super_admin') return ['read', 'ops:write', 'web:deploy', 'auth:admin'];
  if (role === 'ops') return ['read', 'ops:write', 'web:deploy'];
  return ['read', 'ops:write'];
}
