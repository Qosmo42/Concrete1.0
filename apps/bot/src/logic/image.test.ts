/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { resolveAssetUrl } from "./image";

describe("resolveAssetUrl", () => {
  const app = "http://localhost:8080";
  const api = "http://api:3000";
  it("routes uploaded files to the internal API address", () => {
    expect(resolveAssetUrl(`${app}/api/v1/uploads/abc.png`, app, api)).toBe(
      "http://api:3000/api/v1/uploads/abc.png",
    );
  });
  it("tolerates trailing slashes in config", () => {
    expect(resolveAssetUrl(`${app}/api/v1/uploads/x.png`, `${app}/`, `${api}/`)).toBe(
      "http://api:3000/api/v1/uploads/x.png",
    );
  });
  it("leaves other URLs alone", () => {
    expect(resolveAssetUrl("https://cdn.example.com/a.png", app, api)).toBe(
      "https://cdn.example.com/a.png",
    );
  });
});
