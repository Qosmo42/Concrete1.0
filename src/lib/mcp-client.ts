import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  BLOCKED_MUTATION_TOOLS,
  CAMPUS_LOCATIONS,
  GOAL_CATALOG,
  GoalType,
  normalizeGoalType,
} from "./catalog";
import { getOrCreateOAuthSession, getValidAccessToken, refreshSwiggyAccessToken } from "./oauth";
import { prisma } from "./prisma";

export type McpVertical = "food" | "im" | "dineout";

export const MCP_ENDPOINTS: Record<McpVertical, string> = {
  food: "https://mcp.swiggy.com/food",
  im: "https://mcp.swiggy.com/im",
  dineout: "https://mcp.swiggy.com/dineout",
};

export interface McpTraceEntry {
  id: string;
  timestamp: string;
  endpoint: string;
  toolName: string;
  addressId: string;
  latencyMs: number;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
  requestPayload: Record<string, unknown>;
  responsePayload: Record<string, unknown>;
}

function isAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("401") || msg.includes("-32001") || msg.toLowerCase().includes("unauthorized");
}

function makeTrace(
  endpoint: string,
  toolName: string,
  addressId: string,
  latencyMs: number,
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK",
  requestPayload: Record<string, unknown>,
  responsePayload: Record<string, unknown>
): McpTraceEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    endpoint,
    toolName,
    addressId,
    latencyMs,
    mode,
    requestPayload,
    responsePayload,
  };
}

async function connectAndRun<T>(
  vertical: McpVertical,
  accessToken: string,
  runner: (client: Client) => Promise<T>
): Promise<T> {
  const endpoint = MCP_ENDPOINTS[vertical];
  const client = new Client(
    { name: "swiggy-care-drop", version: "1.0.0" },
    { capabilities: {} }
  );

  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  try {
    await Promise.race([
      client.connect(transport),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MCP connection timeout (4500ms)")), 4500)
      ),
    ]);
    return await Promise.race([
      runner(client),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MCP tool call timeout (4500ms)")), 4500)
      ),
    ]);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function listMcpTools(vertical: McpVertical): Promise<{
  tools: Array<{ name: string; description?: string }>;
  trace: McpTraceEntry;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
}> {
  const session = await getOrCreateOAuthSession();
  const addressId = session.selectedAddressId || CAMPUS_LOCATIONS[0].addressId;
  const endpoint = MCP_ENDPOINTS[vertical];
  const started = Date.now();
  const token = await getValidAccessToken();

  if (token) {
    try {
      const result = await connectAndRun(vertical, token, (c) => c.listTools());
      const tools = result.tools.map((t) => ({ name: t.name, description: t.description }));
      const latency = Date.now() - started;
      return {
        tools,
        mode: "LIVE_MCP",
        trace: makeTrace(
          endpoint,
          "tools/list",
          addressId,
          latency,
          "LIVE_MCP",
          { jsonrpc: "2.0", method: "tools/list", params: {} },
          { tool_count: tools.length, tools: tools.map((t) => t.name) }
        ),
      };
    } catch (err) {
      if (isAuthError(err)) {
        const refreshed = await refreshSwiggyAccessToken();
        if (refreshed) {
          try {
            const result = await connectAndRun(vertical, refreshed, (c) => c.listTools());
            const tools = result.tools.map((t) => ({ name: t.name, description: t.description }));
            const latency = Date.now() - started;
            return {
              tools,
              mode: "LIVE_MCP",
              trace: makeTrace(
                endpoint,
                "tools/list",
                addressId,
                latency,
                "LIVE_MCP",
                { jsonrpc: "2.0", method: "tools/list", refreshed_token: true },
                { tool_count: tools.length, tools: tools.map((t) => t.name) }
              ),
            };
          } catch {
            // Fall through to sandbox
          }
        }
      }
    }
  }

  const fallbackTools =
    vertical === "food"
      ? [
          { name: "get_addresses", description: "Fetch saved Swiggy delivery addresses & addressId" },
          { name: "search_restaurants", description: "Search EatRight & campus restaurants by addressId" },
          { name: "get_restaurant_menu", description: "Fetch menu items, nutrition & pricing for a restaurant" },
          { name: "fetch_cart", description: "Read-only cart preview" },
        ]
      : vertical === "im"
      ? [
          { name: "get_addresses", description: "Fetch saved Swiggy Instamart addresses" },
          { name: "search_products", description: "Search Instamart grocery, fruit & nutrition SKUs" },
          { name: "fetch_cart", description: "Read-only Instamart cart preview" },
        ]
      : [
          { name: "get_addresses", description: "Fetch campus geo-anchor addressId" },
          { name: "search_restaurants", description: "Search Dineout verified student cafes & offers" },
        ];

  const latency = Math.max(24, Date.now() - started);
  return {
    tools: fallbackTools,
    mode: "SANDBOX_FALLBACK",
    trace: makeTrace(
      endpoint,
      "tools/list",
      addressId,
      latency,
      "SANDBOX_FALLBACK",
      { jsonrpc: "2.0", method: "tools/list", params: {} },
      {
        mode: "SANDBOX_FALLBACK",
        safety_lock: "READ_DISCOVERY_ONLY (place_food_order blocked)",
        tools: fallbackTools.map((t) => t.name),
      }
    ),
  };
}

