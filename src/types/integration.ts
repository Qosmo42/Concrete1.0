export type IntegrationKey = 'backend-api' | 'ai-assistant' | 'swiggy-mcp';

export type IntegrationConnectionState = 'not-configured' | 'connected' | 'unavailable';

export interface IntegrationDescriptor {
  key: IntegrationKey;
  title: string;
  subtitle: string;
  statusLabel: string;
  state: IntegrationConnectionState;
  description: string;
  envKey: string;
  responsibilities: readonly string[];
}
