import mongoose from "mongoose";
import { ApiError } from "../utils/ApiError.js";
import { isProduction } from "../config/env.js";

function normalize(error) {
  if (error instanceof ApiError) return error;

  // BetterAuth / better-call errors carry a numeric statusCode and a message.
  if (
    typeof error?.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return new ApiError(error.statusCode, error.body?.message || error.message);
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return new ApiError(400, Object.values(error.errors)[0]?.message || "Invalid data");
  }
  if (error?.code === 11000) {
    return new ApiError(409, "This value is already in use", Object.keys(error.keyPattern || {}));
  }
  if (error?.name === "CastError") return new ApiError(400, "Invalid id format");

  console.error("[error]", error);
  return new ApiError(500, isProduction ? "Something went wrong" : error.message || "Server error");
}

export function errorHandler(error, _req, res, _next) {
  const normalized = normalize(error);
  return res.status(normalized.statusCode).json({
    success: false,
    message: normalized.message,
    ...(normalized.details ? { details: normalized.details } : {}),
  });
}

export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    message: `No API route matches ${req.method} ${req.originalUrl}`,
  });
}
