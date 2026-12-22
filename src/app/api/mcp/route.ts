import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FULL_CATALOG } from "@/lib/catalog";
import {
  callSwiggyMcpTool,
  listMcpTools,
  McpVertical,
  orchestrateGoalDiscovery,
} from "@/lib/mcp-client";

const McpPostSchema = z.object({
  action: z.enum(["listTools", "callTool", "orchestrateGoal", "browseCatalog"]).optional(),
  vertical: z.enum(["food", "im", "dineout"]).optional(),
  toolName: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  goal: z.string().optional(),
  addressId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const vertical = req.nextUrl.searchParams.get("vertical") as McpVertical | null;
    const action = req.nextUrl.searchParams.get("action");
    const goal = req.nextUrl.searchParams.get("goal") || "exam_fuel";

    if (action === "listTools") {
      if (vertical) {
        const res = await listMcpTools(vertical);
        return NextResponse.json({ ok: true, vertical, ...res });
      }
      const [food, im, dineout] = await Promise.all([
        listMcpTools("food"),
        listMcpTools("im"),
        listMcpTools("dineout"),
      ]);
      return NextResponse.json({
        ok: true,
        mode: food.mode,
        verticals: { food: food.tools, im: im.tools, dineout: dineout.tools },
        traces: [food.trace, im.trace, dineout.trace],
      });
    }

    if (action === "addresses") {
      const addr = await callSwiggyMcpTool(vertical || "food", "get_addresses", {});
      return NextResponse.json({ ok: true, ...addr });
    }

    if (action === "browseCatalog") {
      const [foodRes, imRes] = await Promise.all([
        callSwiggyMcpTool("food", "search_restaurants", { query: "eatright campus meals" }),
        callSwiggyMcpTool("im", "search_products", { query: "fruits hydration snacks protein" }),
      ]);
      return NextResponse.json({
        ok: true,
        mode: foodRes.mode,
        catalog: FULL_CATALOG,
        traces: [foodRes.trace, imRes.trace],
      });
    }

    const result = await orchestrateGoalDiscovery(goal);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "MCP discovery error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = McpPostSchema.parse(body);

    if (parsed.action === "listTools") {
      if (parsed.vertical) {
        const res = await listMcpTools(parsed.vertical);
        return NextResponse.json({ ok: true, vertical: parsed.vertical, ...res });
      }
      const [food, im, dineout] = await Promise.all([
        listMcpTools("food"),
        listMcpTools("im"),
        listMcpTools("dineout"),
      ]);
      return NextResponse.json({
        ok: true,
        mode: food.mode,
        verticals: { food: food.tools, im: im.tools, dineout: dineout.tools },
        traces: [food.trace, im.trace, dineout.trace],
      });
    }

    if (parsed.action === "browseCatalog") {
      const addr = await callSwiggyMcpTool("food", "get_addresses", {});
      const addressId = parsed.addressId || (addr.data.resolvedAddressId as string) || "addr-nmims-block-c";
      const [foodRes, imRes] = await Promise.all([
        callSwiggyMcpTool("food", "search_restaurants", { addressId, query: "eatright campus catalog" }),
        callSwiggyMcpTool("im", "search_products", { addressId, query: "instamart care catalog" }),
      ]);
      return NextResponse.json({
        ok: true,
        mode: foodRes.mode,
        catalog: FULL_CATALOG,
        traces: [addr.trace, foodRes.trace, imRes.trace],
      });
    }

    if (parsed.action === "callTool" && parsed.toolName) {
      const vertical: McpVertical = parsed.vertical || "food";
      const traces = [];
      let resolvedAddressId = parsed.addressId;

      if (parsed.toolName !== "get_addresses" && !resolvedAddressId) {
        const addrRes = await callSwiggyMcpTool(vertical, "get_addresses", {});
        traces.push(addrRes.trace);
        resolvedAddressId = addrRes.data.resolvedAddressId as string | undefined;
      }

      const callRes = await callSwiggyMcpTool(vertical, parsed.toolName, {
        ...(parsed.args || {}),
        ...(resolvedAddressId ? { addressId: resolvedAddressId } : {}),
      });
      traces.push(callRes.trace);

      return NextResponse.json({
        ok: true,
        mode: callRes.mode,
        data: callRes.data,
        traces,
      });
    }

    const result = await orchestrateGoalDiscovery(parsed.goal || "exam_fuel", parsed.addressId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "MCP request failed";
    const status = message.startsWith("SAFETY_LOCK_BLOCKED") ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
