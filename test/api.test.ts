import { env, exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { LIMITS } from "../shared/contract.ts";
import { call, create, expectError, expectView, join, view } from "./client.ts";

const D1 = "2027-01-01";
const D2 = "2027-01-02";
const D3 = "2027-01-03";

describe("creating an event", () => {
  it("returns a working host token once and stores only its hash", async () => {
    const { eventId, participantId, token } = await create({
      title: "  Weekend away ",
      duration: { unit: "days", value: 2 },
      dates: [D2, D1, D2],
    });
    expect(eventId).toMatch(/^[a-z0-9]+$/);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(await view(eventId, token)).toEqual({
      event: {
        id: eventId,
        title: "Weekend away",
        description: "",
        location: "",
        duration: { unit: "days", value: 2 },
        granularity: "day",
        dates: [D1, D2],
        finalSlot: null,
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      },
      participants: [{ id: participantId, name: "Ada", isHost: true, answers: {} }],
      me: participantId,
    });
    const row = await env.DB.prepare("SELECT * FROM participants WHERE id = ?")
      .bind(participantId)
      .first();
    expect(row?.["token_hash"]).toMatch(/^[\w-]{43}$/);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  const valid = { title: "Picnic", granularity: "day", dates: [D1], hostName: "Ada" };
  const many = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
    );
  it.each<[string, unknown, string[]]>([
    ["malformed JSON", "{", []],
    ["an empty body", "", []],
    ["a body that is not an object", "[]", []],
    ["nothing filled in", {}, ["title", "granularity", "dates", "hostName"]],
    ["a blank title", { ...valid, title: "  " }, ["title"]],
    ["a long title", { ...valid, title: "a".repeat(LIMITS.title + 1) }, ["title"]],
    ["a blank name", { ...valid, hostName: "\t" }, ["hostName"]],
    ["no dates", { ...valid, dates: [] }, ["dates"]],
    ["too many dates", { ...valid, dates: many(LIMITS.dates + 1) }, ["dates"]],
    ["an impossible date", { ...valid, dates: ["2027-02-30"] }, ["dates"]],
    ["a date with a time", { ...valid, dates: ["2027-01-01T00:00:00Z"] }, ["dates"]],
    ["a fractional length", { ...valid, duration: { unit: "hours", value: 1.5 } }, ["duration"]],
    ["too many hours", { ...valid, duration: { unit: "hours", value: 24 } }, ["duration"]],
    [
      "dates too far apart for the length",
      { ...valid, dates: [D1, D3], duration: { unit: "days", value: 2 } },
      ["dates"],
    ],
    [
      "several days in parts",
      { ...valid, dates: [D1, D2], granularity: "parts", duration: { unit: "days", value: 2 } },
      ["duration"],
    ],
  ])("rejects %s", async (_, body, fields) => {
    await expectError(await call("POST", "/api/events", { body }), 400, "invalid", ...fields);
  });

  it("accepts the most dates allowed", async () => {
    const { eventId } = await create({ dates: many(LIMITS.dates) });
    expect((await view(eventId)).event.dates).toHaveLength(LIMITS.dates);
  });

  it("rejects bodies over 64 KB, with or without a declared length", async () => {
    const body = JSON.stringify({ ...valid, description: "a".repeat(64 * 1024) });
    await expectError(await call("POST", "/api/events", { body }), 413, "invalid");
    const { eventId, token } = await create();
    const path = `/api/events/${eventId}`;
    await expectError(await call("PATCH", path, { token, body }), 413, "invalid");
    const streamed = new Request("https://cally.test/api/events", {
      method: "POST",
      body: new Blob([body]).stream(),
    });
    expect(streamed.headers.get("Content-Length")).toBeNull();
    await expectError(await exports.default.fetch(streamed), 413, "invalid");
  });
});

describe("joining and answering", () => {
  it("saves a name and answers together, host first then in joining order", async () => {
    const { eventId } = await create();
    const zoe = await join(eventId, "Zoe", { [D1]: "free", [D2]: "maybe", [D3]: "busy" });
    await join(eventId, "Bob", {});
    const { participants, me } = await view(eventId, zoe.token);
    expect(participants.map((p) => p.name)).toEqual(["Ada", "Zoe", "Bob"]);
    expect(participants[1]?.answers).toEqual({ [D1]: "free", [D2]: "maybe", [D3]: "busy" });
    expect(me).toBe(zoe.participantId);
  });

  it("replaces the name and answers on a later save", async () => {
    const { eventId } = await create();
    const { token, participantId } = await join(eventId, "Zoe", { [D1]: "free", [D2]: "free" });
    const response = await call("PUT", `/api/events/${eventId}/participants/me`, {
      token,
      body: { name: "ZOE", answers: { [D2]: "busy" } },
    });
    const { participants } = await expectView(response);
    expect(participants[1]).toEqual({
      id: participantId,
      name: "ZOE",
      isHost: false,
      answers: { [D2]: "busy" },
    });
  });

  const lookalikes = ["Ada\u200b", "A\u200dda", "Ad\u00ada", "\u200fAda", "\u2800Ada", "A\0da"];
  it.each(["ada", "  ADA  ", "Ａｄａ", ...lookalikes])(
    "treats %j as the name Ada",
    async (name) => {
      const { eventId } = await create();
      const path = `/api/events/${eventId}/participants`;
      const body = { name, answers: {} };
      await expectError(await call("POST", path, { body }), 409, "name_taken", "name");
      const { token } = await join(eventId, "Zoe");
      const renamed = await call("PUT", `${path}/me`, { token, body });
      await expectError(renamed, 409, "name_taken", "name");
      expect((await view(eventId)).participants.map((p) => p.name)).toEqual(["Ada", "Zoe"]);
    },
  );

  it.each(["\u200b", "\u200d", "\u3164", "\u2800", "\u00ad", "\u202e", "\0", " \u200b\u2800 "])(
    "rejects %j, which nobody can see, as a name or title",
    async (blank) => {
      const { eventId, token } = await create();
      const path = `/api/events/${eventId}`;
      const body = { name: blank, answers: {} };
      const joined = await call("POST", `${path}/participants`, { body });
      await expectError(joined, 400, "invalid", "name");
      const renamed = await call("PUT", `${path}/participants/me`, { token, body });
      await expectError(renamed, 400, "invalid", "name");
      const edited = await call("PATCH", path, { token, body: { title: blank } });
      await expectError(edited, 400, "invalid", "title");
      const event = { title: blank, granularity: "day", dates: [D1], hostName: blank };
      const created = await call("POST", "/api/events", { body: event });
      await expectError(created, 400, "invalid", "title", "hostName");
    },
  );

  it.each(["Ada 👩‍👩‍👧‍👦", "👩‍💻", "محمد", "می\u200cخواهم", "क्षितिज", "क्\u200dष"])(
    "stores %s exactly as typed",
    async (name) => {
      const { eventId } = await create({ title: name, hostName: name });
      const { event, participants } = await view(eventId);
      expect([event.title, participants[0]?.name]).toEqual([name, name]);
    },
  );

  it("ignores repeated spaces when comparing names, and allows the name elsewhere", async () => {
    const { eventId } = await create({ hostName: "Mary Ann" });
    const body = { name: "mary \t ann", answers: {} };
    const path = `/api/events/${eventId}/participants`;
    await expectError(await call("POST", path, { body }), 409, "name_taken", "name");
    await create({ hostName: "Mary Ann" });
  });

  it.each<[string, "day" | "parts", unknown, string]>([
    ["a date never on offer", "day", { "2027-06-01": "free" }, "answers"],
    ["an impossible date", "day", { "2027-02-30": "free" }, "answers"],
    ["a part of a whole-day event", "day", { [`${D1}/morning`]: "free" }, "answers"],
    ["a whole day of an event in parts", "parts", { [D1]: "free" }, "answers"],
    ["an unknown part", "parts", { [`${D1}/night`]: "free" }, "answers"],
    ["an unknown answer", "day", { [D1]: "perhaps" }, "answers"],
    ["answers that are not an object", "day", [D1], "answers"],
  ])("rejects %s", async (_, granularity, answers, field) => {
    const { eventId, token } = await create({ granularity });
    const body = { name: "Zoe", answers };
    const path = `/api/events/${eventId}/participants`;
    await expectError(await call("POST", path, { body }), 400, "invalid", field);
    await expectError(await call("PUT", `${path}/me`, { token, body }), 400, "invalid", field);
  });

  it("keeps answers for removed dates, hidden, and ignores new ones for them", async () => {
    const { eventId, token: host } = await create();
    const { token } = await join(eventId, "Zoe", { [D1]: "free", [D2]: "maybe" });
    const path = `/api/events/${eventId}`;
    const zoe = async () => (await view(eventId)).participants[1]?.answers;

    await expectView(await call("PATCH", path, { token: host, body: { dates: [D1, D3] } }));
    expect(await zoe()).toEqual({ [D1]: "free" });

    // Zoe's page has not refreshed, so it still sends the removed date.
    const body = { name: "Zoe", answers: { [D1]: "busy", [D2]: "free" } };
    await expectView(await call("PUT", `${path}/participants/me`, { token, body }));
    await join(eventId, "Bob", { [D2]: "free", [D3]: "free" });
    expect(await zoe()).toEqual({ [D1]: "busy" });

    await expectView(await call("PATCH", path, { token: host, body: { dates: [D1, D2, D3] } }));
    expect(await zoe()).toEqual({ [D1]: "busy", [D2]: "maybe" });
    expect((await view(eventId)).participants[2]?.answers).toEqual({ [D3]: "free" });
  });
});

describe("concurrent joins", () => {
  it("lets one person have a name", async () => {
    const { eventId } = await create();
    const path = `/api/events/${eventId}/participants`;
    const names = ["Zoe", "zoe", "ZOE ", " zOe"].flatMap((name) => [name, name, name]);
    const statuses = await Promise.all(
      names.map(async (name) => (await call("POST", path, { body: { name, answers: {} } })).status),
    );
    expect(statuses.sort()).toEqual([201, ...Array<number>(11).fill(409)]);
    expect((await view(eventId)).participants).toHaveLength(2);
  });

  it("stops at the participant limit", async () => {
    const { eventId } = await create();
    const path = `/api/events/${eventId}/participants`;
    const responses = await Promise.all(
      Array.from({ length: LIMITS.participants + 9 }, (_, i) =>
        call("POST", path, { body: { name: `Friend ${i}`, answers: {} } }),
      ),
    );
    const refused = responses.filter((response) => response.status !== 201);
    expect(refused).toHaveLength(10);
    for (const response of refused) await expectError(response, 409, "event_full");
    expect((await view(eventId)).participants).toHaveLength(LIMITS.participants);
  });
});

describe("the host", () => {
  it("edits the details and dates, leaving out what is not sent", async () => {
    const { eventId, token } = await create({
      description: "Bring cake",
      duration: { unit: "hours", value: 3 },
    });
    const path = `/api/events/${eventId}`;
    const body = { title: "Lunch", location: "Park", granularity: "parts" };
    const { event } = await expectView(await call("PATCH", path, { token, body }));
    expect(event).toMatchObject({
      title: "Lunch",
      location: "Park",
      description: "Bring cake",
      duration: { unit: "hours", value: 3 },
      granularity: "day",
      dates: [D1, D2, D3],
    });
    const cleared = { description: "", duration: null };
    await expectView(await call("PATCH", path, { token, body: cleared }));
    expect((await view(eventId)).event).toMatchObject({ title: "Lunch", ...cleared });
  });

  it("cannot make an edit that leaves no window", async () => {
    const { eventId, token } = await create({ duration: { unit: "days", value: 2 } });
    const path = `/api/events/${eventId}`;
    const apart = await call("PATCH", path, { token, body: { dates: [D1, D3] } });
    await expectError(apart, 400, "invalid", "dates");
    const long = { duration: { unit: "days", value: 4 } };
    await expectError(await call("PATCH", path, { token, body: long }), 400, "invalid", "dates");
    const none = await call("PATCH", path, { token, body: { dates: [] } });
    await expectError(none, 400, "invalid", "dates");
    expect((await view(eventId)).event.dates).toEqual([D1, D2, D3]);
  });

  it("chooses a final date, which closes answers until it is reopened", async () => {
    const { eventId, token } = await create({ duration: { unit: "days", value: 2 } });
    const zoe = await join(eventId, "Zoe", { [D1]: "free" });
    const path = `/api/events/${eventId}`;
    for (const slot of [D3, "2027-06-01", `${D1}/morning`]) {
      const response = await call("PUT", `${path}/final`, { token, body: { slot } });
      await expectError(response, 400, "invalid", "slot");
    }
    const chosen = await expectView(
      await call("PUT", `${path}/final`, { token, body: { slot: D2 } }),
    );
    expect(chosen.event.finalSlot).toBe(D2);

    const body = { name: "Zoe", answers: { [D1]: "busy" } };
    const save = () => call("PUT", `${path}/participants/me`, { token: zoe.token, body });
    await expectError(await save(), 409, "final");
    const late = { name: "Bob", answers: {} };
    await expectError(await call("POST", `${path}/participants`, { body: late }), 409, "final");
    expect((await view(eventId)).participants[1]?.answers).toEqual({ [D1]: "free" });

    await expectView(await call("PUT", `${path}/final`, { token, body: { slot: null } }));
    expect((await expectView(await save())).event.finalSlot).toBeNull();
  });

  it.each<[string, object, string | null]>([
    ["keeps the final date when it is still on offer", { dates: [D1, D2] }, D1],
    ["keeps the final date when only the title changes", { title: "Lunch" }, D1],
    ["reopens when the final window loses a day", { dates: [D2, D3] }, null],
    ["reopens when the length changes", { duration: { unit: "days", value: 3 } }, null],
  ])("%s", async (_, body, finalSlot) => {
    const { eventId, token } = await create({ duration: { unit: "days", value: 2 } });
    const path = `/api/events/${eventId}`;
    await expectView(await call("PUT", `${path}/final`, { token, body: { slot: D1 } }));
    const { event } = await expectView(await call("PATCH", path, { token, body }));
    expect(event.finalSlot).toBe(finalSlot);
  });

  it("never ends with a final date that a simultaneous edit took away", async () => {
    const { eventId, token } = await create();
    const path = `/api/events/${eventId}`;
    for (let round = 0; round < 5; round++) {
      await expectView(await call("PATCH", path, { token, body: { dates: [D1, D2] } }));
      await Promise.all([
        call("PATCH", path, { token, body: { dates: [D2] } }),
        call("PUT", `${path}/final`, { token, body: { slot: D1 } }),
      ]);
      const { event } = await view(eventId);
      expect(event).toMatchObject({ dates: [D2], finalSlot: null });
    }
  });

  it("removes a participant, whose token stops working", async () => {
    const { eventId, token } = await create();
    const zoe = await join(eventId, "Zoe");
    const path = `/api/events/${eventId}/participants`;
    const removed = await call("DELETE", `${path}/${zoe.participantId}`, { token });
    expect(removed.status).toBe(204);
    expect((await view(eventId, zoe.token)).me).toBeNull();
    const body = { name: "Zoe", answers: {} };
    const save = await call("PUT", `${path}/me`, { token: zoe.token, body });
    await expectError(save, 401, "unauthorised");
    const again = await call("DELETE", `${path}/${zoe.participantId}`, { token });
    await expectError(again, 404, "not_found");
    await join(eventId, "Zoe");
  });

  it("cannot leave", async () => {
    const { eventId, participantId, token } = await create();
    const path = `/api/events/${eventId}/participants/${participantId}`;
    await expectError(await call("DELETE", path, { token }), 403, "forbidden");
  });

  it("deletes the event and everything in it", async () => {
    const { eventId, token } = await create();
    await join(eventId, "Zoe");
    expect((await call("DELETE", `/api/events/${eventId}`, { token })).status).toBe(204);
    await expectError(await call("GET", `/api/events/${eventId}`), 404, "not_found");
    const left = await env.DB.prepare("SELECT count(*) AS n FROM participants WHERE event_id = ?")
      .bind(eventId)
      .first("n");
    expect(left).toBe(0);
  });
});

describe("permissions", () => {
  it("lets someone leave but not remove anyone else", async () => {
    const { eventId } = await create();
    const zoe = await join(eventId, "Zoe");
    const bob = await join(eventId, "Bob");
    const path = `/api/events/${eventId}/participants`;
    const others = await call("DELETE", `${path}/${bob.participantId}`, { token: zoe.token });
    await expectError(others, 403, "forbidden");
    const own = await call("DELETE", `${path}/${zoe.participantId}`, { token: zoe.token });
    expect(own.status).toBe(204);
    expect((await view(eventId)).participants.map((p) => p.name)).toEqual(["Ada", "Bob"]);
  });

  it.each<[string, string, unknown]>([
    ["PATCH", "", { title: "Mine now" }],
    ["PUT", "/final", { slot: D1 }],
    ["DELETE", "", undefined],
    ["DELETE", "/participants/HOST", undefined],
  ])("%s %s is for this event's host", async (method, suffix, body) => {
    const { eventId, participantId } = await create();
    const other = await create();
    const zoe = await join(eventId, "Zoe");
    const path = `/api/events/${eventId}${suffix.replace("HOST", participantId)}`;
    await expectError(await call(method, path, { body }), 401, "unauthorised");
    for (const token of ["nonsense", other.token]) {
      await expectError(await call(method, path, { token, body }), 401, "unauthorised");
    }
    await expectError(await call(method, path, { token: zoe.token, body }), 403, "forbidden");
    const { event, participants } = await view(eventId);
    expect(event).toMatchObject({ title: "Picnic", finalSlot: null });
    expect(participants).toHaveLength(2);
  });

  it("keeps tokens to their own event", async () => {
    const { eventId, participantId } = await create();
    const other = await create();
    expect((await view(eventId, other.token)).me).toBeNull();
    const body = { name: "Ada", answers: { [D1]: "busy" } };
    const path = `/api/events/${eventId}/participants/me`;
    await expectError(await call("PUT", path, { body }), 401, "unauthorised");
    await expectError(await call("PUT", path, { token: other.token, body }), 401, "unauthorised");
    const theirs = `/api/events/${other.eventId}/participants/${participantId}`;
    await expectError(await call("DELETE", theirs, { token: other.token }), 404, "not_found");
    expect((await view(eventId)).participants[0]?.answers).toEqual({});
  });
});

describe("errors", () => {
  it.each([
    ["GET", "/api/events/nope"],
    ["PATCH", "/api/events/nope"],
    ["PUT", "/api/events/nope/final"],
    ["DELETE", "/api/events/nope"],
    ["POST", "/api/events/nope/participants"],
    ["PUT", "/api/events/nope/participants/me"],
    ["DELETE", "/api/events/nope/participants/nope"],
    ["GET", "/api/nope"],
    ["GET", "/api/events"],
  ])("%s %s is not found", async (method, path) => {
    await expectError(await call(method, path), 404, "not_found");
  });

  it("limits POST requests from one address only", async () => {
    const ip = "203.0.113.7";
    // Twice the limit and one more, so that it trips even across two one-minute windows.
    const responses = await Promise.all(
      Array.from({ length: 121 }, () => call("POST", "/api/events", { ip, body: {} })),
    );
    const limited = responses.find((response) => response.status === 429);
    if (!limited) throw new Error("The limit never tripped");
    expect(limited.headers.get("Retry-After")).toBe("60");
    await expectError(limited, 429, "rate_limited");
    await expectError(await call("GET", "/api/events/nope", { ip }), 404, "not_found");
    await create();
  });

  it("hides unexpected failures, and logs them without the link or token", async () => {
    const { eventId, token } = await create();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await env.DB.exec("ALTER TABLE events RENAME TO missing");
    const response = await call("GET", `/api/events/${eventId}`, { token });
    await env.DB.exec("ALTER TABLE missing RENAME TO events");
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    await expectError(response, 500, "internal");
    expect(logged).toContain("GET /api/events/:id");
    expect(logged).toContain("no such table");
    expect(logged).not.toContain(eventId);
    expect(logged).not.toContain(token);
  });
});
