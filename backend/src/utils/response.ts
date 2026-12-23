import { Response } from "express";

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  message: string;
  error: { code: string; details?: unknown } | null;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = "OK",
  statusCode = 200
) {
  const payload: ApiEnvelope<T> = {
    success: true,
    data,
    message,
    error: null,
  };
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  message: string,
  code = "INTERNAL_ERROR",
  statusCode = 500,
  details?: unknown
) {
  const payload: ApiEnvelope<null> = {
    success: false,
    data: null,
    message,
    error: details !== undefined ? { code, details } : { code },
  };
  return res.status(statusCode).json(payload);
}

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(
    message: string,
    statusCode = 400,
    code = "BAD_REQUEST",
    details?: unknown
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
