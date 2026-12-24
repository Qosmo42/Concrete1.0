/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Me } from "../api/types";
import { AuthContext, type AuthValue } from "./context";
import { RequireAuth, RequirePermission } from "./guards";
import { allows } from "./permissions";

afterEach(cleanup);

function value(over: Partial<AuthValue>): AuthValue {
  const permissions = over.permissions ?? [];
  const me = over.me ?? null;
  return {
    status: "anonymous",
    me,
    user: null,
    workspace: null,
    role: null,
    permissions,
    hasAccess: false,
    can: (p) => allows(permissions, p),
    canAny: (ps) => allows(permissions, ps),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    setMe: vi.fn(),
    ...over,
  };
}

function Where() {
  const l = useLocation();
  return createElement("div", { "data-testid": "where" }, l.pathname + l.search);
}

function renderAt(path: string, auth: AuthValue, element: ReactNode) {
  return render(
    createElement(
      AuthContext.Provider,
      { value: auth },
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: "/login", element: createElement(Where) }),
          createElement(Route, { path: "*", element }),
        ),
      ),
    ),
  );
}

const me = {} as Me;
const signedIn = (permissions: AuthValue["permissions"]) =>
  value({
    status: "authenticated",
    me,
    permissions,
    hasAccess: permissions.length > 0,
    user: {
      id: "u",
      displayName: "Ann",
      email: null,
      avatarUrl: null,
      discordLinked: false,
      discordUsername: null,
      alias: null,
      preferences: {},
    },
  });

describe("RequireAuth", () => {
  it("redirects anonymous users to /login with the intended destination", () => {
    renderAt(
      "/tickets/abc?x=1",
      value({}),
      createElement(RequireAuth, null, createElement("p", null, "secret")),
    );
    expect(screen.getByTestId("where").textContent).toBe("/login?next=%2Ftickets%2Fabc%3Fx%3D1");
    expect(screen.queryByText("secret")).toBeNull();
  });

  it("renders children for users with access", () => {
    renderAt(
      "/inbox",
      signedIn(["tickets.read"]),
      createElement(RequireAuth, null, createElement("p", null, "secret")),
    );
    expect(screen.getByText("secret")).toBeTruthy();
  });

  it("shows the waiting screen when signed in without access", () => {
    renderAt(
      "/",
      signedIn([]),
      createElement(RequireAuth, null, createElement("p", null, "secret")),
    );
    expect(screen.getByText(/Waiting for an administrator/)).toBeTruthy();
    expect(screen.queryByText("secret")).toBeNull();
  });
});

describe("RequirePermission", () => {
  it("blocks pages the role cannot use", () => {
    renderAt(
      "/staff",
      signedIn(["tickets.read"]),
      createElement(
        RequirePermission,
        { permission: "staff.read" },
        createElement("p", null, "staff page"),
      ),
    );
    expect(screen.getByText(/don’t have access/)).toBeTruthy();
  });
  it("allows when any permission matches", () => {
    renderAt(
      "/staff",
      signedIn(["staff.read"]),
      createElement(
        RequirePermission,
        { permission: ["staff.manage", "staff.read"] },
        createElement("p", null, "staff page"),
      ),
    );
    expect(screen.getByText("staff page")).toBeTruthy();
  });
});
