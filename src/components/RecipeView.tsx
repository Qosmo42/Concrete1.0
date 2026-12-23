import {useState} from 'react';
import {Check, Clock, Copy, Printer} from 'lucide-react';
import type {AndaazRecipe} from '../types/andaaz';
import {
  buildRecipeMarkdown,
  countByQuantityLabel,
  formatTimestamp,
} from '../utils/recipeLogic';
import {
  DemoNoticeBar,
  EditorialImage,
  ProvenanceLabel,
  QuantityMarker,
  TimestampButton,
} from './EvidenceMarkers';

interface RecipeViewProps {
  recipe: AndaazRecipe;
  highlightedStepNumber: number | null;
  onOpenTimeline: () => void;
  onJumpToTimeline: (stepNumber: number, startSec: number) => void;
  onGoToUpload: () => void;
}

export function RecipeView({
  recipe,
  highlightedStepNumber,
  onOpenTimeline,
  onJumpToTimeline,
  onGoToUpload,
}: RecipeViewProps) {
  const [copied, setCopied] = useState(false);
  const counts = countByQuantityLabel(recipe.ingredients);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildRecipeMarkdown(recipe));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="max-w-6xl mx-auto px-5 sm:px-8 py-10 lg:py-14">
      {/* Demo Mode Disclosure */}
      {recipe.isDemo && (
        <div className="mb-8 no-print">
          <DemoNoticeBar onSwitchToUpload={onGoToUpload} />
        </div>
      )}

      {/* Recipe Header & Editorial Spread */}
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end pb-10 border-b border-[#E0D4C2]">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5D4E44]">
            <span>{recipe.isDemo ? 'Sample Recipe (Demo Mode)' : recipe.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatTimestamp(recipe.durationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.languageCode === 'hi-IN' ? 'Hindi (hi-IN)' : 'English (en-US)'}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-medium text-[#30251F] leading-[1.1] tracking-[-0.02em]">
            {recipe.title}
          </h1>

          <p className="text-base sm:text-lg text-[#5D4E44] leading-relaxed max-w-2xl">
            {recipe.subtitle}
          </p>

          <p className="text-sm text-[#5D4E44] leading-relaxed max-w-2xl pt-1">
            {recipe.storyNote}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-3 no-print">
            <button
              type="button"
              onClick={onOpenTimeline}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Open paired timeline</span>
            </button>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#30251F] border border-[#CFC0AA] hover:bg-[#F2ECE1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[#4F5E41] shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied recipe' : 'Copy markdown'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#30251F] border border-[#CFC0AA] hover:bg-[#F2ECE1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          {recipe.heroImageUrl ? (
            <EditorialImage
              src={recipe.heroImageUrl}
              alt={recipe.title}
              className="aspect-[16/10] rounded-lg shadow-[0_12px_32px_rgba(48,37,31,0.08)]"
              caption={
                recipe.isDemo
                  ? 'Illustrative serving photograph accompanying the Demo Mode sample recipe.'
                  : recipe.servingsNote
              }
            />
          ) : (
            <div className="bg-[#F2ECE1] border border-[#E0D4C2] rounded-lg p-6 space-y-2">
              <p className="text-xs font-medium text-[#5D4E44]">Evidence summary</p>
              <p className="font-display text-xl text-[#30251F]">{recipe.servingsNote}</p>
              <p className="text-sm text-[#5D4E44]">
                {recipe.visionServiceRan
                  ? 'Includes visual observations returned by your backend.'
                  : 'Generated from transcript only — no vision service ran on this video.'}
              </p>
            </div>
          )}
        </div>
      </header>

      {/* Main 2-column Cookbook Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 pt-12">
        {/* Left column: Ingredients */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#30251F]">
            <h2 className="font-display text-2xl font-medium text-[#30251F]">Ingredients</h2>
            <span className="text-xs font-mono tabular-nums text-[#5D4E44]">
              {recipe.ingredients.length} items
            </span>
          </div>

          <p className="mt-3 text-xs text-[#5D4E44] leading-relaxed">
            {recipe.servingsNote}
          </p>

          {/* Compact certainty tally */}
          <div className="mt-4 pb-4 border-b border-[#E0D4C2] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5D4E44] font-mono tabular-nums">
            <span>{counts.measured} Measured</span>
            <span aria-hidden="true">·</span>
            <span>{counts.estimated} Estimated</span>
            <span aria-hidden="true">·</span>
            <span>{counts.unknown} Unknown</span>
          </div>

          {recipe.ingredients.length === 0 ? (
            <p className="py-6 text-sm text-[#5D4E44]">
              No structured ingredients were returned in the backend response.
            </p>
          ) : (
            <ul className="divide-y divide-[#E0D4C2]">
              {recipe.ingredients.map((ing) => (
                <li key={ing.id} className="py-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-sm font-medium text-[#30251F]">{ing.name}</span>
                      {ing.hindiName && (
                        <span className="ml-2 font-hindi text-xs text-[#5D4E44]">
                          {ing.hindiName}
                        </span>
                      )}
                    </div>
                    <QuantityMarker label={ing.quantityLabel} compact />
                  </div>

                  <p className="text-sm text-[#5D4E44]">{ing.quantityDisplay}</p>

                  {ing.originalPhrase && (
                    <p className="text-xs italic text-[#75655A]">
                      Spoken: &ldquo;{ing.originalPhrase}&rdquo;
                    </p>
                  )}

                  {ing.note && <p className="text-xs text-[#5D4E44] leading-relaxed">{ing.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Right column: Numbered Steps */}
        <section className="lg:col-span-8 space-y-10">
          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#30251F]">
            <h2 className="font-display text-2xl font-medium text-[#30251F]">Method</h2>
            <span className="text-xs font-mono tabular-nums text-[#5D4E44]">
              {recipe.steps.length} steps
            </span>
          </div>

          {recipe.steps.length === 0 ? (
            <p className="py-6 text-sm text-[#5D4E44]">
              No step-by-step instructions were returned by the backend.
            </p>
          ) : (
            <ol className="divide-y divide-[#E0D4C2]">
              {recipe.steps.map((step) => {
                const isHighlighted = highlightedStepNumber === step.stepNumber;
                return (
                  <li
                    key={step.id}
                    id={`recipe-step-${step.stepNumber}`}
                    className={`py-8 first:pt-2 scroll-mt-24 transition-colors ${
                      isHighlighted ? 'bg-[#F2ECE1]/80 -mx-4 px-4 rounded-lg' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-sm font-medium text-[#A64B32] tabular-nums">
                          {String(step.stepNumber).padStart(2, '0')}
                        </span>
                        <h3 className="font-display text-xl sm:text-2xl font-medium text-[#30251F]">
                          {step.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-3">
                        <QuantityMarker label={step.quantityLabel} compact />
                        <TimestampButton
                          startSec={step.startSec}
                          endSec={step.endSec}
                          onClick={() => onJumpToTimeline(step.stepNumber, step.startSec)}
                        />
                      </div>
                    </div>

                    {/* Side-by-side Hindi Quote + Plain English */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 mt-4">
                      {step.originalQuoteHindi && (
                        <div className="md:col-span-5 bg-[#F2ECE1] rounded-md p-4 space-y-2">
                          <p className="text-[11px] font-medium text-[#5D4E44]">
                            Original Hindi speech
                          </p>
                          <p className="font-hindi text-[15px] leading-relaxed text-[#30251F]">
                            &ldquo;{step.originalQuoteHindi}&rdquo;
                          </p>
                          {step.transliteration && (
                            <p className="text-xs italic text-[#5D4E44] leading-relaxed">
                              {step.transliteration}
                            </p>
                          )}
                        </div>
                      )}

                      <div
                        className={
                          step.originalQuoteHindi ? 'md:col-span-7 space-y-3' : 'md:col-span-12 space-y-3'
                        }
                      >
                        <p className="text-[15px] leading-[1.7] text-[#30251F]">
                          {step.plainInstruction}
                        </p>

                        {step.sensoryCue && (
                          <p className="text-sm text-[#5D4E44] leading-relaxed">
                            <span className="font-medium text-[#30251F]">Sensory cue: </span>
                            {step.sensoryCue}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Visual Observation Evidence Row */}
                    <div className="mt-5 pt-4 border-t border-[#E0D4C2]/80 flex flex-col gap-2">
                      <ProvenanceLabel provenance={step.visualProvenance} />
                      <p className="text-sm text-[#5D4E44] leading-relaxed">{step.visualCue}</p>

                      {step.uncertaintyNote && (
                        <p className="text-xs text-[#8B5A23] leading-relaxed mt-1">
                          <span className="font-semibold">Uncertainty note: </span>
                          {step.uncertaintyNote}
                        </p>
                      )}
                    </div>

                    {step.imageUrl && (
                      <div className="mt-5 max-w-md">
                        <EditorialImage
                          src={step.imageUrl}
                          alt={`Visual reference for ${step.title}`}
                          className="aspect-[4/3] rounded-md"
                          caption={
                            recipe.isDemo
                              ? 'Illustrative reference frame for tempering stage.'
                              : undefined
                          }
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {/* Dadi's Tips & Uncertainty Panel */}
      <section className="mt-16 pt-12 border-t border-[#30251F] grid grid-cols-1 lg:grid-cols-2 gap-12">
        <div>
          <h2 className="font-display text-2xl font-medium text-[#30251F] mb-5">
            Dadi&rsquo;s tips
          </h2>
          {recipe.dadisTips.length === 0 ? (
            <p className="text-sm text-[#5D4E44]">No extra kitchen tips noted in this recording.</p>
          ) : (
            <ul className="space-y-4 divide-y divide-[#E0D4C2]">
              {recipe.dadisTips.map((tip, i) => (
                <li key={i} className="pt-4 first:pt-0 text-sm text-[#30251F] leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-[#F2ECE1] rounded-lg p-6 sm:p-7">
          <h2 className="font-display text-2xl font-medium text-[#30251F] mb-2">
            Uncertainty &amp; evidence log
          </h2>
          <p className="text-xs text-[#5D4E44] leading-relaxed mb-5">
            Places where exact weights, times, or visual proof were not stated — kept visible so you
            cook safely by intuition.
          </p>

          {recipe.uncertainties.length === 0 ? (
            <p className="text-sm text-[#5D4E44]">
              No explicit uncertainty notes were attached to this recipe. Always taste as you go.
            </p>
          ) : (
            <ul className="divide-y divide-[#CFC0AA]/70">
              {recipe.uncertainties.map((item) => (
                <li key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#30251F]">{item.topic}</span>
                    <TimestampButton
                      startSec={item.timestampSec}
                      onClick={() => onJumpToTimeline(1, item.timestampSec)}
                      ariaLabel={`Jump to ${item.topic} at ${formatTimestamp(item.timestampSec)}`}
                    />
                  </div>
                  {item.originalPhrase && (
                    <p className="text-xs italic text-[#5D4E44]">
                      Spoken: &ldquo;{item.originalPhrase}&rdquo;
                    </p>
                  )}
                  <p className="text-sm text-[#5D4E44] leading-relaxed">{item.explanation}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </article>
  );
}
