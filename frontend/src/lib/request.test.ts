import { describe, expect, it } from "vitest";
import { MASK, type EndpointDetail, type HistoryDetail, type SavedRequest } from "./api";
import {
  cleanRows,
  draftFromEndpoint,
  draftFromHistory,
  draftFromSaved,
  emptyAuth,
  emptyDraft,
  hasMaskedValues,
  HTTP_METHODS,
  isValidHttpUrl,
  normaliseAuth,
  payloadFromEndpoint,
  payloadFromSaved,
  previewUrl,
  splitUrlQuery,
  toRequestPayload,
} from "./request";

describe("auth helpers", () => {
  it("provides sensible defaults for an empty auth config", () => {
    expect(emptyAuth()).toEqual({
      type: "none",
      token: "",
      username: "",
      password: "",
      api_key_name: "X-API-Key",
      api_key_value: "",
      api_key_in: "header",
    });
  });

  it("normalises partial or unknown auth configs", () => {
    expect(normaliseAuth(undefined)).toEqual(emptyAuth());
    expect(normaliseAuth({ type: "made-up" as never }).type).toBe("none");
    const apiKey = normaliseAuth({ type: "api_key", api_key_in: "query", api_key_name: "" });
    expect(apiKey.type).toBe("api_key");
    expect(apiKey.api_key_in).toBe("query");
    expect(apiKey.api_key_name).toBe("X-API-Key");
  });
});

describe("splitUrlQuery", () => {
  it("splits the base URL from decoded query rows and drops the fragment", () => {
    const { base, query } = splitUrlQuery("https://api.example.com/v1/items?limit=10&q=hello+world&flag#section");
    expect(base).toBe("https://api.example.com/v1/items");
    expect(query).toEqual([
      { key: "limit", value: "10", enabled: true },
      { key: "q", value: "hello world", enabled: true },
      { key: "flag", value: "", enabled: true },
    ]);
  });

  it("returns the URL unchanged when there is no query string", () => {
    expect(splitUrlQuery(" https://api.example.com/v1/items ")).toEqual({ base: "https://api.example.com/v1/items", query: [] });
    expect(splitUrlQuery("")).toEqual({ base: "", query: [] });
  });

  it("keeps undecodable values as-is instead of throwing", () => {
    const { query } = splitUrlQuery("https://api.example.com/?q=%E0%A4%A");
    expect(query[0]).toEqual({ key: "q", value: "%E0%A4%A", enabled: true });
  });
});

describe("cleanRows", () => {
  it("drops rows without a key and normalises values", () => {
    const rows = cleanRows([
      { key: "Accept", value: "application/json" },
      { key: "  ", value: "ignored" },
      { key: "X-Disabled", value: "1", enabled: false },
      { key: "X-Empty", value: undefined as unknown as string },
    ]);
    expect(rows).toEqual([
      { key: "Accept", value: "application/json", enabled: true },
      { key: "X-Disabled", value: "1", enabled: false },
      { key: "X-Empty", value: "", enabled: true },
    ]);
  });

  it("flags masked values so the UI can warn about them", () => {
    const rows = cleanRows([{ key: "Authorization", value: `Bearer ${MASK}` }, { key: "X-Key", value: "abc", masked: true }]);
    expect(rows.every((row) => row.masked === true)).toBe(true);
  });

  it("handles null input", () => {
    expect(cleanRows(null)).toEqual([]);
  });
});

