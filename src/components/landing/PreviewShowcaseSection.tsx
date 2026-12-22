import { useState } from 'react';
import { ArrowRight, Code2, Info, Sparkles } from 'lucide-react';
import type { MealDietaryPreference, MealQueryRequest } from '@/types';
import { Badge, Card, Container, SectionHeading } from '@/components/ui';

interface ExamplePreset {
  id: string;
  label: string;
  prompt: string;
  dietaryPreference: MealDietaryPreference;
  maxBudgetInr: number;
  campusZone: string;
}

const EXAMPLE_PRESETS: readonly ExamplePreset[] = [
  {
    id: 'quick-lunch',
    label: 'Quick veg lunch',
    prompt: 'Something filling and vegetarian between two afternoon lectures',
    dietaryPreference: 'vegetarian',
    maxBudgetInr: 220,
    campusZone: 'Academic Block',
  },
  {
    id: 'late-study',
    label: 'Late-night study bite',
    prompt: 'Warm comfort meal suitable for a long library session',
    dietaryPreference: 'any',
    maxBudgetInr: 280,
    campusZone: 'Central Library',
  },
  {
    id: 'light-bowl',
    label: 'Light vegan option',
    prompt: 'Fresh, light plant-based meal after an evening workout',
    dietaryPreference: 'vegan',
    maxBudgetInr: 300,
    campusZone: 'Hostel Zone',
  },
];

const DIETARY_OPTIONS: readonly { value: MealDietaryPreference; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'non-vegetarian', label: 'Non-Veg' },
];

export function PreviewShowcaseSection() {
  const [selectedId, setSelectedId] = useState<string>(EXAMPLE_PRESETS[0].id);
  const [prompt, setPrompt] = useState<string>(EXAMPLE_PRESETS[0].prompt);
  const [dietaryPreference, setDietaryPreference] = useState<MealDietaryPreference>(
    EXAMPLE_PRESETS[0].dietaryPreference,
  );
  const [maxBudgetInr, setMaxBudgetInr] = useState<number>(EXAMPLE_PRESETS[0].maxBudgetInr);
  const [campusZone, setCampusZone] = useState<string>(EXAMPLE_PRESETS[0].campusZone);

  const applyPreset = (preset: ExamplePreset) => {
    setSelectedId(preset.id);
    setPrompt(preset.prompt);
    setDietaryPreference(preset.dietaryPreference);
    setMaxBudgetInr(preset.maxBudgetInr);
    setCampusZone(preset.campusZone);
  };

  const payloadPreview: MealQueryRequest = {
    prompt: prompt.trim() || 'Describe your meal preference...',
    campusZone: campusZone.trim() || undefined,
    dietaryPreference,
    maxBudgetInr,
  };

  return (
    <section id="preview" className="border-t border-cream-300/70 bg-white py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Contract Preview"
          title="See how student intent maps to future APIs"
          description="Try adjusting the sample preference inputs below to inspect the exact TypeScript request contract prepared for future AI and Swiggy MCP calls. No live queries or orders are sent."
        />

        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive preference composer */}
          <Card className="flex flex-col gap-5 bg-cream-50/80 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-ink-900">
                <Sparkles className="h-4 w-4 text-brand-600" aria-hidden="true" />
                Sample Query Builder
              </div>
              <Badge variant="outline">Preview Only</Badge>
            </div>

            <div className="flex flex-wrap gap-2">
              {EXAMPLE_PRESETS.map((preset) => {
                const isActive = selectedId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-brand-600 text-white shadow-xs'
                        : 'border border-cream-300 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                  Meal Preference
                </span>
                <textarea
                  value={prompt}
                  onChange={(e) => {
                    setSelectedId('custom');
                    setPrompt(e.target.value);
                  }}
                  rows={2}
                  className="w-full resize-none rounded-xl border border-cream-300 bg-white px-4 py-3 text-sm text-ink-900 placeholder:text-ink-400 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                  placeholder="Describe what you feel like eating..."
                />
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                    Dietary Preference
                  </span>
                  <select
                    value={dietaryPreference}
                    onChange={(e) => {
                      setSelectedId('custom');
                      setDietaryPreference(e.target.value as MealDietaryPreference);
                    }}
                    className="w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-sm text-ink-900 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                  >
                    {DIETARY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                    Campus Zone
                  </span>
                  <input
                    type="text"
                    value={campusZone}
                    onChange={(e) => {
                      setSelectedId('custom');
                      setCampusZone(e.target.value);
                    }}
                    className="w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-sm text-ink-900 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                    placeholder="e.g., Central Library"
                  />
                </label>
              </div>

              <label className="block space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-ink-500">
                  <span>Target Budget Cap (Example)</span>
                  <span className="rounded-md bg-brand-100 px-2 py-0.5 font-mono text-brand-800 normal-case">
                    ₹{maxBudgetInr}
                  </span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={600}
                  step={20}
                  value={maxBudgetInr}
                  onChange={(e) => {
                    setSelectedId('custom');
                    setMaxBudgetInr(Number(e.target.value));
                  }}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-cream-300 accent-brand-600"
                />
              </label>
            </div>
          </Card>

          {/* Typed payload & honest integration notice */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-ink-800 bg-ink-900 text-cream-50 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                <span className="inline-flex items-center gap-2 font-mono text-xs text-brand-300">
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  MealQueryRequest
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-cream-200">
                  TypeScript Payload
                </span>
              </div>

              <pre className="overflow-x-auto px-5 py-5 font-mono text-xs leading-6 text-cream-100">
                <code>{JSON.stringify(payloadPreview, null, 2)}</code>
              </pre>

              <div className="border-t border-white/10 bg-white/[0.04] px-5 py-3.5 text-xs text-cream-300">
                <span className="inline-flex items-center gap-1.5 font-medium text-brand-300">
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  Next Phase Pipeline:
                </span>{' '}
                Backend API → AI Service → Swiggy MCP Proxy
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3.5 text-xs leading-relaxed text-brand-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
              <p>
                <strong>No fake results or ordering:</strong> Because live AI and Swiggy MCP backends are not connected in this initial build, this preview only demonstrates the client-side data contract.
              </p>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
