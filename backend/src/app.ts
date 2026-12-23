import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import authRoutes from "./routes/auth";
import cartRoutes from "./routes/cart";
import messageRoutes from "./routes/messages";
import orderRoutes from "./routes/orders";
import productRoutes from "./routes/products";
import { sendError, sendSuccess } from "./utils/response";

export const app = express();

app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  return sendSuccess(
    res,
    { status: "ok", timestamp: new Date().toISOString() },
    "ShopAI backend is healthy"
  );
});

app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/messages", messageRoutes);

app.use((_req, res) => {
  return sendError(res, "Route not found", "NOT_FOUND", 404);
});

app.use(errorHandler);
