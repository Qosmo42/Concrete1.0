import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ?? "dev-shopai-access-secret-key-2026",
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ?? "dev-shopai-refresh-secret-key-2026",
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",
};