describe("toRequestPayload", () => {
  it("includes a body only when it has content and a body type", () => {
    const draft = { ...emptyDraft(), method: "post", url: " https://api.example.com/v1/items ", body: '{"name":"Ada"}', bodyType: "json" as const };
    const payload = toRequestPayload(draft);
    expect(payload.method).toBe("POST");
    expect(payload.url).toBe("https://api.example.com/v1/items");
    expect(payload.body).toBe('{"name":"Ada"}');
    expect(payload.body_type).toBe("json");
  });

  it("clears the body when it is blank or the type is none", () => {
    const blank = toRequestPayload({ ...emptyDraft(), body: "   ", bodyType: "json" });
    expect(blank.body).toBe("");
    expect(blank.body_type).toBe("none");

    const disabled = toRequestPayload({ ...emptyDraft(), body: '{"a":1}', bodyType: "none" });
    expect(disabled.body).toBe("");
    expect(disabled.body_type).toBe("none");
  });

  it("removes rows without keys from headers and query", () => {
    const payload = toRequestPayload({
      ...emptyDraft(),
      headers: [{ key: "Accept", value: "*/*" }, { key: "", value: "nope" }],
      query: [{ key: "limit", value: "5" }, { key: " ", value: "nope" }],
    });
    expect(payload.headers).toEqual([{ key: "Accept", value: "*/*", enabled: true }]);
    expect(payload.query).toEqual([{ key: "limit", value: "5", enabled: true }]);
  });

  it("lists the supported HTTP methods", () => {
    expect(HTTP_METHODS).toContain("GET");
    expect(HTTP_METHODS).toContain("PATCH");
    expect(HTTP_METHODS).not.toContain("CONNECT");
  });
});

describe("hasMaskedValues", () => {
  it("detects the mask in headers, query or body", () => {
    expect(hasMaskedValues({ headers: [{ key: "X-API-Key", value: MASK }], query: [], body: "" })).toBe(true);
    expect(hasMaskedValues({ headers: [], query: [{ key: "api_key", value: `x${MASK}y` }], body: "" })).toBe(true);
    expect(hasMaskedValues({ headers: [], query: [], body: `{"token":"${MASK}"}` })).toBe(true);
  });

  it("does not flag real values or a plain Authorization header", () => {
    expect(hasMaskedValues({ headers: [{ key: "Authorization", value: "Bearer live-token" }], query: [], body: '{"ok":true}' })).toBe(false);
    expect(hasMaskedValues({ headers: [], query: [], body: "" })).toBe(false);
  });
});

describe("previewUrl", () => {
  it("appends enabled query rows with URL encoding", () => {
    const url = previewUrl({
      url: "https://api.example.com/v1/items",
      query: [
        { key: "q", value: "red shoes" },
        { key: "limit", value: "5" },
        { key: "skipped", value: "1", enabled: false },
      ],
    });
    expect(url).toBe("https://api.example.com/v1/items?q=red%20shoes&limit=5");
  });

  it("uses & when the URL already has a query string and returns the base otherwise", () => {
    expect(previewUrl({ url: "https://api.example.com/v1/items?page=2", query: [{ key: "limit", value: "5" }] })).toBe(
      "https://api.example.com/v1/items?page=2&limit=5",
    );
    expect(previewUrl({ url: "https://api.example.com/v1/items", query: [] })).toBe("https://api.example.com/v1/items");
  });
});

describe("isValidHttpUrl", () => {
  it("accepts absolute http and https URLs only", () => {
    expect(isValidHttpUrl("https://api.example.com/v1")).toBe(true);
    expect(isValidHttpUrl("http://localhost:8080/health")).toBe(true);
    expect(isValidHttpUrl("ftp://api.example.com")).toBe(false);
    expect(isValidHttpUrl("api.example.com/v1")).toBe(false);
    expect(isValidHttpUrl("")).toBe(false);
  });
});

function endpointDetail(overrides: Partial<EndpointDetail> = {}): EndpointDetail {
  return {
    id: 1,
    source_id: 1,
    source_kind: "openapi",
    source_name: "Demo API",
    host: "api.example.com",
    method: "POST",
    path: "/v1/orders",
    url: "https://api.example.com/v1/orders?dry_run=true",
    summary: "Create order",
    description: "",
    tag: "Orders",
    saved: false,
    occurrences: 1,
    status_code: 201,
    response_content_type: "application/json",
    auth_scheme: "bearer",
    has_response: true,
    response_size: 120,
    created_at: "2026-01-04T10:00:00Z",
    raw_path: "/v1/orders",
    query: [{ key: "dry_run", value: "true", enabled: true }],
    headers: [{ key: "Content-Type", value: "application/json", enabled: true }],
    body: '{"sku":"ABC"}',
    body_type: "json",
    request_json: { sku: "ABC" },
    response_headers: [],
    response_body: "{}",
    response_json: {},
    auth: { scheme: "bearer", location: "header", name: "Authorization", description: "" },
    request_shape: null,
    response_shape: null,
    ...overrides,
  };
}

