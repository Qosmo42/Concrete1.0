/**
 * Protocol contract placeholders for future Swiggy MCP bridge integration.
 * No live Swiggy calls or mocked Swiggy payloads exist in this frontend build.
 */
export type McpConnectionStatus = 'disconnected' | 'pending-proxy-config' | 'connected';

export interface McpCapabilityDescriptor {
  toolName: string;
  description: string;
  requiresUserAuth: boolean;
}

export interface SwiggyMcpHealth {
  status: McpConnectionStatus;
  proxyConfigured: boolean;
  message: string;
}
