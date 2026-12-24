import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ messages: new Map<number, unknown>(), paired: false, expiry: Date.now() + 60000, code: "a".repeat(32), tables: [] as string[] }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    fake.tables.push(table);
    const filters: Record<string, unknown> = {};
    const chain = {
      update: vi.fn(() => chain), select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: unknown) => { filters[key] = value; return chain; }),
      gt: vi.fn((key: string, value: unknown) => { filters[key] = value; return chain; }),
      maybeSingle: vi.fn(async () => {
        if (filters["pairing_code"]) {
          const valid = filters["pairing_code"] === fake.code && !fake.paired && fake.expiry > Date.parse(String(filters["pairing_expires_at"]));
          if (valid) fake.paired = true;
          return { error: null, data: valid ? { user_id: "owner" } : null };
        }
        return { error: null, data: fake.paired ? { user_id: "owner" } : null };
      }),
      upsert: vi.fn(async (row: { update_id: number }, options: { ignoreDuplicates: boolean }) => {
        if (!options.ignoreDuplicates || !fake.messages.has(row.update_id)) fake.messages.set(row.update_id, row);
        return { error: null };
      }),
    };
    return chain;
  },
} }));
import { receiveForwardedUpdate } from "@/lib/telegram.server";
const update = (text: string, update_id = 1) => ({ update_id, message: { text, chat: { id: 123, type: "private" }, from: { id: 123 } } });
describe("Telegram forwarding", () => {
  beforeEach(() => { fake.messages.clear(); fake.paired = false; fake.expiry = Date.now() + 60000; fake.tables = []; });
  it("pairs only once with a valid command and does not save the pairing secret as a message", async () => {
    expect(await receiveForwardedUpdate(update(`/radio ${fake.code}`))).toEqual({ paired: true });
    expect(await receiveForwardedUpdate(update(`/radio ${fake.code}`))).toEqual({ paired: false });
    expect(fake.messages.size).toBe(0);
  });
  it("rejects expired pairing commands", async () => {
    fake.expiry = Date.now() - 1000;
    expect(await receiveForwardedUpdate(update(`/radio ${fake.code}`))).toEqual({ paired: false });
  });
  it("ignores unpaired messages and private-chat sender mismatches", async () => {
    expect(await receiveForwardedUpdate(update("Hello"))).toEqual({ ignored: true });
    expect(await receiveForwardedUpdate({ ...update("Hello"), message: { ...update("Hello").message, from: { id: 456 } } })).toEqual({ ignored: true });
    expect(fake.messages.size).toBe(0);
  });
  it("saves retried deliveries once and keeps the first contents", async () => {
    fake.paired = true;
    await receiveForwardedUpdate(update("Original", 12));
    await receiveForwardedUpdate(update("Changed retry", 12));
    expect(fake.messages.size).toBe(1);
    expect(fake.messages.get(12)).toMatchObject({ text: "Original", user_id: "owner" });
  });
});