function savedRequest(overrides: Partial<SavedRequest> = {}): SavedRequest {
  return {
    id: 7,
    collection_id: 3,
    name: "Create order",
    method: "POST",
    url: "https://api.example.com/v1/orders",
    headers: [{ key: "X-API-Key", value: MASK, enabled: true, masked: true }],
    query: [{ key: "dry_run", value: "true", enabled: true }],
    body: '{"sku":"ABC"}',
    body_type: "json",
    auth: { type: "bearer", token: MASK },
    created_at: "2026-01-04T10:00:00Z",
    updated_at: "2026-01-04T10:00:00Z",
    ...overrides,
  };
}

describe("draftFromEndpoint", () => {
  it("prefers structured query rows and resets auth", () => {
    const draft = draftFromEndpoint(
      endpointDetail({ query: [{ key: "dry_run", value: "true", enabled: true }, { key: "page", value: "2", enabled: true }] }),
    );
    expect(draft.method).toBe("POST");
    expect(draft.url).toBe("https://api.example.com/v1/orders");
    expect(draft.query.map((row) => row.key)).toEqual(["dry_run", "page"]);
    expect(draft.auth).toEqual(emptyAuth());
    expect(draft.bodyType).toBe("json");
    expect(draft.name).toBe("Create order");
  });

  it("falls back to the query embedded in the URL", () => {
    const draft = draftFromEndpoint(endpointDetail({ query: [] }));
    expect(draft.query).toEqual([{ key: "dry_run", value: "true", enabled: true }]);
  });
});

describe("draftFromSaved", () => {
  it("keeps masked rows flagged and normalises auth", () => {
    const draft = draftFromSaved(savedRequest());
    expect(draft.name).toBe("Create order");
    expect(draft.headers[0].masked).toBe(true);
    expect(draft.auth.type).toBe("bearer");
    expect(draft.auth.token).toBe(MASK);
    expect(hasMaskedValues(draft)).toBe(true);
  });
});

describe("draftFromHistory", () => {
  it("uses the stored request snapshot", () => {
    const detail: HistoryDetail = {
      id: 11,
      method: "GET",
      url: "https://api.example.com/v1/orders?limit=3",
      status_code: 200,
      duration_ms: 42,
      size_bytes: 10,
      error: null,
      created_at: "2026-01-04T10:00:00Z",
      ok: true,
      request: {
        headers: [{ key: "Accept", value: "application/json", enabled: true }],
        query: [{ key: "limit", value: "3", enabled: true }],
        body: "",
        body_type: "none",
        auth: { type: "none" },
      },
      response_headers: [],
      response_body: "[]",
      response_content_type: "application/json",
    };
    const draft = draftFromHistory(detail);
    expect(draft.method).toBe("GET");
    expect(draft.url).toBe("https://api.example.com/v1/orders");
    expect(draft.query).toEqual([{ key: "limit", value: "3", enabled: true }]);
    expect(draft.headers).toEqual([{ key: "Accept", value: "application/json", enabled: true }]);
    expect(draft.bodyType).toBe("none");
  });
});

describe("payload builders", () => {
  it("builds a payload from endpoint details", () => {
    const payload = payloadFromEndpoint(endpointDetail());
    expect(payload.method).toBe("POST");
    expect(payload.body).toBe('{"sku":"ABC"}');
    expect(payload.body_type).toBe("json");
    expect(payload.query).toEqual([{ key: "dry_run", value: "true", enabled: true }]);
  });

  it("names the payload after the saved request", () => {
    const payload = payloadFromSaved(savedRequest({ name: "Checkout · create order" }));
    expect(payload.name).toBe("Checkout · create order");
    expect(payload.url).toBe("https://api.example.com/v1/orders");
    expect(payload.body).toBe('{"sku":"ABC"}');
    expect(payload.headers?.[0].value).toBe(MASK);
  });
});
