"use client";

import { useRef, useState } from "react";
import { Plus, Copy, Trash2, Calculator, Upload, RotateCcw } from "lucide-react";
import { MODEL_CATALOG, PROVIDERS } from "@/lib/pricing/catalog";
import { parseUsageCsvToWorkloads } from "@/lib/csv/import-usage";
import type {
  ProviderId,
  QualityRequirement,
  TaskType,
  WorkloadLine,
} from "@/lib/schemas/workload";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";

export const DEFAULT_STARTER_WORKLOADS: WorkloadLine[] = [
  {
    id: "starter-1",
    name: "Customer Support Chat",
    provider: "openai",
    modelId: "gpt-4o",
    monthlyRequests: 40_000,
    avgInputTokens: 2_200,
    avgOutputTokens: 450,
    taskType: "chat",
    qualityRequirement: "good_enough",
    repeatedPrefixPercent: 60,
    batchEligiblePercent: 0,
  },
  {
    id: "starter-2",
    name: "Nightly Ticket Tagging",
    provider: "anthropic",
    modelId: "claude-sonnet-5.5",
    monthlyRequests: 200_000,
    avgInputTokens: 600,
    avgOutputTokens: 60,
    taskType: "classification",
    qualityRequirement: "cheapest_that_works",
    repeatedPrefixPercent: 40,
    batchEligiblePercent: 100,
  },
];

interface WorkloadBuilderProps {
  workloads: WorkloadLine[];
  onChange: (next: WorkloadLine[]) => void;
  onCalculate: () => void;
  onResetDefaults: () => void;
  validationErrors: Record<string, string>;
}

