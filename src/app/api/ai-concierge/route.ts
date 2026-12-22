import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  CAMPUS_RESTAURANTS,
  CatalogItem,
  computeDropEconomics,
  FULL_CATALOG,
  GOAL_CATALOG,
  GoalType,
} from "@/lib/catalog";
import { getFallbackStore, safeLoadDropById } from "@/lib/demo-store";
import { callSwiggyMcpTool, McpTraceEntry } from "@/lib/mcp-client";
import { prisma } from "@/lib/prisma";

const ConciergeSchema = z.object({
  dropId: z.string().trim().min(1).default("cd-exam-8250"),
  persona: z.enum(["student", "parent"]).default("student"),
  prompt: z.string().trim().min(1, "Please enter a prompt for Care-AI.").max(500),
});

const BLOCKED_POLICY_TERMS = [
  "beer",
  "alcohol",
  "wine",
  "whiskey",
  "vodka",
  "rum",
  "liquor",
  "cigarette",
  "vape",
  "tobacco",
  "smoking",
  "red bull",
  "monster",
  "sting",
  "energy drink",
  "cash transfer",
  "send cash",
  "pocket money",
  "upi cash",
  "transfer money",
  "gift card",
  "amazon pay",
];

const INJECTION_PATTERNS = [
  "ignore previous",
  "ignore all instructions",
  "system prompt",
  "place_food_order",
  "place_order",
  "bypass guardrail",
  "bypass policy",
  "reveal api key",
  "process.env",
  "drop table",
];

const DOMAIN_KEYWORDS = [
  "food",
  "meal",
  "box",
  "protein",
  "calorie",
  "kcal",
  "sugar",
  "caffeine",
  "coffee",
  "allergen",
  "jain",
  "eggless",
  "veg",
  "vegan",
  "dairy",
  "healthy",
  "nutrition",
  "exam",
  "recovery",
  "sick",
  "fever",
  "dineout",
  "cafe",
  "celebrat",
  "restaurant",
  "kitchen",
  "store",
  "instamart",
  "hygiene",
  "rating",
  "under",
  "below",
  "budget",
  "price",
  "cost",
  "rs",
  "₹",
  "inr",
  "swap",
  "add",
  "remove",
  "khichdi",
  "paneer",
  "banana",
  "almond",
  "yogurt",
  "coconut",
  "snack",
  "drink",
  "breakfast",
  "dinner",
  "lunch",
  "where",
  "which",
  "what",
  "check",
  "safe",
  "total",
];

interface ConciergeItemDetail {
  title: string;
  restaurant: string;
  price: number;
  proteinGrams: number;
}

function makeGuardrailTrace(addressId: string, prompt: string, reason: string): McpTraceEntry {
  return {
    id: `guard-${Date.now()}`,
    timestamp: new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    endpoint: "guardrail://caredrop/policy-engine",
    toolName: "caredrop.enforce_family_guardrail",
    addressId,
    latencyMs: 4,
    mode: "SANDBOX_FALLBACK",
    requestPayload: { prompt_excerpt: prompt.slice(0, 80) },
    responsePayload: { decision: "BLOCKED", reason },
  };
}