export async function callSwiggyMcpTool(
  vertical: McpVertical,
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<{
  data: Record<string, unknown>;
  trace: McpTraceEntry;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
}> {
  // CRITICAL GUARDRAIL: Block any irreversible checkout/order mutation tool
  const normalizedTool = toolName.trim().toLowerCase();
  if (
    BLOCKED_MUTATION_TOOLS.has(normalizedTool) ||
    normalizedTool.includes("place_") ||
    normalizedTool.includes("checkout") ||
    normalizedTool.includes("pay_")
  ) {
    throw new Error(
      `SAFETY_LOCK_BLOCKED: Tool "${toolName}" is blocked by Swiggy Care-Drop read/discovery-only demo guardrail.`
    );
  }

  const session = await getOrCreateOAuthSession();
  const addressId = (args.addressId as string) || session.selectedAddressId || CAMPUS_LOCATIONS[0].addressId;
  const endpoint = MCP_ENDPOINTS[vertical];
  const started = Date.now();
  const token = await getValidAccessToken();

  if (token) {
    const attemptCall = async (bearer: string) => {
      return connectAndRun(vertical, bearer, async (client) => {
        const res = await client.callTool({
          name: toolName,
          arguments: { ...args, ...(toolName !== "get_addresses" ? { addressId } : {}) },
        });
        return res;
      });
    };

    try {
      const raw = await attemptCall(token);
      const latency = Date.now() - started;
      const parsed = { content: raw.content, isError: raw.isError ?? false };

      if (toolName === "get_addresses") {
        // Attempt to persist first addressId if returned
        const text = JSON.stringify(raw.content || "");
        const idMatch = text.match(/"(?:id|addressId)"\s*:\s*"([^"]+)"/);
        if (idMatch?.[1]) {
          await prisma.oAuthSession.update({
            where: { id: "swiggy-default" },
            data: { selectedAddressId: idMatch[1] },
          });
        }
      }

      return {
        data: parsed,
        mode: "LIVE_MCP",
        trace: makeTrace(
          endpoint,
          toolName,
          addressId,
          latency,
          "LIVE_MCP",
          { jsonrpc: "2.0", method: "tools/call", params: { name: toolName, arguments: { ...args, addressId } } },
          parsed
        ),
      };
    } catch (err) {
      if (isAuthError(err)) {
        const refreshed = await refreshSwiggyAccessToken();
        if (refreshed) {
          try {
            const raw = await attemptCall(refreshed);
            const latency = Date.now() - started;
            const parsed = { content: raw.content, isError: raw.isError ?? false, refreshedToken: true };
            return {
              data: parsed,
              mode: "LIVE_MCP",
              trace: makeTrace(
                endpoint,
                toolName,
                addressId,
                latency,
                "LIVE_MCP",
                { jsonrpc: "2.0", method: "tools/call", params: { name: toolName, arguments: { ...args, addressId } } },
                parsed
              ),
            };
          } catch {
            // Fall back cleanly
          }
        }
      }
    }
  }

  // Graceful Sandbox Fallback with realistic structured Swiggy MCP schemas
  const latency = Math.max(38, Date.now() - started);
  const fallbackResponse = buildSandboxToolResponse(vertical, toolName, addressId, args);

  return {
    data: fallbackResponse,
    mode: "SANDBOX_FALLBACK",
    trace: makeTrace(
      endpoint,
      toolName,
      addressId,
      latency,
      "SANDBOX_FALLBACK",
      {
        jsonrpc: "2.0",
        method: "tools/call",
        params: {
          name: toolName,
          arguments: toolName === "get_addresses" ? {} : { ...args, addressId },
        },
      },
      fallbackResponse
    ),
  };
}

