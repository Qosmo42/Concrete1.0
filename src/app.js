import express, { json } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "./config/auth.js";
import { allowedOrigins, env } from "./config/env.js";
import { apiRouter } from "./routes/index.js";
import { uploadRouter } from "./modules/upload/upload.routes.js";
import {
  register,
  login,
  session,
  logout,
  googleSignInUrl,
} from "./modules/user/auth.controller.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin) || /\.vercel\.app$/.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(cors(corsOptions));

  // Our JWT handoff routes are registered first. Only register/login need a
  // body parser; keeping it scoped lets BetterAuth read its own raw body.
  app.post("/api/auth/register", json(), register);
  app.post("/api/auth/login", json(), login);
  app.get("/api/auth/session", session);
  app.post("/api/auth/logout", logout);
  app.get("/api/auth/google", googleSignInUrl);

  // All native BetterAuth endpoints: /sign-up/email, /sign-in/social, /get-session, ...
  app.all("/api/auth/*", toNodeHandler(getAuth()));

  // Image uploads carry a compressed base64 photo, so they get a larger
  // route-scoped JSON limit before the general 1 MB parser below.
  app.use("/api/uploads", json({ limit: "8mb" }), uploadRouter);

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ success: true, message: "KrishiHaat API is healthy", uptime: process.uptime() });
  });

  app.use("/api", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  if (env.nodeEnv === "development") {
    console.info(`[cors] allowed origins: ${allowedOrigins.join(", ")}`);
  }
  return app;
}