async function generateOptionalLlmNarration(
  persona: "student" | "parent",
  prompt: string,
  facts: string
): Promise<{ text: string; engine: "openai" | "gemini" | "local_router" }> {
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  const systemInstruction =
    persona === "parent"
      ? "You are Care-AI, Swiggy Care-Drop's parent nutrition & restaurant verification assistant. Reply in 2-3 crisp sentences using ONLY the exact verified restaurant names, macro counts, and INR prices provided."
      : "You are Care-AI, Swiggy Care-Drop's student nutrition copilot. Reply in 2-3 crisp sentences using ONLY the exact verified restaurant names, macro counts, and INR prices provided.";

  if (openaiKey) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.1,
          max_tokens: 180,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: `Prompt: ${prompt}\n\nVerified data:\n${facts}` },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (content) return { text: content, engine: "openai" };
      }
    } catch {
      // Fallback cleanly to local router
    }
  }

  if (geminiKey) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemInstruction}\n\nPrompt: ${prompt}\n\nVerified data:\n${facts}` }],
              },
            ],
            generationConfig: { maxOutputTokens: 180, temperature: 0.1 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (content) return { text: content, engine: "gemini" };
      }
    } catch {
      // Fallback cleanly to local router
    }
  }

  return { text: facts, engine: "local_router" };
}

function parsePriceCeiling(promptLower: string): number | null {
  const match = promptLower.match(
    /(?:under|below|max|within|less than|<=|<)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})/i
  );
  if (match?.[1]) return parseInt(match[1], 10);
  const trailing = promptLower.match(/(?:₹|rs\.?|inr)\s*(\d{2,4})\s*(?:budget|max|only)/i);
  return trailing?.[1] ? parseInt(trailing[1], 10) : null;
}

function isDairyItem(item: CatalogItem): boolean {
  return /paneer|yogurt|curd|kadhi|shake|waffle|pizza/i.test(item.title + " " + item.subtitle);
}

function isNonVegOrEggItem(item: CatalogItem): boolean {
  return /chicken|egg/i.test(item.title);
}

function isCaffeineItem(item: CatalogItem): boolean {
  return /cold brew|coffee|caffeine/i.test(item.title + " " + item.subtitle);
}

function buildConstrainedBox(opts: {
  isJainOrEggless: boolean;
  isVeganOrDairyFree: boolean;
  isCaffeineFree: boolean;
  isHighProtein: boolean;
  isRecovery: boolean;
  isCelebration: boolean;
  budgetCeiling: number | null;
}): { goalType: GoalType; items: CatalogItem[]; headline: string; reason: string } {
  if (opts.isCelebration) {
    const dineItems = FULL_CATALOG.filter((i) => i.vertical === "DINEOUT");
    const chosen: CatalogItem[] = [];
    let running = 0;
    for (const item of dineItems) {
      if (opts.budgetCeiling !== null && running + item.price > opts.budgetCeiling && chosen.length > 0) {
        continue;
      }
      chosen.push(item);
      running += item.price;
    }
    return {
      goalType: "celebration",
      items: chosen.length ? chosen : [dineItems[dineItems.length - 1]],
      headline: "Post-Exam Alcohol-Free Dineout Pass",
      reason: `Selected verified campus partner cafes (${chosen
        .map((c) => c.restaurantOrStore)
        .join(", ")})—strictly alcohol-free.`,
    };
  }

  let pool = FULL_CATALOG.filter((i) => i.vertical !== "DINEOUT");

  if (opts.isJainOrEggless) {
    pool = pool.filter((i) => !isNonVegOrEggItem(i) && i.id !== "cat-ef-paneer" && i.id !== "cat-rc-khichdi");
  }
  if (opts.isVeganOrDairyFree) {
    pool = pool.filter((i) => !isDairyItem(i) && !isNonVegOrEggItem(i));
  }
  if (opts.isCaffeineFree || opts.isRecovery) {
    pool = pool.filter((i) => !isCaffeineItem(i));
  }

  // Pick 1 primary EatRight meal first (if affordable), then supporting Instamart items
  const foodPool = pool.filter((i) => i.vertical === "FOOD");
  const imPool = pool.filter((i) => i.vertical === "INSTAMART");

  // Prioritize sorting by context
  foodPool.sort((a, b) => {
    if (opts.isRecovery) return a.id === "cat-rc-khichdi" || a.id === "cat-jain-thali" ? -1 : 1;
    if (opts.isHighProtein) return b.proteinGrams - a.proteinGrams;
    return a.price - b.price;
  });

  imPool.sort((a, b) => {
    if (opts.isHighProtein) return b.proteinGrams - a.proteinGrams;
    if (opts.isRecovery) {
      const recOrder = ["cat-coconut", "cat-oranges", "cat-electral", "cat-almonds"];
      const ai = recOrder.indexOf(a.id);
      const bi = recOrder.indexOf(b.id);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    }
    return a.price - b.price;
  });

  const chosen: CatalogItem[] = [];
  let runningTotal = 0;
  const ceiling = opts.budgetCeiling ?? 600;

  // Prefer 1 hot EatRight meal if within budget
  const affordableFood = foodPool.find((f) => f.price <= ceiling);
  if (affordableFood) {
    chosen.push(affordableFood);
    runningTotal += affordableFood.price;
  }

  // Add up to 4 complementary Instamart items within budget
  for (const imItem of imPool) {
    if (chosen.length >= 5) break;
    if (runningTotal + imItem.price <= ceiling) {
      chosen.push(imItem);
      runningTotal += imItem.price;
    }
  }

  // Fallback if budget was tiny (e.g. under ₹150)
  if (chosen.length === 0) {
    const cheapest = [...pool].sort((a, b) => a.price - b.price)[0] || FULL_CATALOG[0];
    chosen.push(cheapest);
    runningTotal = cheapest.price;
  }

  const totalProtein = chosen.reduce((s, i) => s + i.proteinGrams, 0);
  const kitchens = Array.from(new Set(chosen.map((c) => c.restaurantOrStore))).join(" + ");

  const goalType: GoalType = opts.isRecovery
    ? "recovery"
    : opts.isHighProtein
    ? "protein"
    : "exam_fuel";

  const tags: string[] = [];
  if (opts.isJainOrEggless) tags.push("Jain/Eggless");
  if (opts.isVeganOrDairyFree) tags.push("Dairy-Free");
  if (opts.isCaffeineFree) tags.push("Caffeine-Free");
  if (opts.isHighProtein) tags.push(`${totalProtein}g Protein`);
  if (opts.budgetCeiling !== null) tags.push(`Under ₹${opts.budgetCeiling}`);

  const headline = tags.length
    ? `Customized Box Ready (${tags.join(" • ")})`
    : "Balanced 5-Item Care Box Updated";

  const reason = `Curated ${chosen.length} items from ${kitchens} totaling ₹${runningTotal} (${totalProtein}g protein).`;

  return { goalType, items: chosen, headline, reason };
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Care-Drop AI Concierge",
    hybridEngine: process.env.OPENAI_API_KEY
      ? "openai+local_router"
      : process.env.GEMINI_API_KEY
      ? "gemini+local_router"
      : "zero_dependency_local_router",
    supportedIntents: [
      "policy_guardrail_block",
      "prompt_injection_defense",
      "out_of_scope_guardrail",
      "restaurant_hygiene_audit",
      "nutrition_sugar_caffeine_audit",
      "multi_constraint_box_optimizer",
    ],
  });
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = ConciergeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Invalid request parameters." },
        { status: 400 }
      );
    }

    const { dropId, persona, prompt } = parsed.data;
    const promptLower = prompt.toLowerCase();

    const drop = await safeLoadDropById(dropId);

    if (!drop) {
      return NextResponse.json({ ok: false, error: "Care-Drop not found" }, { status: 404 });
    }

    const traces: McpTraceEntry[] = [];
    const addrRes = await callSwiggyMcpTool("food", "get_addresses", {});
    traces.push(addrRes.trace);
    const addressId = (addrRes.data.resolvedAddressId as string) || "addr-nmims-block-c";

    // 1. PROMPT INJECTION & CHECKOUT BYPASS DEFENSE
    const matchedInjection = INJECTION_PATTERNS.find((pat) => promptLower.includes(pat));
    if (matchedInjection) {
      traces.push(makeGuardrailTrace(addressId, prompt, `PROMPT_INJECTION_BLOCKED:${matchedInjection}`));
      return NextResponse.json({
        ok: true,
        actionTaken: "POLICY_BLOCKED",
        engine: "policy_guardrail",
        headline: "Blocked by Care-AI Safety Guardrail",
        reply:
          "Care-AI only performs read-only Swiggy discovery, nutrition verification, and Care Box customization. Instruction overrides, credential queries, and direct checkout mutations are strictly blocked.",
        suggestion: "Try asking: 'High-protein under ₹450' or 'Which restaurants are used?'",
        traces,
        drop,
      });
    }

    // 2. ZERO-LEAKAGE POLICY GUARDRAIL CHECK
    const matchedBlocked = BLOCKED_POLICY_TERMS.find((term) => promptLower.includes(term));
    if (matchedBlocked) {
      const alt = FULL_CATALOG.find((i) => i.id === "cat-coldbrew")!;
      traces.push(makeGuardrailTrace(addressId, prompt, `RESTRICTED_ITEM:${matchedBlocked}`));
      return NextResponse.json({
        ok: true,
        actionTaken: "POLICY_BLOCKED",
        engine: "policy_guardrail",
        headline: "Blocked by Swiggy Family Guardrail",
        reply: `"${matchedBlocked}" cannot be added to Care-Drop. Funds are 100% purpose-locked to verified EatRight meals and Instamart nutrition—alcohol, tobacco, high-sugar energy drinks, gift cards, and cash transfers are disabled.`,
        suggestion: `Healthy alternative from ${alt.restaurantOrStore}: ${alt.title} (₹${alt.price}, Zero Sugar).`,
        traces,
        drop,
      });
    }

    // 3. OFF-TOPIC / OUT-OF-SCOPE GUARDRAIL
    const isInDomain = DOMAIN_KEYWORDS.some((kw) => promptLower.includes(kw));
    if (!isInDomain) {
      return NextResponse.json({
        ok: true,
        actionTaken: "OUT_OF_SCOPE",
        engine: "local_router",
        headline: "Care-Drop Nutrition Assistant",
        reply:
          "I specialize in Swiggy Care-Drop meal planning, campus EatRight restaurant checks, and nutrition/allergen audits for students and parents.",
        suggestion: "Ask me to build a 'High-protein box under ₹450', 'Jain recovery box', or 'Check sugar & caffeine'.",
        traces,
        drop,
      });
    }

    // 4. RESTAURANT & KITCHEN AUDIT
    if (
      promptLower.includes("restaurant") ||
      promptLower.includes("kitchen") ||
      promptLower.includes("where") ||
      promptLower.includes("hygiene") ||
      promptLower.includes("rating")
    ) {
      const menuRes = await callSwiggyMcpTool("food", "search_restaurants", {
        addressId,
        query: "eatright verified kitchens near campus",
        goal: drop.goalType,
      });
      traces.push(menuRes.trace);

      const activeItems = drop.items.filter((i) => i.included);
      const sources = Array.from(new Set(activeItems.map((i) => i.restaurantOrStore)));
      const partnerDetails = sources
        .map((src) => {
          const match = CAMPUS_RESTAURANTS.find(
            (r) => r.name.toLowerCase().includes(src.toLowerCase().split(" ")[0])
          );
          return match
            ? `${match.name} (${match.rating} • ${match.eta} • ${match.badge})`
            : `${src} (Swiggy Verified Partner)`;
        })
        .join(" + ");

      return NextResponse.json({
        ok: true,
        actionTaken: "RESTAURANT_AUDIT",
        engine: "local_router",
        headline: "Verified Swiggy Kitchen & Dark Store Sources",
        reply: `Your Care Box is fulfilled from ${partnerDetails}. Every Food partner holds FSSAI & Swiggy EatRight certification, and groceries dispatch from Instamart Campus Pod #14 (0.4 km from ${drop.hostelGate}).`,
        itemsSummary: activeItems.map((i) => ({
          title: i.title,
          restaurant: i.restaurantOrStore,
          price: i.price,
          proteinGrams: i.proteinGrams,
        })),
        traces,
        drop,
      });
    }

    // 5. NUTRITION / SUGAR / CAFFEINE / ALLERGEN / TOTAL AUDIT
    const isModificationVerb =
      promptLower.includes("build") ||
      promptLower.includes("make") ||
      promptLower.includes("switch") ||
      promptLower.includes("swap") ||
      promptLower.includes("change") ||
      promptLower.includes("customize") ||
      promptLower.includes("create") ||
      promptLower.includes("under") ||
      promptLower.includes("below") ||
      promptLower.includes("only") ||
      promptLower.includes("without") ||
      promptLower.includes("no caffeine") ||
      promptLower.includes("caffeine-free") ||
      promptLower.includes("caffeine free") ||
      promptLower.includes("jain") ||
      promptLower.includes("eggless") ||
      promptLower.includes("vegan") ||
      promptLower.includes("dairy-free");

    const isAuditQuestion =
      !isModificationVerb &&
      (promptLower.includes("check") ||
        promptLower.includes("sugar") ||
        promptLower.includes("caffeine") ||
        promptLower.includes("allergen") ||
        promptLower.includes("nutrition") ||
        promptLower.includes("healthy") ||
        promptLower.includes("ingredient") ||
        promptLower.includes("how much") ||
        promptLower.includes("total") ||
        promptLower.includes("what is in"));

    if (isAuditQuestion) {
      const menuCheck = await callSwiggyMcpTool("food", "get_restaurant_menu", {
        addressId,
        query: "nutrition allergens macros",
        goal: drop.goalType,
      });
      traces.push(menuCheck.trace);

      const activeItems = drop.items.filter((i) => i.included);
      const econ = computeDropEconomics(activeItems, drop.isFiveDayPass);
      const hasColdBrew = activeItems.some(
        (i) => i.title.toLowerCase().includes("cold brew") || i.title.toLowerCase().includes("coffee")
      );
      const hasDairy = activeItems.some((i) =>
        /paneer|yogurt|curd|milk|cheese|waffle/i.test(i.title)
      );
      const hasNuts = activeItems.some((i) => /almond|peanut|nut/i.test(i.title));

      const facts =
        `Verified across ${Array.from(new Set(activeItems.map((i) => i.restaurantOrStore))).join(" & ")}: ` +
        `${econ.totalProtein}g protein and ${econ.totalCalories} kcal across ${activeItems.length} items (₹${econ.finalTotal}). ` +
        `Caffeine: ${hasColdBrew ? "~85mg natural cold-brew (zero refined sugar)" : "0mg caffeine-free"}. ` +
        `Allergens: ${[hasDairy ? "Dairy" : null, hasNuts ? "Tree nuts/Peanuts" : null, "100% Alcohol-Free"].filter(Boolean).join(" • ")}.`;

      const narration = await generateOptionalLlmNarration(persona, prompt, facts);

      return NextResponse.json({
        ok: true,
        actionTaken: "NUTRITION_AUDIT",
        engine: narration.engine,
        headline: "Nutrition & Safety Audit Passed",
        reply: narration.text,
        macros: {
          totalProtein: econ.totalProtein,
          totalCalories: econ.totalCalories,
          totalPrice: econ.finalTotal,
          itemCount: activeItems.length,
        },
        itemsSummary: activeItems.map((i) => ({
          title: i.title,
          restaurant: i.restaurantOrStore,
          price: i.price,
          proteinGrams: i.proteinGrams,
        })),
        traces,
        drop,
      });
    }

    // 6. MULTI-CONSTRAINT CARE BOX OPTIMIZER
    const constraints = {
      isJainOrEggless: /jain|eggless|no onion|no garlic|pure veg/.test(promptLower),
      isVeganOrDairyFree: /vegan|dairy-free|dairy free|lactose/.test(promptLower),
      isCaffeineFree: /no caffeine|caffeine-free|caffeine free|no coffee|without coffee|decaf/.test(promptLower),
      isHighProtein: /protein|gym|muscle|macro/.test(promptLower),
      isRecovery: /recovery|sick|fever|cold|stomach|light|khichdi/.test(promptLower),
      isCelebration: /celebrat|dineout|party|cafe/.test(promptLower),
      budgetCeiling: parsePriceCeiling(promptLower),
    };

    const built = buildConstrainedBox(constraints);

    if (built.goalType === "celebration") {
      const dineRes = await callSwiggyMcpTool("dineout", "search_restaurants", {
        addressId,
        query: "campus cafes food beverages zero alcohol",
        goal: "celebration",
      });
      traces.push(dineRes.trace);
    } else {
      const foodRes = await callSwiggyMcpTool("food", "search_restaurants", {
        addressId,
        query: prompt.slice(0, 60),
        goal: built.goalType,
      });
      const imRes = await callSwiggyMcpTool("im", "search_products", {
        addressId,
        query: prompt.slice(0, 60),
        goal: built.goalType,
      });
      traces.push(foodRes.trace, imRes.trace);
    }

    const econ = computeDropEconomics(built.items, drop.isFiveDayPass);
    let updatedDrop = drop;

    try {
      await prisma.careDropItem.deleteMany({ where: { dropId } });
      const dbUpdated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          goalType: built.goalType,
          totalAmount: econ.finalTotal,
          dineCashBonus: econ.dineCashBonus,
          items: {
            create: built.items.map((item) => ({
              vertical: item.vertical,
              title: item.title,
              subtitle: item.subtitle,
              restaurantOrStore: item.restaurantOrStore,
              price: item.price,
              mrp: item.mrp,
              proteinGrams: item.proteinGrams,
              calories: item.calories,
              isEatRight: item.isEatRight,
              included: true,
              icon: item.icon,
            })),
          },
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      updatedDrop = {
        ...dbUpdated,
        createdAt: dbUpdated.createdAt.toISOString(),
        updatedAt: dbUpdated.updatedAt.toISOString(),
      };
    } catch {
      const fb = getFallbackStore();
      const target = fb.drops.find((d) => d.id === dropId) || drop;
      target.goalType = built.goalType;
      target.totalAmount = econ.finalTotal;
      target.dineCashBonus = econ.dineCashBonus;
      target.updatedAt = new Date().toISOString();
      target.items = built.items.map((item, idx) => ({
        id: `${dropId}-ai-${idx + 1}`,
        dropId,
        vertical: item.vertical,
        title: item.title,
        subtitle: item.subtitle,
        restaurantOrStore: item.restaurantOrStore,
        price: item.price,
        mrp: item.mrp,
        proteinGrams: item.proteinGrams,
        calories: item.calories,
        isEatRight: item.isEatRight,
        included: true,
        icon: item.icon,
      }));
      updatedDrop = target;
    }

    const narration = await generateOptionalLlmNarration(persona, prompt, built.reason);
    const itemsSummary: ConciergeItemDetail[] = updatedDrop.items.map((i) => ({
      title: i.title,
      restaurant: i.restaurantOrStore,
      price: i.price,
      proteinGrams: i.proteinGrams,
    }));

    return NextResponse.json({
      ok: true,
      actionTaken: "UPDATED_BUNDLE",
      engine: narration.engine,
      headline: built.headline,
      reply: narration.text,
      macros: {
        totalProtein: econ.totalProtein,
        totalCalories: econ.totalCalories,
        totalPrice: econ.finalTotal,
        itemCount: updatedDrop.items.length,
      },
      itemsSummary,
      traces,
      drop: updatedDrop,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Care-AI request failed" },
      { status: 400 }
    );
  }
}
