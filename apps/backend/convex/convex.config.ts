import staticHosting from "@convex-dev/static-hosting/convex.config";
import { defineApp } from "convex/server";

import { v } from "convex/values";

const app = defineApp({
  httpPrefix: "/api",
  env: {
    LYRIC_BASE_URL: v.optional(v.string()),
    LYRIC_MODEL: v.optional(v.string()),
    LYRIC_GATEWAY_MODEL: v.optional(v.string()),
  },
});
app.use(staticHosting, { httpPrefix: "/" });

export default app;
