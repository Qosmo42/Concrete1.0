/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export interface PendingAttachment {
  url: string;
  filename: string;
  contentType: string | null;
  size: number;
}

export interface PendingMessage {
  id: string;
  content: string;
  attachments: PendingAttachment[];
}

export interface PendingState {
  userId: string;
  username: string;
  avatarUrl: string | null;
  messages: PendingMessage[];
  menuSent: boolean;
}

/** In-memory pending first messages per user: TTL, max messages per user, max users. */
export class PendingStore {
  private readonly map = new Map<string, { state: PendingState; expires: number }>();
  constructor(
    private readonly ttlMs = 10 * 60_000,
    private readonly maxMessages = 5,
    private readonly maxUsers = 1000,
    private readonly now: () => number = Date.now,
  ) {}

  private sweep(): void {
    const t = this.now();
    for (const [k, v] of this.map) if (v.expires <= t) this.map.delete(k);
  }

  get(userId: string): PendingState | undefined {
    const e = this.map.get(userId);
    if (!e) return undefined;
    if (e.expires <= this.now()) {
      this.map.delete(userId);
      return undefined;
    }
    return e.state;
  }

  /** Adds a message (dropping duplicates and anything past the cap). Returns the state, or null if the store is full. */
  push(
    user: { userId: string; username: string; avatarUrl: string | null },
    msg: PendingMessage,
  ): PendingState | null {
    this.sweep();
    let e = this.map.get(user.userId);
    if (!e) {
      if (this.map.size >= this.maxUsers) return null;
      e = { state: { ...user, messages: [], menuSent: false }, expires: 0 };
      this.map.set(user.userId, e);
    }
    if (
      e.state.messages.length < this.maxMessages &&
      !e.state.messages.some((m) => m.id === msg.id)
    )
      e.state.messages.push(msg);
    e.expires = this.now() + this.ttlMs;
    return e.state;
  }

  delete(userId: string): void {
    this.map.delete(userId);
  }

  get size(): number {
    this.sweep();
    return this.map.size;
  }
}