function buildSandboxToolResponse(
  vertical: McpVertical,
  toolName: string,
  addressId: string,
  args: Record<string, unknown>
): Record<string, unknown> {
  if (toolName === "get_addresses") {
    return {
      mode: "SANDBOX_FALLBACK",
      resolvedAddressId: addressId,
      addresses: CAMPUS_LOCATIONS.map((loc) => ({
        addressId: loc.addressId,
        label: loc.label,
        gate: loc.gate,
        campus: loc.campus,
        pincode: loc.pincode,
        verifiedStudentGate: true,
      })),
    };
  }

  const goal = normalizeGoalType((args.goal as string) || "exam_fuel");
  const preset = GOAL_CATALOG[goal];

  if (vertical === "food") {
    const foodItems = preset.items.filter((i) => i.vertical === "FOOD");
    if (toolName === "get_restaurant_menu") {
      return {
        mode: "SANDBOX_FALLBACK",
        addressId,
        restaurant: foodItems[0]?.restaurantOrStore || "EatFit Campus Kitchen",
        eatRightCertified: true,
        items: foodItems.map((i) => ({
          title: i.title,
          priceInr: i.price,
          proteinGrams: i.proteinGrams,
          calories: i.calories,
          isEatRight: i.isEatRight,
        })),
      };
    }
    return {
      mode: "SANDBOX_FALLBACK",
      addressId,
      query: args.query || goal,
      restaurantsMatched: 6,
      topMatches: (foodItems.length ? foodItems : GOAL_CATALOG.exam_fuel.items.filter((i) => i.vertical === "FOOD")).map(
        (item) => ({
          restaurant: item.restaurantOrStore,
          dish: item.title,
          priceInr: item.price,
          proteinGrams: item.proteinGrams,
          calories: item.calories,
          eatRightBadge: item.isEatRight,
        })
      ),
    };
  }

  if (vertical === "im") {
    const imItems = preset.items.filter((i) => i.vertical === "INSTAMART");
    return {
      mode: "SANDBOX_FALLBACK",
      addressId,
      podEtaMins: 12,
      query: args.query || goal,
      skus: (imItems.length ? imItems : GOAL_CATALOG.exam_fuel.items.filter((i) => i.vertical === "INSTAMART")).map(
        (item) => ({
          store: item.restaurantOrStore,
          title: item.title,
          priceInr: item.price,
          proteinGrams: item.proteinGrams,
          calories: item.calories,
          inStock: true,
        })
      ),
    };
  }

  // dineout
  const dineItems = GOAL_CATALOG.celebration.items;
  return {
    mode: "SANDBOX_FALLBACK",
    addressId,
    alcoholRestricted: true,
    venuesMatched: 12,
    restaurants: dineItems.map((item) => ({
      name: item.title,
      distanceAndRating: item.restaurantOrStore,
      coverPriceInr: item.price,
      offer: item.badge,
    })),
  };
}

export async function orchestrateGoalDiscovery(
  goalInput: string,
  requestedAddressId?: string
): Promise<{
  addressId: string;
  mode: "LIVE_MCP" | "SANDBOX_FALLBACK";
  traces: McpTraceEntry[];
  goal: GoalType;
}> {
  const goal = normalizeGoalType(goalInput);
  const traces: McpTraceEntry[] = [];

  // Step 1: Mandatory Address Resolution First
  const addrRes = await callSwiggyMcpTool("food", "get_addresses", {
    ...(requestedAddressId ? { addressId: requestedAddressId } : {}),
  });
  traces.push(addrRes.trace);

  const resolvedAddressId =
    requestedAddressId ||
    (addrRes.data.resolvedAddressId as string) ||
    CAMPUS_LOCATIONS[0].addressId;

  // Step 2: Query vertical-specific discovery tools
  if (goal === "celebration") {
    const dineRes = await callSwiggyMcpTool("dineout", "search_restaurants", {
      addressId: resolvedAddressId,
      query: "student cafes food beverages no alcohol",
      goal,
    });
    traces.push(dineRes.trace);
    return {
      addressId: resolvedAddressId,
      mode: dineRes.mode,
      traces,
      goal,
    };
  }

  const foodRes = await callSwiggyMcpTool("food", "search_restaurants", {
    addressId: resolvedAddressId,
    query: goal === "recovery" ? "khichdi soup homely eatright" : "high protein eatright bowl",
    goal,
  });
  traces.push(foodRes.trace);

  const imRes = await callSwiggyMcpTool("im", "search_products", {
    addressId: resolvedAddressId,
    query: goal === "recovery" ? "coconut water electrolytes ors almonds" : "cold brew banana makhana protein",
    goal,
  });
  traces.push(imRes.trace);

  const overallMode =
    foodRes.mode === "LIVE_MCP" || imRes.mode === "LIVE_MCP" ? "LIVE_MCP" : "SANDBOX_FALLBACK";

  return {
    addressId: resolvedAddressId,
    mode: overallMode,
    traces,
    goal,
  };
}
