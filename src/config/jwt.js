import jwt from "jsonwebtoken";
import { env } from "./env.js";

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user._id || user.id), email: user.email, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtSecret);
}
