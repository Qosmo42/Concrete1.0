"use client";

import { useState } from "react";
import { Sparkles, AlertTriangle, CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { MODEL_CATALOG, PROVIDERS } from "@/lib/pricing/catalog";
import type {
  ExtractedWorkloadLine,
  ProviderId,
  QualityRequirement,
  TaskType,
  WorkloadLine,
} from "@/lib/schemas/workload";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";

const SAMPLE_PROMPTS = [
  {
    label: "Support bot + nightly tagger",
    text: "We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets.",
  },
  {
    label: "Coding copilot + RAG search",
    text: "Our coding assistant uses Claude Opus 5.5 for 25,000 requests/mo (~3500 input tokens, 900 output tokens) and a RAG docs Q&A bot on GPT-4o handling 120k queries/mo with a 65% repeated system context.",
  },
];

interface AiIntakeCardProps {
  onApplyExtractedWorkloads: (lines: WorkloadLine[]) => void;
  onFocusManualBuilder: () => void;
}

export function AiIntakeCard({
  onApplyExtractedWorkloads,
  onFocusManualBuilder,
}: AiIntakeCardProps) {
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [missingWarnings, setMissingWarnings] = useState<string[]>([]);
  const [extracted, setExtracted] = useState<ExtractedWorkloadLine[] | null>(
    null
  );
  const [providerUsed, setProviderUsed] = useState<string | null>(null);

  async function handleExtract(e: React.FormEvent) {
    e.preventDefault();
    if (description.trim().length < 10) {
      setFallbackNotice(
        "Please enter at least 10 characters describing your LLM workload, or add workloads manually below."
      );
      return;
    }

    setLoading(true);
    setFallbackNotice(null);
    setExtracted(null);
    setMissingWarnings([]);

    try {
      const res = await fetch("/api/parse-workload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        message?: string;
        fallbackToManual?: boolean;
        providerUsed?: string;
        data?: {
          workloads: ExtractedWorkloadLine[];
          missingInfoWarnings: string[];
        };
      };

      if (!res.ok || !payload.ok || !payload.data) {
        setFallbackNotice(
          payload.message ||
            "AI intake could not parse your description. Please use the manual workload form below."
        );
        return;
      }

      setExtracted(payload.data.workloads);
      setMissingWarnings(payload.data.missingInfoWarnings ?? []);
      setProviderUsed(payload.providerUsed ?? null);
    } catch {
      setFallbackNotice(
        "Network error calling AI intake. Falling back to manual workload entry below."
      );
    } finally {
      setLoading(false);
    }
  }

  function updateExtractedField<K extends keyof ExtractedWorkloadLine>(
    idx: number,
    key: K,
    value: ExtractedWorkloadLine[K]
  ) {
    setExtracted((prev) => {
      if (!prev) return prev;
      const next = [...prev];
      const updated = { ...next[idx], [key]: value };
      if (key === "provider") {
        const firstModel = MODEL_CATALOG.find((m) => m.provider === value);
        if (firstModel) updated.modelId = firstModel.id;
      }
      // Remove field from inferredFields once the user explicitly edits it
      updated.inferredFields = updated.inferredFields.filter((f) => f !== key);
      next[idx] = updated;
      return next;
    });
  }

  function handleConfirmImport() {
    if (!extracted || extracted.length === 0) return;
    const finalized: WorkloadLine[] = extracted.map((item, idx) => ({
      id: `ai-${Date.now()}-${idx}`,
      name: item.name,
      provider: item.provider,
      modelId: item.modelId,
      monthlyRequests: Number(item.monthlyRequests) || 1000,
      avgInputTokens: Number(item.avgInputTokens) || 1000,
      avgOutputTokens: Number(item.avgOutputTokens) || 300,
      taskType: item.taskType,
      qualityRequirement: item.qualityRequirement,
      repeatedPrefixPercent: Number(item.repeatedPrefixPercent) || 0,
      batchEligiblePercent: Number(item.batchEligiblePercent) || 0,
    }));
    onApplyExtractedWorkloads(finalized);
    setExtracted(null);
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="emerald">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI Plain-English Intake
            </Badge>
            <span className="text-xs text-zinc-500">
              Extracts structured fields only — deterministic code handles all math
            </span>
          </div>
          <h2 className="mt-2 text-lg font-semibold text-zinc-950">
            Describe your LLM stack in plain English
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            Not sure about token counts? Paste a rough description. You review and
            edit every inferred number before any cost is calculated.
          </p>
        </div>
      </div>

      <form onSubmit={handleExtract} className="mt-4 space-y-3">
        <div>
          <label htmlFor="ai-intake-textarea" className="sr-only">
            Describe your LLM workloads in plain English
          </label>
          <textarea
            id="ai-intake-textarea"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder='e.g. "We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets."'
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
            <div className="flex flex-wrap items-center gap-2">
              <span>Try example:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setDescription(sample.text);
                    setFallbackNotice(null);
                  }}
                  className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
            <span className="tabular-nums">{description.length}/2000</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Extracting workloads...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Parse into Workload Table
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onFocusManualBuilder}
          >
            Skip AI &amp; edit manually
          </Button>
        </div>
      </form>

      {fallbackNotice && (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-medium">Manual fallback active</p>
              <p className="text-amber-800">{fallbackNotice}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onFocusManualBuilder}
            className="shrink-0"
          >
            Go to Manual Form
          </Button>
        </div>
      )}

      {extracted && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-zinc-950">
                Review extracted workloads before calculating ({extracted.length} found)
              </h3>
              {providerUsed && (
                <Badge variant="neutral">via {providerUsed}</Badge>
              )}
            </div>
            <Badge variant="amber">Highlighted badges = AI-inferred</Badge>
          </div>

          {missingWarnings.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {missingWarnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}

          <div className="mt-4 space-y-4">
            {extracted.map((line, idx) => {
              const isInferred = (field: string) =>
                line.inferredFields.includes(field);
              const modelsForProvider = MODEL_CATALOG.filter(
                (m) => m.provider === line.provider
              );

              return (
                <div
                  key={idx}
                  className="rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs"
                >
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Workload Name
                        {isInferred("name") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Input
                        value={line.name}
                        onChange={(e) =>
                          updateExtractedField(idx, "name", e.target.value)
                        }
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Provider
                        {isInferred("provider") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Select
                        value={line.provider}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "provider",
                            e.target.value as ProviderId
                          )
                        }
                      >
                        {Object.values(PROVIDERS).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Model
                        {isInferred("modelId") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Select
                        value={line.modelId}
                        onChange={(e) =>
                          updateExtractedField(idx, "modelId", e.target.value)
                        }
                      >
                        {modelsForProvider.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (${m.inputPer1M}/${m.outputPer1M})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Task Type
                        {isInferred("taskType") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Select
                        value={line.taskType}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "taskType",
                            e.target.value as TaskType
                          )
                        }
                      >
                        <option value="chat">Chat / Support</option>
                        <option value="classification">
                          Classification / Extraction
                        </option>
                        <option value="summarisation">Summarisation</option>
                        <option value="code">Code Generation</option>
                        <option value="rag">RAG / Q&amp;A</option>
                        <option value="agentic">Agentic / Multi-step</option>
                      </Select>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Monthly Requests
                        {isInferred("monthlyRequests") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={line.monthlyRequests}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "monthlyRequests",
                            Number(e.target.value)
                          )
                        }
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Avg Input Tokens
                        {isInferred("avgInputTokens") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={line.avgInputTokens}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "avgInputTokens",
                            Number(e.target.value)
                          )
                        }
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Avg Output Tokens
                        {isInferred("avgOutputTokens") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={line.avgOutputTokens}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "avgOutputTokens",
                            Number(e.target.value)
                          )
                        }
                      />
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700">
                        Quality Bar
                        {isInferred("qualityRequirement") && (
                          <Badge variant="amber">AI-inferred</Badge>
                        )}
                      </label>
                      <Select
                        value={line.qualityRequirement}
                        onChange={(e) =>
                          updateExtractedField(
                            idx,
                            "qualityRequirement",
                            e.target.value as QualityRequirement
                          )
                        }
                      >
                        <option value="must_stay_frontier">
                          Must stay frontier
                        </option>
                        <option value="good_enough">Good enough is fine</option>
                        <option value="cheapest_that_works">
                          Cheapest that works
                        </option>
                      </Select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExtracted(null)}
            >
              Discard
            </Button>
            <Button
              type="button"
              variant="emerald"
              onClick={handleConfirmImport}
            >
              Confirm &amp; Calculate Savings
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

