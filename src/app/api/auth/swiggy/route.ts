import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CAMPUS_LOCATIONS } from "@/lib/catalog";
import { buildSwiggyAuthorizationUrl, getOrCreateOAuthSession } from "@/lib/oauth";
import { prisma } from "@/lib/prisma";

const UpdateAuthSchema = z.object({
  action: z.enum(["select_address", "disconnect", "connect"]).optional(),
  selectedAddressId: z.string().optional(),
  selectedAddressLabel: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const action = req.nextUrl.searchParams.get("action");
    const origin = req.nextUrl.origin;

    if (action === "connect") {
      try {
        const { authorizeUrl, clientId } = await buildSwiggyAuthorizationUrl(origin);
        if (req.nextUrl.searchParams.get("redirect") === "1") {
          return NextResponse.redirect(authorizeUrl);
        }
        return NextResponse.json({
          ok: true,
          authorizeUrl,
          clientId,
          mode: "OAUTH_PKCE_READY",
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to register OAuth client with mcp.swiggy.com";
        return NextResponse.json(
          {
            ok: false,
            error: message,
            fallbackMode: "SANDBOX_FALLBACK",
          },
          { status: 200 }
        );
      }
    }

    const session = await getOrCreateOAuthSession();
    const isConnected = Boolean(session.accessToken);
    const isExpired = session.expiresAt ? session.expiresAt.getTime() < Date.now() : false;

    return NextResponse.json({
      ok: true,
      connected: isConnected,
      isExpired,
      clientId: session.clientId,
      expiresAt: session.expiresAt,
      selectedAddressId: session.selectedAddressId || CAMPUS_LOCATIONS[0].addressId,
      selectedAddressLabel: session.selectedAddressLabel || CAMPUS_LOCATIONS[0].label,
      mode: isConnected ? "LIVE_MCP" : "SANDBOX_FALLBACK",
      availableCampuses: CAMPUS_LOCATIONS,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to load OAuth status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = UpdateAuthSchema.parse(json);

    if (parsed.action === "disconnect") {
      const updated = await prisma.oAuthSession.update({
        where: { id: "swiggy-default" },
        data: {
          accessToken: null,
          refreshToken: null,
          expiresAt: null,
          codeVerifier: null,
          oauthState: null,
        },
      });
      return NextResponse.json({ ok: true, connected: false, session: updated });
    }

    if (parsed.action === "connect") {
      try {
        const { authorizeUrl, clientId } = await buildSwiggyAuthorizationUrl(req.nextUrl.origin);
        return NextResponse.json({ ok: true, authorizeUrl, clientId });
      } catch (err) {
        return NextResponse.json({
          ok: false,
          error: err instanceof Error ? err.message : "OAuth DCR unavailable",
          mode: "SANDBOX_FALLBACK",
        });
      }
    }

    const updated = await prisma.oAuthSession.upsert({
      where: { id: "swiggy-default" },
      update: {
        selectedAddressId: parsed.selectedAddressId,
        selectedAddressLabel: parsed.selectedAddressLabel,
      },
      create: {
        id: "swiggy-default",
        selectedAddressId: parsed.selectedAddressId || CAMPUS_LOCATIONS[0].addressId,
        selectedAddressLabel: parsed.selectedAddressLabel || CAMPUS_LOCATIONS[0].label,
      },
    });

    return NextResponse.json({
      ok: true,
      selectedAddressId: updated.selectedAddressId,
      selectedAddressLabel: updated.selectedAddressLabel,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 }
    );
  }
}
