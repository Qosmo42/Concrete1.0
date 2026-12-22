/**
 * Centralized, typed environment configuration.
 * All integration URLs default to `null` until real services are configured.
 */
export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL?.trim() || null,
  aiServiceUrl: import.meta.env.VITE_AI_SERVICE_URL?.trim() || null,
  swiggyMcpProxyUrl: import.meta.env.VITE_SWIGGY_MCP_PROXY_URL?.trim() || null,
} as const;

export const integrationConfigStatus = {
  backendApi: env.apiBaseUrl !== null,
  aiService: env.aiServiceUrl !== null,
  swiggyMcp: env.swiggyMcpProxyUrl !== null,
} as const;
