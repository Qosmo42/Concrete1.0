import { Check, Cpu, PlugZap, Server } from 'lucide-react';
import { INTEGRATION_LAYERS } from '@/data/landing';
import { getSwiggyMcpStatus } from '@/services/mcp';
import type { IntegrationKey } from '@/types';
import { Badge, Card, Container, SectionHeading } from '@/components/ui';

const layerIcons: Record<IntegrationKey, typeof Server> = {
  'backend-api': Server,
  'ai-assistant': Cpu,
  'swiggy-mcp': PlugZap,
};

export function ArchitectureSection() {
  const mcpHealth = getSwiggyMcpStatus();

  return (
    <section id="architecture" className="border-t border-cream-300/70 bg-cream-100 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Scalable Architecture"
          title="Prepared for real integrations, free of mocks"
          description="Every external boundary lives inside its own typed service module under src/services. Until real environment variables and backend proxies are supplied, each layer transparently reports its disconnected state."
        />

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {INTEGRATION_LAYERS.map((layer) => {
            const Icon = layerIcons[layer.key];
            return (
              <Card key={layer.key} className="flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <Badge variant="neutral">
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-amber-500"
                        aria-hidden="true"
                      />
                      {layer.statusLabel}
                    </Badge>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">
                      {layer.subtitle}
                    </p>
                    <h3 className="mt-1 text-xl font-bold tracking-tight text-ink-900">
                      {layer.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-500">{layer.description}</p>
                  </div>

                  <ul className="space-y-2.5 pt-1">
                    {layer.responsibilities.map((point) => (
                      <li key={point} className="flex items-start gap-2.5 text-sm text-ink-700">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-brand-600"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-cream-200 pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                    Environment Variable
                  </p>
                  <code className="mt-1 inline-block rounded-lg bg-cream-200/80 px-2.5 py-1 font-mono text-xs text-ink-800">
                    {layer.envKey}
                  </code>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Live MCP Health Banner */}
        <div className="mt-8 rounded-2xl border border-cream-300 bg-white px-6 py-4 shadow-[var(--shadow-soft)]">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
              <span className="text-sm font-bold text-ink-900">
                Swiggy MCP Bridge Status: {mcpHealth.proxyConfigured ? 'Proxy Configured' : 'Not Connected'}
              </span>
            </div>
            <p className="text-xs text-ink-500">{mcpHealth.message}</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
