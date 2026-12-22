/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_AI_SERVICE_URL?: string;
  readonly VITE_SWIGGY_MCP_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
