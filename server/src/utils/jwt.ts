import jwt from 'jsonwebtoken';
import { Response } from 'express';
import { env } from '../config/env';

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

export function signToken(userId: string) {
  return jwt.sign({ id: userId }, env.jwtSecret, { expiresIn: '7d' });
}

// the client and API share one origin, so 'lax' is enough
export function setAuthCookie(res: Response, token: string) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    maxAge: SEVEN_DAYS,
  });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie('token', {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
  });
}