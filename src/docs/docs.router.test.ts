import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../app.ts";

describe("GET /docs", () => {
  it("shows the page without a session", async () => {
    const res = await request(app).get("/docs/");

    expect(res.status).toBe(200);
    expect(res.text).toContain("swagger-ui-bundle.js");
  });

  it("serves every file the page loads", async () => {
    const page = await request(app).get("/docs/");
    const files = [...page.text.matchAll(/(?:src|href)="\.\/([^"]+)"/g)];

    expect(files.length).toBeGreaterThan(0);
    for (const [, file] of files) {
      const res = await request(app).get(`/docs/${file}`);
      expect(res.status, file).toBe(200);
    }
  });

  it.each([
    ["get", "/docs/nope"],
    ["get", "/docs/openapi.yml"],
    ["get", "/docs/index.html"],
    ["get", "/docs/index%2Ehtml"],
    ["get", "/docs/swagger-initializer.js"],
    ["get", "/docs/nope/swagger-ui-init.js"],
    ["post", "/docs/swagger-ui-init.js"],
    ["post", "/docs/"],
    ["delete", "/docs/openapi.yaml"],
  ] as const)("answers 404 to %s %s", async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Route not found" });
  });

  it("points the page to the description", async () => {
    const res = await request(app).get("/docs/swagger-ui-init.js");

    expect(res.status).toBe(200);
    expect(res.text).toContain("/docs/openapi.yaml");
  });

  it("serves the description file without a session", async () => {
    const res = await request(app).get("/docs/openapi.yaml");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("yaml");
  });
});
