import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";

// An agent keeps the session cookie between requests, like a browser.
let agent = request.agent(app);

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();

  agent = request.agent(app);
  await agent
    .post("/auth/register")
    .send({ email: "user@example.com", password: "password123" });
});

describe("POST /media", () => {
  it("creates an item with the planned status by default", async () => {
    const res = await agent
      .post("/media")
      .send({ title: "Dune", type: "book" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: "Dune",
      type: "book",
      status: "planned",
      rating: null,
      completedAt: null,
    });
  });

  it("sets the completion date when creating a completed item", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed", rating: 5 });

    const item = await prisma.mediaItem.findFirstOrThrow();
    expect(item.completedAt).toBeInstanceOf(Date);
  });

  it("rejects an item without a title", async () => {
    const res = await agent.post("/media").send({ type: "book" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.title");
  });
});

describe("GET /media/:id", () => {
  it("returns an item by id", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: item.id, title: "Dune" });
  });

  it("returns 404 for an item that does not exist", async () => {
    const res = await agent.get("/media/999999");

    expect(res.status).toBe(404);
  });
});

describe("PATCH /media/:id", () => {
  it("updates the title of an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent
      .patch(`/media/${item.id}`)
      .send({ title: "Dune Messiah" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Dune Messiah", type: "book" });
  });

  it("rejects an empty update", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({});

    expect(res.status).toBe(400);
  });
});

describe("DELETE /media/:id", () => {
  it("deletes an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(204);
    expect(await prisma.mediaItem.count()).toBe(0);
  });
});

describe("GET /media", () => {
  it("returns 401 without a session", async () => {
    const res = await request(app).get("/media");

    expect(res.status).toBe(401);
  });

  it("lists the newest items first by default", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Third" }, { title: "Second" }, { title: "First" }],
    });
  });

  it("filters items by status", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed" });
    await agent
      .post("/media")
      .send({ title: "Hades", type: "game", status: "planned" });

    const res = await agent.get("/media?status=completed");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });

  it("returns the requested page with the totals", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media?page=2&perPage=2");

    expect(res.body).toMatchObject({
      items: [{ title: "First" }],
      page: 2,
      perPage: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });

  describe("sorted by rating", () => {
    beforeEach(async () => {
      const items = [
        { title: "Planned", status: "planned" },
        { title: "Old three", status: "completed", rating: 3 },
        { title: "Five", status: "completed", rating: 5 },
        { title: "Unrated", status: "completed" },
        { title: "New three", status: "completed", rating: 3 },
        { title: "One", status: "completed", rating: 1 },
      ];
      for (const item of items) {
        await agent.post("/media").send({ ...item, type: "book" });
      }
    });

    async function titles(query: string): Promise<string[]> {
      const res = await agent.get(`/media?${query}`);
      expect(res.status).toBe(200);
      const { items } = res.body as { items: { title: string }[] };
      return items.map((item) => item.title);
    }

    const highestFirst = [
      "Five",
      "New three",
      "Old three",
      "One",
      "Unrated",
      "Planned",
    ];

    it.each(["sort=rating", "sort=rating&order=desc", "sort=rating&ordr=asc"])(
      "puts the highest rating first for %s",
      async (query) => {
        expect(await titles(query)).toEqual(highestFirst);
      },
    );

    it("puts the lowest rating first and unrated items last", async () => {
      expect(await titles("sort=rating&order=asc")).toEqual([
        "One",
        "New three",
        "Old three",
        "Five",
        "Unrated",
        "Planned",
      ]);
    });

    it("sorts the whole list before splitting it into pages", async () => {
      expect(await titles("sort=rating&perPage=4&page=2")).toEqual(
        highestFirst.slice(4),
      );
    });

    it("works together with the status filter", async () => {
      expect(await titles("sort=rating&status=completed")).toEqual(
        highestFirst.slice(0, 5),
      );
    });

    it.each([
      ["sort=title", "sort"],
      ["sort=", "sort"],
      ["sort=rating&order=up", "order"],
      ["order=asc", "order"],
      ["sotr=rating&order=asc", "order"],
    ])("rejects %s", async (query, field) => {
      const res = await agent.get(`/media?${query}`);

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty(`errors.${field}`);
    });
  });

  describe("filtered by type", () => {
    beforeEach(async () => {
      const items = [
        { title: "Book three", type: "book", status: "completed", rating: 3 },
        { title: "Movie", type: "movie", status: "completed", rating: 4 },
        { title: "Book five", type: "book", status: "completed", rating: 5 },
        { title: "Series", type: "series" },
        { title: "Book planned", type: "book" },
      ];
      for (const item of items) {
        await agent.post("/media").send(item);
      }
    });

    async function list(query: string) {
      const res = await agent.get(`/media?${query}`);
      expect(res.status).toBe(200);
      const body = res.body as {
        items: { title: string }[];
        totalItems: number;
        totalPages: number;
      };
      return { ...body, items: body.items.map((item) => item.title) };
    }

    const books = ["Book planned", "Book five", "Book three"];

    it.each([
      ["type=book", books],
      ["type=movie", ["Movie"]],
      ["type=series", ["Series"]],
      ["type=book&status=completed", ["Book five", "Book three"]],
      ["type=book&sort=rating", ["Book five", "Book three", "Book planned"]],
      [
        "type=book&sort=rating&order=asc",
        ["Book three", "Book five", "Book planned"],
      ],
    ])("returns the matching items for %s", async (query, expected) => {
      expect(await list(query)).toMatchObject({
        items: expected,
        totalItems: expected.length,
      });
    });

    it("returns games only for type=game", async () => {
      await agent.post("/media").send({ title: "Game", type: "game" });

      expect(await list("type=game")).toMatchObject({ items: ["Game"] });
    });

    it.each(["", "tpye=book"])(
      "returns every type for the query '%s'",
      async (query) => {
        expect(await list(query)).toMatchObject({ totalItems: 5 });
      },
    );

    it("filters and sorts before splitting into pages", async () => {
      expect(
        await list("type=book&sort=rating&perPage=2&page=2"),
      ).toMatchObject({
        items: ["Book planned"],
        totalItems: 3,
        totalPages: 2,
      });
    });

    it("returns an empty page when no item matches", async () => {
      expect(await list("type=game")).toMatchObject({
        items: [],
        totalItems: 0,
        totalPages: 0,
      });
    });

    it.each([
      "type=podcast",
      "type=movies",
      "type=Book",
      "type=",
      "type=%20book",
      "type=book%20",
      "type=book,movie",
      "type=book&type=movie",
    ])("rejects %s", async (query) => {
      const res = await agent.get(`/media?${query}`);

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("errors.type");
    });
  });

  it("rejects an invalid page number", async () => {
    const res = await agent.get("/media?page=0");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.page");
  });
});

describe("another user's items", () => {
  beforeEach(async () => {
    const otherAgent = request.agent(app);
    await otherAgent
      .post("/auth/register")
      .send({ email: "other@example.com", password: "password123" });
    await otherAgent.post("/media").send({ title: "Hades", type: "game" });
  });

  it("returns 404 when reading another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(404);
  });

  it("returns 404 and changes nothing when updating another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({ title: "Mine" });

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.findFirstOrThrow()).toEqual(item);
  });

  it("returns 404 and keeps the item when deleting another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.count()).toBe(1);
  });

  it("lists only the user's own items", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });
});
