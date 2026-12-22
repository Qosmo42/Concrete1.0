import type { Actor } from "@agent-board/contracts";
import { openDatabase } from "../db/database.js";
import { BoardService } from "../board/service.js";

export const human: Actor = { kind: "human", name: "Sam" };
export const agent: Actor = { kind: "agent", name: "test-agent" };

/** A fresh in-memory board with a deterministic clock. */
export function createTestService(): BoardService {
  let tick = Date.parse("2026-01-01T00:00:00.000Z");
  return new BoardService(openDatabase(":memory:"), () => new Date((tick += 1000)));
}
