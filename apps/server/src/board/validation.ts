import { z } from "zod";
import { InvalidInputError } from "./errors.js";

/** Parses input with a zod schema and turns validation failures into a readable error. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new InvalidInputError(z.prettifyError(result.error));
  return result.data;
}
