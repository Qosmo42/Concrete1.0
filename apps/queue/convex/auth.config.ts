import type { AuthConfig } from "convex/server";

// Browser libraries use random bearer credentials, not account identities.
export default { providers: [] } satisfies AuthConfig;
