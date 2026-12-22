import { env } from '@/config/env';
import type { SwiggyMcpHealth } from '@/types';

/**
 * Swiggy MCP bridge status accessor.
 *
 * Security & honesty note:
 * - No Swiggy credentials or direct MCP tokens belong in frontend code.
 * - No fake or simulated Swiggy listings are included.
 * - Future integration must run through a secured backend proxy configured via VITE_SWIGGY_MCP_PROXY_URL.
 */
export function getSwiggyMcpStatus(): SwiggyMcpHealth {
  if (!env.swiggyMcpProxyUrl) {
    return {
      status: 'pending-proxy-config',
      proxyConfigured: false,
      message: 'Swiggy MCP integration is not yet connected. Configure a backend proxy to enable live menu discovery.',
    };
  }

  return {
    status: 'disconnected',
    proxyConfigured: true,
    message: 'Proxy URL is set. Connection handshake will be implemented alongside the backend phase.',
  };
}
