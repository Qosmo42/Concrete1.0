import {ArrowRight} from 'lucide-react';
import {DEMO_MEDIA} from '../data/demoRecipe';
import {EditorialImage, QuantityMarker} from './EvidenceMarkers';

interface LandingViewProps {
  onStartUpload: () => void;
  onOpenDemo: () => void;
  backendConfigured: boolean | null;
}

export function LandingView({
  onStartUpload,
  onOpenDemo,
  backendConfigured,
}: LandingViewProps) {
  return (
    <div className="paper-grain">
      {/* Hero Spread */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#5D4E44] tracking-wide mb-5">
              Family Cooking Archive · Hindi &amp; English
            </p>

            <h1 className="font-display text-[clamp(2.4rem,4.4vw,3.9rem)] leading-[1.08] font-medium text-[#30251F] tracking-[-0.02em]">
              Recipes, the way Dadi makes them.
            </h1>

            <p className="mt-6 text-base sm:text-lg text-[#5D4E44] leading-relaxed max-w-xl">
              Turn a family cooking video into a beginner-friendly recipe by pairing timestamped
              speech with visual cues — without ever inventing grams when someone says{' '}
              <span className="font-medium text-[#30251F] italic">&ldquo;thoda sa.&rdquo;</span>
            </p>

            <div className="mt-9 flex flex-col sm:flex-row sm:items-center gap-4">
              <button
                type="button"
                onClick={onStartUpload}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Turn a cooking video into a recipe</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#30251F] border border-[#CFC0AA] hover:border-[#30251F] hover:bg-[#F2ECE1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore sample recipe
              </button>
            </div>

            <p className="mt-5 text-xs text-[#5D4E44] leading-relaxed">
              {backendConfigured === true
                ? 'Live FastAPI backend connected via server proxy. Demo Mode remains available anytime.'
                : 'Try the clearly labelled Demo Mode sample right away — no AWS credentials required.'}
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialImage
              src={DEMO_MEDIA.heroDal}
              alt="Grandmother pouring sizzling cumin and garlic ghee tadka over yellow lentil dal in a brass bowl"
              className="aspect-[4/3] lg:h-full rounded-lg shadow-[0_12px_32px_rgba(48,37,31,0.08)]"
              caption="Fig. 1 — Pouring sizzling cumin, garlic, and chili tadka over golden dal."
            />
          </div>
        </div>
      </section>

      {/* Editorial Method Band */}
      <section className="border-t border-[#E0D4C2] bg-[#F2ECE1]/60">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#30251F] leading-tight">
              Built for how home kitchens actually speak
            </h2>
            <p className="mt-3 text-base text-[#5D4E44] leading-relaxed">
              Most recipe tools flatten family memory into rigid tablespoons. Andaaz Se keeps the
              original Hindi voice, timing, and honest uncertainty intact.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-12">
            <article className="border-t border-[#CFC0AA] pt-5">
              <p className="font-mono text-xs text-[#A64B32] tabular-nums mb-2">01</p>
              <h3 className="font-display text-xl font-medium text-[#30251F]">
                Original speech preserved
              </h3>
              <p className="mt-2.5 text-sm text-[#5D4E44] leading-relaxed">
                Every numbered step sits directly beside the timestamped Hindi quote and a calm,
                beginner-friendly English explanation so nothing gets lost in translation.
              </p>
            </article>

            <article className="border-t border-[#CFC0AA] pt-5">
              <p className="font-mono text-xs text-[#A64B32] tabular-nums mb-2">02</p>
              <h3 className="font-display text-xl font-medium text-[#30251F]">
                Honest visual cues
              </h3>
              <p className="mt-2.5 text-sm text-[#5D4E44] leading-relaxed">
                When visual observations are provided by your backend, they pair neatly on the
                timeline. When no vision service runs, the app tells you plainly.
              </p>
            </article>

            <article className="border-t border-[#CFC0AA] pt-5">
              <p className="font-mono text-xs text-[#A64B32] tabular-nums mb-2">03</p>
              <h3 className="font-display text-xl font-medium text-[#30251F]">
                Uncertainty labelled clearly
              </h3>
              <p className="mt-2.5 text-sm text-[#5D4E44] leading-relaxed">
                Every ingredient and step carries an explicit certainty label — Measured, Estimated,
                or Unknown — so cooks know when to reach for a spoon and when to trust their eyes.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Side-by-side Translation Example */}
      <section className="border-t border-[#E0D4C2]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-5">
              <EditorialImage
                src={DEMO_MEDIA.spiceBox}
                alt="Vintage brass masala dabba spice box opened on warm cream woven cloth"
                className="aspect-[4/3] rounded-lg shadow-[0_10px_28px_rgba(48,37,31,0.07)]"
                caption="Fig. 2 — Household spice spoons vary widely; Andaaz Se never invents gram weights."
              />
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#5D4E44] mb-2">Sample reading key</p>
                <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#30251F] leading-tight">
                  Never guessing &ldquo;1/2 tsp&rdquo; when the video didn&rsquo;t measure
                </h2>
              </div>

              <div className="divide-y divide-[#E0D4C2] border-y border-[#E0D4C2]">
                <div className="py-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <p className="font-hindi text-base text-[#30251F]">
                      &ldquo;एक कटोरी तुअर दाल लो&rdquo;
                    </p>
                    <p className="text-sm text-[#5D4E44] mt-0.5">
                      1 steel katori (same household bowl used for water)
                    </p>
                  </div>
                  <QuantityMarker label="measured" compact />
                </div>

                <div className="py-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <p className="font-hindi text-base text-[#30251F]">
                      &ldquo;दो चम्मच भर के घी गरम करो&rdquo;
                    </p>
                    <p className="text-sm text-[#5D4E44] mt-0.5">
                      About 2 generous home spoonfuls of ghee
                    </p>
                  </div>
                  <QuantityMarker label="estimated" compact />
                </div>

                <div className="py-4 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <p className="font-hindi text-base text-[#30251F]">
                      &ldquo;हल्दी थोड़ी सी, और नमक अपने अंदाज़ से&rdquo;
                    </p>
                    <p className="text-sm text-[#5D4E44] mt-0.5">
                      Kept unmeasured — adjust lightly and taste after tempering
                    </p>
                  </div>
                  <QuantityMarker label="unknown" compact />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenDemo}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#A64B32] hover:text-[#883B26] underline underline-offset-4 cursor-pointer"
                >
                  <span>Read the full sample Dal Tadka recipe</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
