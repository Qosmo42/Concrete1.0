import { ZodError } from "zod";
import { badRequest } from "./ApiError.js";

export function parseOrThrow(schema, value) {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        field: issue.path.join(".") || "request",
        message: issue.message,
      }));
      throw badRequest(details[0]?.message || "Invalid request", details);
    }
    throw error;
  }
}

export const positiveNumber = (label) =>
  Number.isFinite(Number(label)) && Number(label) > 0;

export const isWholeNumber = (value) =>
  Number.isInteger(Number(value)) && Number(value) > 0;
