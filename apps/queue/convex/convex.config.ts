import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({
  env: {
    TURNSTILE_SECRET_KEY: v.optional(v.string()),
    DAYTONA_API_KEY: v.optional(v.string()),
    WORKER_SECRET: v.optional(v.string()),
  },
});
