import type { ChatRequest, ChatResponse, StreamEvent } from '../types/common.js';

/**
 * Every provider adapter implements this. The router and HTTP layer only
 * ever talk to this interface -- adding a new backend means writing one
 * class that implements it and registering it in providers/index.ts.
 */
export interface Provider {
  readonly id: string;
  readonly kind: string;

  chat(request: ChatRequest, targetModel: string): Promise<ChatResponse>;

  chatStream(request: ChatRequest, targetModel: string): AsyncGenerator<StreamEvent, void, unknown>;
}
