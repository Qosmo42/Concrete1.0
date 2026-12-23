import { verifyAccessToken } from "../config/jwt.js";
import { unauthorized } from "../utils/ApiError.js";

export function verifyToken(req, _res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return next(unauthorized("Please sign in to continue"));
  }

  try {
    const payload = verifyAccessToken(token);
    if (!payload.email) return next(unauthorized("Invalid session"));
    req.user = {
      id: payload.sub,
      email: payload.email.toLowerCase(),
      role: payload.role,
    };
    return next();
  } catch {
    return next(unauthorized("Your session has expired. Please sign in again."));
  }
}
