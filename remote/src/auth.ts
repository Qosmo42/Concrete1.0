import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTPayload } from 'jose';

export const DEFAULT_FORGE_JWKS_URL =
  'https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json';

export interface VerifiedFitClaims {
  appId?: string;
  cloudId?: string;
  sub?: string;
  aud?: string | string[];
  raw?: JWTPayload;
}

export interface FitTokenVerifier {
  verify(token: string): Promise<VerifiedFitClaims>;
}

export class FitAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FitAuthError';
  }
}

export interface JoseFitVerifierOptions {
  jwksUrl?: string;
  forgeAppId?: string;
  allowUnverifiedDevTokens?: boolean;
}

function extractAppIdFromPayload(payload: JWTPayload): string | undefined {
  const appClaim = payload.app;
  if (appClaim && typeof appClaim === 'object' && 'id' in appClaim) {
    const id = (appClaim as { id?: unknown }).id;
    if (typeof id === 'string' && id.length > 0) {
      return id;
    }
  }
  return undefined;
}

function extractCloudIdFromPayload(payload: JWTPayload): string | undefined {
  const contextClaim = payload.context;
  if (contextClaim && typeof contextClaim === 'object' && 'cloudId' in contextClaim) {
    const cloudId = (contextClaim as { cloudId?: unknown }).cloudId;
    if (typeof cloudId === 'string' && cloudId.length > 0) {
      return cloudId;
    }
  }
  if (typeof payload.cloudId === 'string' && payload.cloudId.length > 0) {
    return payload.cloudId;
  }
  return undefined;
}

function matchesExpectedAppId(payload: JWTPayload, expectedAppId: string): boolean {
  const aud = payload.aud;
  if (typeof aud === 'string' && aud === expectedAppId) {
    return true;
  }
  if (Array.isArray(aud) && aud.includes(expectedAppId)) {
    return true;
  }
  const appId = extractAppIdFromPayload(payload);
  return appId === expectedAppId;
}

export function createJoseFitVerifier(options: JoseFitVerifierOptions = {}): FitTokenVerifier {
  const jwksUrl = options.jwksUrl?.trim() || DEFAULT_FORGE_JWKS_URL;
  const forgeAppId = options.forgeAppId?.trim() || undefined;
  const allowUnverifiedDevTokens = options.allowUnverifiedDevTokens === true;

  const jwks = createRemoteJWKSet(new URL(jwksUrl));

  return {
    async verify(token: string): Promise<VerifiedFitClaims> {
      if (!token || token.trim().length === 0) {
        throw new FitAuthError('Missing FIT JWT token');
      }

      let payload: JWTPayload;
      try {
        const verified = await jwtVerify(token, jwks);
        payload = verified.payload;
      } catch {
        if (!allowUnverifiedDevTokens) {
          throw new FitAuthError('Invalid or unverifiable FIT JWT token');
        }
        try {
          payload = decodeJwt(token);
        } catch {
          throw new FitAuthError('Malformed development token');
        }
      }

      if (forgeAppId && !matchesExpectedAppId(payload, forgeAppId)) {
        throw new FitAuthError('FIT JWT app identifier does not match FORGE_APP_ID');
      }

      return {
        appId: extractAppIdFromPayload(payload),
        cloudId: extractCloudIdFromPayload(payload),
        sub: typeof payload.sub === 'string' ? payload.sub : undefined,
        aud: payload.aud,
        raw: payload,
      };
    },
  };
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export interface AuthenticatedRequest extends Request {
  fitClaims?: VerifiedFitClaims;
}

export function createAuthMiddleware(verifier: FitTokenVerifier) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Unauthorized: missing Bearer FIT token' });
      return;
    }

    try {
      const claims = await verifier.verify(token);
      req.fitClaims = claims;
      next();
    } catch {
      // Never log raw token strings or verification internals that could include token fragments.
      res.status(401).json({ error: 'Unauthorized: invalid FIT token' });
    }
  };
}
