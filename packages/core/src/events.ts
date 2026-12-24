/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Redis } from "ioredis";
import { enqueueWebhooks } from "./webhooks";

export interface DomainEvent {
  type: string;
  workspaceId: string;
  ticketId?: string;
  data: Record<string, unknown>;
}

type Handler = (event: DomainEvent) => void | Promise<void>;

export interface EventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(handler: Handler): Promise<void>;
  close(): Promise<void>;
}

/** In-process bus. Used in tests and when Redis is not configured. */
export class LocalEventBus implements EventBus {
  private handlers: Handler[] = [];
  async publish(event: DomainEvent) {
    for (const h of this.handlers) await h(event);
  }
  async subscribe(handler: Handler) {
    this.handlers.push(handler);
  }
  async close() {
    this.handlers = [];
  }
}

const CHANNEL = "openmail:events";

/** Redis pub/sub bus so the API (Socket.IO) and the bot see each other's events. */
export class RedisEventBus implements EventBus {
  private pub: Redis;
  private sub: Redis;
  constructor(url: string) {
    this.pub = new Redis(url, { maxRetriesPerRequest: null });
    this.sub = new Redis(url, { maxRetriesPerRequest: null });
  }
  async publish(event: DomainEvent) {
    await this.pub.publish(CHANNEL, JSON.stringify(event));
  }
  async subscribe(handler: Handler) {
    await this.sub.subscribe(CHANNEL);
    this.sub.on("message", (_channel, raw) => {
      try {
        void Promise.resolve(handler(JSON.parse(raw) as DomainEvent)).catch((e) =>
          console.error("event handler failed", e),
        );
      } catch (e) {
        console.error("invalid event payload", e);
      }
    });
  }
  async close() {
    this.pub.disconnect();
    this.sub.disconnect();
  }
}

let bus: EventBus = new LocalEventBus();

export function setEventBus(next: EventBus): void {
  bus = next;
}
export function getEventBus(): EventBus {
  return bus;
}

/**
 * Publish a domain event: queue outgoing webhooks (durable, in DB) and fan out to realtime listeners.
 * Failures here must never fail the business operation that already committed.
 */
export async function emitEvent(event: DomainEvent): Promise<void> {
  try {
    await enqueueWebhooks(event);
  } catch (e) {
    console.error("webhook enqueue failed", e);
  }
  try {
    await bus.publish(event);
  } catch (e) {
    console.error("event publish failed", e);
  }
}