export function WorkloadBuilder({
  workloads,
  onChange,
  onCalculate,
  onResetDefaults,
  validationErrors,
}: WorkloadBuilderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvSuccess, setCsvSuccess] = useState<string | null>(null);

  function addWorkload() {
    if (workloads.length >= 20) return;
    const nextIdx = workloads.length + 1;
    const newLine: WorkloadLine = {
      id: `line-${Date.now()}-${nextIdx}`,
      name: `Workload ${nextIdx}`,
      provider: "openai",
      modelId: "gpt-6.2-sol",
      monthlyRequests: 25_000,
      avgInputTokens: 1_500,
      avgOutputTokens: 350,
      taskType: "chat",
      qualityRequirement: "good_enough",
      repeatedPrefixPercent: 25,
      batchEligiblePercent: 0,
    };
    onChange([...workloads, newLine]);
  }

  function duplicateWorkload(idx: number) {
    if (workloads.length >= 20) return;
    const source = workloads[idx];
    const copy: WorkloadLine = {
      ...source,
      id: `line-${Date.now()}-copy`,
      name: `${source.name} (Copy)`,
    };
    const next = [...workloads];
    next.splice(idx + 1, 0, copy);
    onChange(next);
  }

  function removeWorkload(idx: number) {
    if (workloads.length <= 1) return;
    onChange(workloads.filter((_, i) => i !== idx));
  }

  function updateField<K extends keyof WorkloadLine>(
    idx: number,
    field: K,
    value: WorkloadLine[K]
  ) {
    const next = [...workloads];
    const updated = { ...next[idx], [field]: value };
    if (field === "provider") {
      const models = MODEL_CATALOG.filter((m) => m.provider === value);
      if (models.length > 0) {
        updated.modelId = models[0].id;
      }
    }
    next[idx] = updated;
    onChange(next);
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setCsvError(null);
    setCsvSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseUsageCsvToWorkloads(text);
      onChange(imported);
      setCsvSuccess(
        `Imported ${imported.length} workload line${imported.length > 1 ? "s" : ""} from ${file.name}.`
      );
    } catch (err) {
      setCsvError(
        err instanceof Error ? err.message : "Could not parse CSV file."
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-zinc-950">
              Workload Calculator
            </h2>
            <Badge variant="neutral">
              {workloads.length} {workloads.length === 1 ? "line" : "lines"}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-zinc-600">
            Configure each LLM feature or background job. Drafts auto-save locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleCsvUpload}
            aria-label="Import OpenAI or Anthropic usage CSV"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onResetDefaults}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Demo
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={addWorkload}
            disabled={workloads.length >= 20}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Workload
          </Button>
        </div>
      </div>

      {csvError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {csvError}
        </div>
      )}
      {csvSuccess && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {csvSuccess}
        </div>
      )}

      <div className="mt-5 space-y-4">
        {workloads.map((line, idx) => {
          const modelsForProvider = MODEL_CATALOG.filter(
            (m) => m.provider === line.provider
          );
          const selectedModel = MODEL_CATALOG.find((m) => m.id === line.modelId);
          const lineErr = validationErrors[line.id];

          return (
            <div
              key={line.id}
              data-testid={`workload-row-${idx}`}
              className="rounded-xl border border-zinc-200 bg-zinc-50/40 p-4 transition-colors hover:border-zinc-300"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-900 text-xs font-semibold text-white">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-semibold text-zinc-900">
                    {line.name || `Workload ${idx + 1}`}
                  </span>
                  {selectedModel && (
                    <span className="hidden text-xs text-zinc-500 sm:inline">
                      ${selectedModel.inputPer1M}/1M in · ${selectedModel.outputPer1M}/1M out
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => duplicateWorkload(idx)}
                    title="Duplicate workload"
                    aria-label={`Duplicate ${line.name}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-950 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeWorkload(idx)}
                    disabled={workloads.length <= 1}
                    title="Delete workload"
                    aria-label={`Delete ${line.name}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor={`name-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Workload label
                  </label>
                  <Input
                    id={`name-${line.id}`}
                    value={line.name}
                    maxLength={80}
                    onChange={(e) => updateField(idx, "name", e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`provider-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Current provider
                  </label>
                  <Select
                    id={`provider-${line.id}`}
                    value={line.provider}
                    onChange={(e) =>
                      updateField(idx, "provider", e.target.value as ProviderId)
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
                  <label
                    htmlFor={`model-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Current model
                  </label>
                  <Select
                    id={`model-${line.id}`}
                    value={line.modelId}
                    onChange={(e) => updateField(idx, "modelId", e.target.value)}
                  >
                    {modelsForProvider.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.tierLabel} · ${m.inputPer1M}/${m.outputPer1M})
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label
                    htmlFor={`requests-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Monthly requests
                  </label>
                  <Input
                    id={`requests-${line.id}`}
                    type="number"
                    min={1}
                    max={1000000000}
                    value={line.monthlyRequests}
                    onChange={(e) =>
                      updateField(idx, "monthlyRequests", Number(e.target.value))
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor={`input-tokens-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Avg input tokens / req
                  </label>
                  <Input
                    id={`input-tokens-${line.id}`}
                    type="number"
                    min={1}
                    max={2000000}
                    value={line.avgInputTokens}
                    onChange={(e) =>
                      updateField(idx, "avgInputTokens", Number(e.target.value))
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor={`output-tokens-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Avg output tokens / req
                  </label>
                  <Input
                    id={`output-tokens-${line.id}`}
                    type="number"
                    min={1}
                    max={500000}
                    value={line.avgOutputTokens}
                    onChange={(e) =>
                      updateField(idx, "avgOutputTokens", Number(e.target.value))
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor={`task-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Task type
                  </label>
                  <Select
                    id={`task-${line.id}`}
                    value={line.taskType}
                    onChange={(e) =>
                      updateField(idx, "taskType", e.target.value as TaskType)
                    }
                  >
                    <option value="chat">Chat / Conversational</option>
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
                  <label
                    htmlFor={`quality-${line.id}`}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Quality requirement
                  </label>
                  <Select
                    id={`quality-${line.id}`}
                    value={line.qualityRequirement}
                    onChange={(e) =>
                      updateField(
                        idx,
                        "qualityRequirement",
                        e.target.value as QualityRequirement
                      )
                    }
                  >
                    <option value="must_stay_frontier">Must stay frontier</option>
                    <option value="good_enough">Good enough is fine</option>
                    <option value="cheapest_that_works">
                      Cheapest that works
                    </option>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor={`prefix-${line.id}`}
                      className="mb-1 block text-xs font-medium text-zinc-700"
                      title="Share of input tokens that repeat across requests (system prompt, docs)"
                    >
                      Repeated prefix %
                    </label>
                    <Input
                      id={`prefix-${line.id}`}
                      type="number"
                      min={0}
                      max={100}
                      value={line.repeatedPrefixPercent}
                      onChange={(e) =>
                        updateField(
                          idx,
                          "repeatedPrefixPercent",
                          Number(e.target.value)
                        )
                      }
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`batch-${line.id}`}
                      className="mb-1 block text-xs font-medium text-zinc-700"
                      title="Share of requests that can wait up to 24 hours for async batch execution"
                    >
                      Batch eligible %
                    </label>
                    <Input
                      id={`batch-${line.id}`}
                      type="number"
                      min={0}
                      max={100}
                      value={line.batchEligiblePercent}
                      onChange={(e) =>
                        updateField(
                          idx,
                          "batchEligiblePercent",
                          Number(e.target.value)
                        )
                      }
                    />
                  </div>
                </div>
              </div>

              {lineErr && (
                <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
                  {lineErr}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
        <p className="text-xs text-zinc-500">
          100% deterministic math · No email required to view full audit
        </p>
        <Button type="button" variant="emerald" size="lg" onClick={onCalculate}>
          <Calculator className="h-4 w-4" aria-hidden="true" />
          Calculate LLM Savings
        </Button>
      </div>
    </Card>
  );
}

