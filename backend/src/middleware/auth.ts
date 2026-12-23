import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { isSupabaseConfigured, supabaseAdmin } from '../lib/supabase';

export type RoleName =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'CONTENT_MANAGER'
  | 'ASSESSMENT_MANAGER'
  | 'EVALUATOR'
  | 'STUDENT';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: RoleName;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'lms-super-secret-jwt-key-2026-production-ready';

export function signToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '24h' });
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const tokenParam = req.query.token as string | undefined;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : tokenParam;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let emailLookup: string | undefined;
    let idLookup: number | undefined;

    // Fast path: tokens issued by this backend are JWTs signed with JWT_SECRET.
    // Verifying locally avoids a slow network round-trip to Supabase on every request.
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
      idLookup = decoded.id;
    } catch {
      // Not our JWT — fall back to Supabase Auth token validation.
      if (isSupabaseConfigured && supabaseAdmin) {
        const { data: sbData } = await supabaseAdmin.auth.getUser(token);
        if (sbData?.user?.email) {
          emailLookup = sbData.user.email.toLowerCase();
        }
      }
    }

    if (!emailLookup && !idLookup) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const dbUser = await prisma.user.findFirst({
      where: {
        ...(emailLookup ? { email: emailLookup } : { id: idLookup }),
        isActive: true,
        deletedAt: null,
      },
      include: { role: true },
    });

    if (!dbUser) {
      return res.status(401).json({ error: 'User account is inactive or does not exist' });
    }

    req.user = {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role.name as RoleName,
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function authorize(...allowedRoles: RoleName[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role === 'SUPER_ADMIN' || allowedRoles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({
      error: `Access denied. Required role: ${allowedRoles.join(', ')}`,
    });
  };
}

export const ADMIN_STAFF_ROLES: RoleName[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'CONTENT_MANAGER',
  'ASSESSMENT_MANAGER',
  'EVALUATOR',
];
