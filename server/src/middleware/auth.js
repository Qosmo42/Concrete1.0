import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from './error.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id), username: user.username }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

/** JWT 鉴权中间件：所有业务接口统一校验 Bearer Token */
export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'UNAUTHORIZED', '请先登录'));
  try {
    // 显式限定算法，防止 alg=none 等算法混淆攻击
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    req.userId = Number(payload.sub);
    if (!Number.isInteger(req.userId)) throw new Error('bad sub');
    next();
  } catch {
    next(new HttpError(401, 'TOKEN_INVALID', '登录已过期，请重新登录'));
  }
}
