import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerApi } from "./api";

let server: Server;
let base: string;
const root = resolve(import.meta.dirname, "..");
beforeAll(async () => {
  const app = express(); registerApi(app);
  server = createServer(app);
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("No test port");
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); });
function photo(name: string, type = "image/jpeg") {
  const body = new FormData(); body.append("file", new Blob([readFileSync(resolve(root, "client", "public", "demo", `${name}.jpg`))], { type }), `${name}.jpg`);
  return body;
}
async function decide(attributes: Record<string, unknown> = {}) {
  return fetch(`${base}/api/decide`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ municipality: "sample-a", item: "cardboard", attributes }) });
}
describe("Bin-Truth public REST API", () => {
  it("reports honest version, simulation and health", async () => {
    const response = await fetch(`${base}/api/health`); const body = await response.json();
    expect(response.status).toBe(200); expect(body.ok).toBe(true); expect(body.model_version).toBe("illustrative-v1");
    expect(body.simulation).toBe(true); expect(body.rules_verified).toBe(false); expect(body.temperature).toBe(1);
  });
  it("lists three municipality contracts", async () => {
    const response = await fetch(`${base}/api/municipalities`); const body = await response.json();
    expect(response.status).toBe(200); expect(body).toHaveLength(3); expect(body[0]).toMatchObject({ slug: "sample-a", verified: false });
  });
  it("classifies the original greasy-pizza example", async () => {
    const response = await fetch(`${base}/api/classify`, { method: "POST", body: photo("pizza") });
    const body = await response.json(); expect(response.status).toBe(200);
    expect(body.predictions[0].item).toBe("cardboard"); expect(body.abstain).toBe(false);
    expect(body.suggested_attributes).toEqual({ soiled: true }); expect(body.simulation).toBe(true);
    expect(body.predictions).toHaveLength(3);
    expect(body.predictions[0].prob).toBeGreaterThan(body.predictions[1].prob);
    expect(body.predictions[1].prob).toBeGreaterThan(body.predictions[2].prob);
  });
  it("abstains on the blurred sample and on arbitrary images", async () => {
    const response = await fetch(`${base}/api/classify`, { method: "POST", body: photo("ambiguous") });
    const json = await response.json();
    expect(response.status).toBe(200); expect(json.abstain).toBe(true); expect(json.predictions[0].prob).toBeLessThan(json.tau);
    const bytes = readFileSync(resolve(root, "client/public/demo/bottle.jpg"));
    bytes[bytes.length - 1] ^= 1;
    const form = new FormData(); form.append("file", new Blob([bytes], { type: "image/jpeg" }), "arbitrary.jpg");
    const arbitraryResponse = await fetch(`${base}/api/classify`, { method: "POST", body: form }); const arbitrary = await arbitraryResponse.json();
    expect(arbitraryResponse.status).toBe(200); expect(arbitrary.abstain).toBe(true);
  });
  it("rejects text files with a clear 415", async () => {
    const form = new FormData(); form.append("file", new Blob(["hello"], { type: "text/plain" }), "x.txt");
    const response = await fetch(`${base}/api/classify`, { method: "POST", body: form }); expect(response.status).toBe(415);
  });
  it("rejects files over 6 MB with 413", async () => {
    const form = new FormData(); form.append("file", new Blob([new Uint8Array(6 * 1024 * 1024 + 1)], { type: "image/jpeg" }), "big.jpg");
    const response = await fetch(`${base}/api/classify`, { method: "POST", body: form }); expect(response.status).toBe(413);
  });
  it("rejects mislabelled corrupt images", async () => {
    const form = new FormData(); form.append("file", new Blob(["not an image"], { type: "image/jpeg" }), "bad.jpg");
    const response = await fetch(`${base}/api/classify`, { method: "POST", body: form }); expect(response.status).toBe(415);
  });
  it("asks for a relevant missing detail", async () => {
    const response = await decide(); const body = await response.json();
    expect(response.status).toBe(200); expect(body).toMatchObject({ status: "need_info", bin: null, ask: [{ attribute: "soiled" }] });
  });
  it("decides with known attributes", async () => {
    const response = await decide({ soiled: true }); const body = await response.json();
    expect(response.status).toBe(200); expect(body.status).toBe("ok"); expect(body.bin.id).toBe("residual");
    expect(body.citation.quote_en).toBeTruthy();
  });
  it("does not accept string booleans", async () => {
    expect((await decide({ soiled: "false" })).status).toBe(422);
  });
  it("rejects unknown municipalities and classes", async () => {
    const response = await fetch(`${base}/api/decide`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ municipality: "nowhere", item: "paper", attributes: {} }) });
    expect(response.status).toBe(404);
    const unknown = await fetch(`${base}/api/decide`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ municipality: "sample-a", item: "pizza", attributes: {} }) });
    expect(unknown.status).toBe(422);
  });
  it("compares three different bins for the same item", async () => {
    const response = await fetch(`${base}/api/compare?item=cardboard&soiled=true`); const body = await response.json();
    expect(response.status).toBe(200); expect(body.map((city: { bin: { id: string } }) => city.bin.id)).toEqual(["residual", "paper", "residual"]);
    expect(new Set(body.map((city: { citation: { quote: string } }) => city.citation.quote)).size).toBe(3);
  });
  it("rejects invalid compare filters", async () => {
    expect((await fetch(`${base}/api/compare?item=cardboard&soiled=maybe`)).status).toBe(422);
  });
  it("does not grant wildcard CORS by default", async () => {
    const response = await fetch(`${base}/api/health`, { headers: { Origin: "https://untrusted.example" } });
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("does not leak stack traces for unknown routes", async () => {
    const response = await fetch(`${base}/api/does-not-exist`); const body = await response.json();
    expect(response.status).toBe(404); expect(body).toEqual({ error: "not_found", detail: "This API route does not exist." });
  });
  it("does not expose an image through the API", async () => {
    expect((await fetch(`${base}/api/classify`)).status).toBe(404);
    expect((await fetch(`${base}/api/does-not-exist`)).headers.get("content-type")).toContain("application/json");
  });
});
