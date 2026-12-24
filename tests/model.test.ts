import { afterEach, describe, expect, it } from "vitest";
import { configuredModel } from "../server/groqCoach.js";
import { rateFor } from "../server/cost.js";

const ORIGINAL = process.env.RR_MODEL;

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.RR_MODEL;
  else process.env.RR_MODEL = ORIGINAL;
});

describe("Groq model selection", () => {
  it("defaults to the current Groq open-weight model", () => {
    delete process.env.RR_MODEL;
    expect(configuredModel()).toBe("openai/gpt-oss-120b");
  });

  it("lets RR_MODEL override the default", () => {
    process.env.RR_MODEL = "custom-review-model";
    expect(configuredModel()).toBe("custom-review-model");
  });

  it("prices the default model with the published Groq list rate", () => {
    const rate = rateFor("openai/gpt-oss-120b");
    expect(rate.inputPerMillion).toBe(0.33);
    expect(rate.outputPerMillion).toBe(0.71);
  });
});
