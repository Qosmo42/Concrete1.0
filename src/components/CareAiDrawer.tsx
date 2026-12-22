"use client";

import React, { useState } from "react";
import { Sparkles, Send, X, Loader2, ShieldCheck, ShieldAlert, Store } from "lucide-react";
import { CareDropDTO, McpTraceDTO } from "@/lib/types";

interface ItemSummary {
  title: string;
  restaurant: string;
  price: number;
  proteinGrams: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  headline?: string;
  text: string;
  suggestion?: string;
  isBlocked?: boolean;
  engine?: string;
  itemsSummary?: ItemSummary[];
  macros?: {
    totalProtein: number;
    totalCalories: number;
    totalPrice: number;
    itemCount: number;
  };
}

interface CareAiDrawerProps {
  open: boolean;
  onClose: () => void;
  dropId: string;
  persona: "student" | "parent";
  onDropUpdated: (drop: CareDropDTO) => void;
  onTracesLogged?: (traces: McpTraceDTO[]) => void;
}

const STUDENT_CHIPS = [
  "High-protein under ₹450",
  "Jain / Eggless recovery box",
  "Swap coffee for caffeine-free",
  "Which restaurants are used?",
];

const PARENT_CHIPS = [
  "Show restaurant ratings & hygiene",
  "Check sugar & caffeine content",
  "Switch to Jain recovery box",
];

export default function CareAiDrawer({
  open,
  onClose,
  dropId,
  persona,
  onDropUpdated,
  onTracesLogged,
}: CareAiDrawerProps) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      headline: persona === "student" ? "Swiggy Care-AI Copilot" : "Nutrition & Kitchen Guard",
      text:
        persona === "student"
          ? "Tell me your budget, protein goal, or dietary preference (e.g. Jain/Eggless). I'll pick verified EatRight restaurants + Instamart Pod items and update your Care Box."
          : "Ask me which EatRight restaurants are preparing Aarav's meal, or check sugar, caffeine, and allergen details before approving.",
    },
  ]);

  if (!open) return null;

  const chips = persona === "student" ? STUDENT_CHIPS : PARENT_CHIPS;

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: trimmed }]);
    setPrompt("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai-concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropId, persona, prompt: trimmed }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to reach Care-AI");
      }

      if (data.traces && onTracesLogged) onTracesLogged(data.traces);
      if (data.drop && data.actionTaken === "UPDATED_BUNDLE") {
        onDropUpdated(data.drop);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          headline: data.headline,
          text: data.reply,
          suggestion: data.suggestion,
          isBlocked: data.actionTaken === "POLICY_BLOCKED",
          engine: data.engine,
          itemsSummary: data.itemsSummary,
          macros: data.macros,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not process request.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="absolute inset-0 z-40 bg-swiggy-charcoal/70 backdrop-blur-[2px] flex flex-col justify-end p-2.5">
      <div className="bg-white rounded-3xl shadow-2xl border border-swiggy-border flex flex-col max-h-[84%] overflow-hidden animate-pop">
        {/* Drawer Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-swiggy-charcoal to-swiggy-slate text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-swiggy-orange flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="font-display font-bold text-xs">
                Care-AI {persona === "student" ? "Bundle Copilot" : "Nutrition Guard"}
              </div>
              <div className="text-[10px] text-gray-300 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[#4ADE80]" />
                <span>EatRight Kitchens + Policy Guardrail</span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Care-AI"
            className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Chips */}
        <div className="px-3 py-2 bg-slate-50 border-b border-gray-200 flex gap-1.5 overflow-x-auto shrink-0">
          {chips.map((chip) => (
            <button
              key={chip}
              onClick={() => sendPrompt(chip)}
              disabled={loading}
              className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-white border border-gray-200 hover:border-swiggy-orange text-[10px] font-semibold text-swiggy-charcoal transition disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto phone-scroll p-3 space-y-2.5 bg-slate-50/50">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[94%] rounded-2xl px-3 py-2.5 text-[11px] leading-relaxed ${
                  msg.role === "user"
                    ? "bg-swiggy-charcoal text-white rounded-br-sm"
                    : msg.isBlocked
                    ? "bg-red-50 border border-red-200 text-red-900 rounded-bl-sm shadow-sm"
                    : "bg-white border border-gray-200 text-swiggy-charcoal rounded-bl-sm shadow-sm"
                }`}
              >
                {msg.headline && (
                  <div
                    className={`font-display font-extrabold text-[11px] mb-1 flex items-center gap-1 ${
                      msg.isBlocked ? "text-red-700" : "text-swiggy-charcoal"
                    }`}
                  >
                    {msg.isBlocked && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
                    <span>{msg.headline}</span>
                  </div>
                )}

                <p>{msg.text}</p>

                {msg.suggestion && (
                  <div className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-red-200 text-[10px] font-semibold text-swiggy-emerald">
                    💡 {msg.suggestion}
                  </div>
                )}

                {msg.itemsSummary && msg.itemsSummary.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-gray-100 space-y-1">
                    {msg.itemsSummary.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-swiggy-charcoal truncate">
                            {item.title}
                          </div>
                          <div className="text-swiggy-emerald flex items-center gap-1 truncate">
                            <Store className="w-2.5 h-2.5 shrink-0" />
                            <span>{item.restaurant}</span>
                          </div>
                        </div>
                        <span className="font-bold text-swiggy-charcoal shrink-0">
                          ₹{item.price}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {msg.macros && (
                  <div className="mt-2 pt-1.5 border-t border-gray-100 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                    <span className="px-1.5 py-0.5 rounded bg-swiggy-emeraldLight text-swiggy-emerald">
                      {msg.macros.totalProtein}g Protein
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-swiggy-charcoal">
                      {msg.macros.totalCalories} kcal
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-swiggy-orangeLight text-swiggy-orangeDark">
                      ₹{msg.macros.totalPrice}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-1.5 text-[11px] text-swiggy-muted px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-swiggy-orange" />
              <span>Checking verified campus kitchens via Swiggy MCP...</span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(prompt);
          }}
          className="p-2.5 bg-white border-t border-gray-200 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              persona === "student"
                ? "e.g., High-protein under ₹450 or try 'add beer'..."
                : "Ask about restaurants, sugar, allergens..."
            }
            className="flex-1 text-xs bg-slate-50 border border-gray-200 rounded-xl px-3 py-2 text-swiggy-charcoal focus:outline-none focus:border-swiggy-orange"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="p-2 rounded-xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white disabled:opacity-40 transition"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
