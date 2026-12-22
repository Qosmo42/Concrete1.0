"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import {
  calculatePortfolioOptimization,
  type PortfolioAuditResult,
} from "@/lib/cost-engine/calculator";
import {
  WorkloadListSchema,
  type WorkloadLine,
} from "@/lib/schemas/workload";
import { Navbar } from "@/components/navbar";
import { AiIntakeCard } from "@/components/ai-intake-card";
import {
  DEFAULT_STARTER_WORKLOADS,
  WorkloadBuilder,
} from "@/components/workload-builder";
import { ResultsDashboard } from "@/components/results-dashboard";
import { LandingSections } from "@/components/landing-sections";
import { Badge, Button } from "@/components/ui/primitives";

const DRAFT_STORAGE_KEY = "tokenpilot_workload_draft_v1";

export function OptimizerApp() {
  const optimizerRef = useRef<HTMLDivElement>(null);
  const manualRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const [workloads, setWorkloads] = useState<WorkloadLine[]>(
    DEFAULT_STARTER_WORKLOADS
  );
  const [hydrated, setHydrated] = useState(false);
  const [results, setResults] = useState<PortfolioAuditResult | null>(null);
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});

  // Restore saved draft from localStorage across page reloads
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsedJson = JSON.parse(raw);
        const validated = WorkloadListSchema.safeParse(parsedJson);
        if (validated.success) {
          setWorkloads(validated.data);
          setResults(calculatePortfolioOptimization(validated.data));
        } else {
          setResults(calculatePortfolioOptimization(DEFAULT_STARTER_WORKLOADS));
        }
      } else {
        setResults(calculatePortfolioOptimization(DEFAULT_STARTER_WORKLOADS));
      }
    } catch {
      setResults(calculatePortfolioOptimization(DEFAULT_STARTER_WORKLOADS));
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist draft whenever workloads change
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(workloads));
    } catch {
      // Ignore storage quota errors
    }
  }, [workloads, hydrated]);

  function runDeterministicCalculation(targetWorkloads: WorkloadLine[]) {
    const parsed = WorkloadListSchema.safeParse(targetWorkloads);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const idx = typeof issue.path[0] === "number" ? issue.path[0] : 0;
        const line = targetWorkloads[idx];
        if (line) {
          errs[line.id] = issue.message;
        }
      }
      setValidationErrors(errs);
      return;
    }

    setValidationErrors({});
    const computed = calculatePortfolioOptimization(parsed.data);
    setResults(computed);
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  function scrollToOptimizer() {
    optimizerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollToManual() {
    manualRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <Navbar onJumpToCalculator={scrollToOptimizer} />

      <main>
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-zinc-200/80 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="emerald">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Free LLM Cost Audit · No Login Required
                </Badge>
                <Badge variant="neutral">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Deterministic Math · 6 Providers
                </Badge>
              </div>

              <h1 className="mt-5 text-4xl font-bold tracking-tight text-zinc-950 sm:text-5xl">
                Stop overpaying 40–80% on LLM API calls.
              </h1>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg">
                Describe your AI workloads in plain English and get an instant,
                verifiable breakdown of model downgrades, prompt caching, batch
                APIs, and routing savings.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button
                  variant="emerald"
                  size="lg"
                  onClick={scrollToOptimizer}
                >
                  Calculate My LLM Savings
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    setWorkloads(DEFAULT_STARTER_WORKLOADS);
                    runDeterministicCalculation(DEFAULT_STARTER_WORKLOADS);
                  }}
                >
                  <Terminal className="h-4 w-4" aria-hidden="true" />
                  View Live Example Audit
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Optimizer Workspace */}
        <section
          id="optimizer"
          ref={optimizerRef}
          className="mx-auto max-w-6xl space-y-8 px-4 pt-10 sm:px-6"
        >
          <AiIntakeCard
            onApplyExtractedWorkloads={(imported) => {
              setWorkloads(imported);
              runDeterministicCalculation(imported);
            }}
            onFocusManualBuilder={scrollToManual}
          />

          <div ref={manualRef}>
            <WorkloadBuilder
              workloads={workloads}
              onChange={(next) => {
                setWorkloads(next);
                setValidationErrors({});
              }}
              onCalculate={() => runDeterministicCalculation(workloads)}
              onResetDefaults={() => {
                setWorkloads(DEFAULT_STARTER_WORKLOADS);
                setValidationErrors({});
                runDeterministicCalculation(DEFAULT_STARTER_WORKLOADS);
              }}
              validationErrors={validationErrors}
            />
          </div>

          {results && (
            <div ref={resultsRef} className="pt-2">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-zinc-950">
                    Your Cost Optimization Audit
                  </h2>
                  <p className="text-sm text-zinc-600">
                    Calculated deterministically from current published rates
                    (verified Dec 18, 2026).
                  </p>
                </div>
                <Badge variant="emerald">Instant Results</Badge>
              </div>

              <ResultsDashboard
                results={results}
                workloads={workloads}
              />
            </div>
          )}
        </section>

        <LandingSections />
      </main>
    </div>
  );
}

