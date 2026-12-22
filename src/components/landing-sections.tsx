import {
  Cpu,
  Layers,
  Lock,
  Repeat,
  Split,
  Zap,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { MODEL_CATALOG, PROVIDERS } from "@/lib/pricing/catalog";
import { Badge, Card } from "@/components/ui/primitives";

const FEATURES = [
  {
    icon: Layers,
    title: "Multi-workload stack modeling",
    description:
      "Model your customer support chat, nightly batch classifier, code copilot, and RAG pipeline separately with real token ratios.",
  },
  {
    icon: Zap,
    title: "Plain-English AI intake",
    description:
      "Describe your setup in plain text. Our server-side parser extracts structured workloads and flags every inferred assumption before math runs.",
  },
  {
    icon: Cpu,
    title: "Deterministic cost engine",
    description:
      "Zero AI hallucination in dollar math. All pricing, tier rules, and waterfall calculations execute in audited TypeScript code.",
  },
  {
    icon: Repeat,
    title: "Anti-double-counting waterfall",
    description:
      "We sequence Model Downgrade → Routing → Prompt Caching → Batch API → Meterline 20% so you never count caching on a replaced model.",
  },
  {
    icon: Split,
    title: "Honest model trade-offs",
    description:
      "Compare the top 3 eligible models per task with published benchmarks and clear caveats—and zero invented savings when your stack is already lean.",
  },
  {
    icon: Lock,
    title: "Privacy-first shareable reports",
    description:
      "Generate a public URL with a dynamic Open Graph savings card. Emails and company names are stripped from every shared report.",
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Describe or import workloads",
    detail:
      "Type a plain-English summary, upload an OpenAI/Anthropic usage CSV, or configure each workload line directly.",
  },
  {
    step: "02",
    title: "Verify inferred assumptions",
    detail:
      "Review any AI-inferred token counts or volume defaults side-by-side and tweak quality requirements per task.",
  },
  {
    step: "03",
    title: "Run the 5-stage cost waterfall",
    detail:
      "Deterministic TypeScript computes model downgrades, 35% routine routing, real provider cache discounts, 50% batch APIs, and Meterline 20%.",
  },
  {
    step: "04",
    title: "Share with your engineering team",
    detail:
      "Export a zero-PII public link for Slack or Notion, or email the full breakdown to your team.",
  },
];

const FAQS = [
  {
    q: "Is my data stored?",
    a: "Your workload drafts stay in your browser's local storage until you explicitly click Generate Public Report URL or submit your email. Public reports store only anonymized model names, volumes, and calculated savings—never your email, company name, or prompt text.",
  },
  {
    q: "How accurate is this?",
    a: "Every price comes directly from official provider rate cards verified on December 18, 2026 (listed in PRICING_SOURCES.md). We apply levers sequentially to prevent double-counting, model a conservative 98% cache-hit / 2% write-refresh ratio, and exclude Batch API discounts for providers that do not guarantee 50% off text LLMs.",
  },
  {
    q: "Does the AI calculate my savings?",
    a: "No. An LLM is used strictly for optional plain-English workload extraction, and you review every field before calculating. All pricing lookups, quality-tier matching, and savings math run in deterministic, unit-tested TypeScript code.",
  },
  {
    q: "What if I want to stay on a frontier model?",
    a: 'Select "Must stay frontier" on any workload line. TokenPilot will never downgrade that line to a mid-tier or small model and will disable routine-query routing, focusing strictly on prompt caching, batch APIs, and Meterline committed capacity.',
  },
  {
    q: "How does Meterline add an extra 20% discount?",
    a: "Meterline aggregates committed-use capacity across providers and pairs it with an intelligent routing gateway. That lets teams capture a flat 20% discount off list API pricing on top of engineering optimizations like caching and batching.",
  },
];

export function LandingSections() {
  const providerList = Object.values(PROVIDERS);

  return (
    <div className="space-y-20 py-16">
      {/* Mocked social proof strip (explicitly labeled as mocked per assignment rules) */}
      <section aria-label="Social proof" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Trusted by engineering teams auditing LLM spend{" "}
              <span className="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-normal normal-case text-zinc-500">
                Sample teams (mocked preview)
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-6 text-sm font-semibold text-zinc-400">
              <span>Northstar Ops</span>
              <span>RelayStack</span>
              <span>Finch DevTools</span>
              <span>Kestrel AI</span>
              <span>Cortex Support</span>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <Badge variant="neutral">Built for engineering skepticism</Badge>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
            Real cost math, zero black-box hype
          </h2>
          <p className="mt-2 text-base text-zinc-600">
            Every recommendation traces to a published provider rate card and an
            open benchmark tier.
          </p>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <Card key={f.title} className="p-6">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-zinc-950">
                  {f.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
                  {f.description}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-3xl bg-zinc-950 px-6 py-12 text-white sm:px-10">
          <div className="max-w-2xl">
            <Badge
              variant="emerald"
              className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
            >
              How it works
            </Badge>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              From plain English to an audited cost plan in 30 seconds
            </h2>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5"
              >
                <span className="font-mono-code text-xs font-semibold text-emerald-400">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 text-base font-semibold text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Supported Providers & Pricing Table */}
      <section id="providers" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge variant="neutral">6 Supported Providers · 18 Models</Badge>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
              Live verified pricing catalog
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600">
              Flagship, mid-tier, and smallest models across proprietary and
              open-weight hosted APIs (verified Dec 18, 2026).
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {providerList.map((provider) => {
            const models = MODEL_CATALOG.filter(
              (m) => m.provider === provider.id
            );
            return (
              <Card key={provider.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-zinc-950">
                      {provider.name}
                    </h3>
                    <a
                      href={provider.pricingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Official pricing <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
                    {provider.notes}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Badge variant={provider.supportsCaching ? "emerald" : "neutral"}>
                      {provider.supportsCaching ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : null}
                      Caching: {provider.supportsCaching ? "Yes" : "No"}
                    </Badge>
                    <Badge variant={provider.supportsBatch ? "blue" : "neutral"}>
                      Batch 50%: {provider.supportsBatch ? "Yes" : "No"}
                    </Badge>
                  </div>
                </div>

                <ul className="mt-4 divide-y divide-zinc-100 border-t border-zinc-100 pt-2 text-xs">
                  {models.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span className="font-medium text-zinc-900">{m.name}</span>
                      <span className="tabular-nums text-zinc-600">
                        ${m.inputPer1M.toFixed(2)} / ${m.outputPer1M.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="text-center">
          <Badge variant="neutral">FAQ</Badge>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
            Common engineering questions
          </h2>
        </div>

        <div className="mt-8 space-y-3">
          {FAQS.map((item) => (
            <Card key={item.q} className="p-5 sm:p-6">
              <h3 className="text-base font-semibold text-zinc-950">{item.q}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                {item.a}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-200 bg-white pt-10 pb-8">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 px-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6">
          <div>
            <span className="font-semibold text-zinc-900">TokenPilot</span> ·
            Built for Meterline (fictional company for Credex Round 1 assignment).
          </div>
          <div className="flex flex-wrap gap-5">
            <a href="#optimizer" className="hover:text-zinc-900">
              Calculator
            </a>
            <a href="#providers" className="hover:text-zinc-900">
              Pricing Sources
            </a>
            <a href="#faq" className="hover:text-zinc-900">
              Privacy &amp; FAQ
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

