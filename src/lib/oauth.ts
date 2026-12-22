import crypto from "crypto";
import { prisma } from "./prisma";

export const SWIGGY_AUTH_BASE = "https://mcp.swiggy.com/auth";
export const SWIGGY_REGISTER_URL = `${SWIGGY_AUTH_BASE}/register`;
export const SWIGGY_AUTHORIZE_URL = `${SWIGGY_AUTH_BASE}/authorize`;
export const SWIGGY_TOKEN_URL = `${SWIGGY_AUTH_BASE}/token`;
export const SWIGGY_SCOPE = "mcp:tools";

export function getRedirectUri(origin?: string): string {
  const base = origin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/auth/callback`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string; state: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("hex");
  return { codeVerifier, codeChallenge, state };
}

export async function getOrCreateOAuthSession() {
  try {
    return await prisma.oAuthSession.upsert({
      where: { id: "swiggy-default" },
      update: {},
      create: {
        id: "swiggy-default",
        selectedAddressId: "addr-nmims-block-c",
        selectedAddressLabel: "Hostel Block C Main Gate • NMIMS Shirpur",
      },
    });
  } catch {
    return {
      id: "swiggy-default",
      clientId: null,
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      codeVerifier: null,
      oauthState: null,
      selectedAddressId: "addr-nmims-block-c",
      selectedAddressLabel: "Hostel Block C Main Gate • NMIMS Shirpur",
      updatedAt: new Date(),
    };
  }
}

export async function registerDynamicClient(redirectUri: string): Promise<{ clientId: string; registeredLive: boolean }> {
  const existing = await getOrCreateOAuthSession();
  if (existing.clientId) {
    return { clientId: existing.clientId, registeredLive: true };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(SWIGGY_REGISTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_name: "Swiggy Care-Drop Studio",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: SWIGGY_SCOPE,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`DCR failed (${res.status}): ${errText || res.statusText}`);
    }

    const data = (await res.json()) as { client_id?: string };
    if (!data.client_id) {
      throw new Error("DCR response missing client_id");
    }

    await prisma.oAuthSession.update({
      where: { id: "swiggy-default" },
      data: { clientId: data.client_id },
    });

    return { clientId: data.client_id, registeredLive: true };
  } finally {
    clearTimeout(timeout);
  }
}

export async function buildSwiggyAuthorizationUrl(origin?: string) {
  const redirectUri = getRedirectUri(origin);
  const { clientId } = await registerDynamicClient(redirectUri);
  const { codeVerifier, codeChallenge, state } = generatePkcePair();

  await prisma.oAuthSession.update({
    where: { id: "swiggy-default" },
    data: {
      codeVerifier,
      oauthState: state,
    },
  });

  const url = new URL(SWIGGY_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", SWIGGY_SCOPE);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);

  return { authorizeUrl: url.toString(), clientId, state };
}

export async function exchangeAuthorizationCode(code: string, state: string, origin?: string) {
  const session = await getOrCreateOAuthSession();
  if (!session.clientId || !session.codeVerifier) {
    throw new Error("Missing OAuth client_id or PKCE code_verifier in SQLite session.");
  }
  if (session.oauthState && session.oauthState !== state) {
    throw new Error("OAuth state mismatch. Please retry Swiggy OAuth connection.");
  }

  const redirectUri = getRedirectUri(origin);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: session.clientId,
    code_verifier: session.codeVerifier,
  });

  const res = await fetch(SWIGGY_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Token exchange failed (${res.status}): ${errText}`);
  }

  const tokenData = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  const expiresAt = new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000);

  return prisma.oAuthSession.update({
    where: { id: "swiggy-default" },
    data: {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? session.refreshToken,
      expiresAt,
      codeVerifier: null,
      oauthState: null,
    },
  });
}

export async function refreshSwiggyAccessToken(): Promise<string | null> {
  const session = await getOrCreateOAuthSession();
  if (!session.refreshToken || !session.clientId) {
    return null;
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
    client_id: session.clientId,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(SWIGGY_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const tokenData = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!tokenData.access_token) {
      return null;
    }

    const expiresAt = new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000);
    await prisma.oAuthSession.update({
      where: { id: "swiggy-default" },
      data: {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? session.refreshToken,
        expiresAt,
      },
    });

    return tokenData.access_token;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getValidAccessToken(): Promise<string | null> {
  const session = await getOrCreateOAuthSession();
  if (!session.accessToken) return null;

  if (session.expiresAt && session.expiresAt.getTime() <= Date.now() + 30_000) {
    const refreshed = await refreshSwiggyAccessToken();
    return refreshed ?? session.accessToken;
  }

  return session.accessToken;
}
