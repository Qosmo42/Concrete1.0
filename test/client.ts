import { exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { CreateEventInput, ErrorBody, EventView, Joined } from "../shared/contract.ts";

type Options = { token?: string; body?: unknown; ip?: string; scheme?: "http" | "https" };

/** Sends a request to the Worker. Each has its own IP unless given one, to stay under the limit. */
export function call(method: string, path: string, options: Options = {}): Promise<Response> {
  const { token, body, ip = crypto.randomUUID(), scheme = "https" } = options;
  const headers = new Headers({
    "CF-Connecting-IP": ip,
    "CF-Visitor": JSON.stringify({ scheme }),
  });
  if (token !== undefined) headers.set("Authorization", `Bearer ${token}`);
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
  return exports.default.fetch(`${scheme}://cally.test${path}`, { ...init, redirect: "manual" });
}

export async function expectError(
  response: Response,
  status: number,
  code: ErrorBody["error"]["code"],
  ...fields: string[]
): Promise<void> {
  const { error } = await response.json<ErrorBody>();
  expect({
    status: response.status,
    code: error.code,
    fields: Object.keys(error.fields ?? {}),
  }).toEqual({ status, code, fields });
  expect(error.message).not.toBe("");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
}

export async function expectView(response: Response): Promise<EventView> {
  expect(response.status).toBe(200);
  return response.json<EventView>();
}

export async function create(input: Partial<CreateEventInput> = {}): Promise<Joined> {
  const body: CreateEventInput = {
    title: "Picnic",
    granularity: "day",
    dates: ["2027-01-01", "2027-01-02", "2027-01-03"],
    hostName: "Ada",
    ...input,
  };
  const response = await call("POST", "/api/events", { body });
  expect(response.status).toBe(201);
  return response.json<Joined>();
}

export async function join(eventId: string, name: string, answers = {}): Promise<Joined> {
  const response = await call("POST", `/api/events/${eventId}/participants`, {
    body: { name, answers },
  });
  expect(response.status).toBe(201);
  return response.json<Joined>();
}

export async function view(eventId: string, token?: string): Promise<EventView> {
  return expectView(await call("GET", `/api/events/${eventId}`, token ? { token } : {}));
}
