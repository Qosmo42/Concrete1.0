import { it, expect } from "vitest";
import { createWorkspace } from "../access";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { read } from "../src/engine";
it("preserves encrypted project revisions and isolates each client", async () => {
  const dir = mkdtempSync(join(tmpdir(), "brief-vault-"));
  process.env.BRIEFREADY_KEY = randomBytes(32).toString("base64");
  const db = createWorkspace(dir);
  const source = "I need a booking form for a very private event";
  const value = {
    name: "Private event",
    source,
    mode: "Limited review",
    items: read(source),
    pending: [],
    omit: [],
    done: [],
  };
  const { data: a } = await db.handle("create", { client: "Jaya", value });
  const { data: b } = await db.handle("create", { client: "Rishi", value });
  expect(a.id).not.toBe(b.id);
  const body = {
    id: a.id,
    revision: 1,
    value,
    completed: true,
    event: { action: "Reply", detail: "Confidential Jaya reply" },
  };
  expect(
    (
      await db.handle("save", {
        ...body,
        value: { ...value, source: "changed" },
      })
    ).code,
  ).toBe(400);
  expect((await db.handle("save", body)).code).toBe(200);
  expect((await db.handle("save", body)).code).toBe(409);
  expect((await db.handle("open", { id: "other" })).code).toBe(404);
  db.close();
  const bytes = readFileSync(join(dir, ".local", "projects.db"));
  for (const s of ["Jaya", "Confidential", source, "Private event"])
    expect(bytes.includes(s)).toBe(false);
  const second = createWorkspace(dir);
  expect((await second.handle("open", a)).data.completed).toBe(true);
  expect((await second.handle("history", a)).data[0].detail).toBe(
    body.event.detail,
  );
  expect((await second.handle("history", b)).data).toHaveLength(1);
  expect(
    JSON.stringify((await second.handle("history", b)).data),
  ).not.toContain("Jaya");
  expect((await second.handle("list")).data).toHaveLength(3);
  second.close();
  delete process.env.BRIEFREADY_KEY;
});
