import {useEffect, useRef, useState} from 'react';
import {ArrowUpRight, Play} from 'lucide-react';
import type {AndaazRecipe} from '../types/andaaz';
import {
  filterTimelineSegments,
  formatTimestamp,
  type TimelineFilter,
} from '../utils/recipeLogic';
import {
  DemoNoticeBar,
  EditorialImage,
  ProvenanceLabel,
  QuantityMarker,
} from './EvidenceMarkers';
import {DEMO_MEDIA} from '../data/demoRecipe';

interface TimelineViewProps {
  recipe: AndaazRecipe;
  localVideoUrl: string | null;
  activeTimestampSec: number | null;
  onJumpToRecipeStep: (stepNumber: number) => void;
  onGoToUpload: () => void;
}

const FILTERS: Array<{id: TimelineFilter; label: string}> = [
  {id: 'all', label: 'All moments'},
  {id: 'speech', label: 'Spoken cues'},
  {id: 'visual', label: 'Visual notes'},
  {id: 'uncertainty', label: 'Uncertain'},
];

export function TimelineView({
  recipe,
  localVideoUrl,
  activeTimestampSec,
  onJumpToRecipeStep,
  onGoToUpload,
}: TimelineViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);

  const segments = filterTimelineSegments(recipe.timeline, filter);

  useEffect(() => {
    if (activeTimestampSec === null) return;
    const match = recipe.timeline.find(
      (s) => activeTimestampSec >= s.startSec && activeTimestampSec <= s.endSec,
    );
    if (match) {
      setSelectedSegId(match.id);
      const el = document.getElementById(`timeline-seg-${match.id}`);
      el?.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
    if (videoRef.current) {
      videoRef.current.currentTime = activeTimestampSec;
    }
  }, [activeTimestampSec, recipe.timeline]);

  const handleSegmentClick = (segId: string, startSec: number) => {
    setSelectedSegId(segId);
    if (videoRef.current) {
      videoRef.current.currentTime = startSec;
      videoRef.current.play().catch(() => {
        // Autoplay may be blocked; seeking still works cleanly.
      });
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-10 lg:py-14">
      {recipe.isDemo && (
        <div className="mb-8">
          <DemoNoticeBar onSwitchToUpload={onGoToUpload} />
        </div>
      )}

      <div className="pb-8 border-b border-[#E0D4C2] flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-[#5D4E44] mb-2">Paired cooking timeline</p>
          <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#30251F] leading-tight">
            {recipe.title}
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#5D4E44] max-w-2xl leading-relaxed">
            Click any timestamped speech segment to highlight it beside its paired visual note or
            jump directly back to the matching recipe step.
          </p>
        </div>

        {/* Interactive filter bar (functional segmented buttons) */}
        <div
          role="group"
          aria-label="Filter timeline moments"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-[#F2ECE1] border border-[#E0D4C2] rounded-lg self-start md:self-auto shrink-0"
        >
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#FAF6EF] text-[#30251F] shadow-sm'
                    : 'text-[#5D4E44] hover:text-[#30251F]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional local uploaded video player OR editorial still */}
      <div className="my-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-[#F2ECE1] rounded-lg p-5 border border-[#E0D4C2]">
        <div className="md:col-span-5">
          {localVideoUrl ? (
            <video
              ref={videoRef}
              src={localVideoUrl}
              controls
              className="w-full rounded-md bg-[#30251F] aspect-video"
            />
          ) : (
            <EditorialImage
              src={recipe.detailImageUrl || DEMO_MEDIA.tadkaSizzle}
              alt="Close-up of cumin seeds and golden garlic sizzling in a small tadka pan"
              className="aspect-[4/3] rounded-md"
            />
          )}
        </div>
        <div className="md:col-span-7 space-y-2">
          <p className="text-xs font-medium text-[#5D4E44]">
            {localVideoUrl ? 'Local video preview' : recipe.isDemo ? 'Sample media reference' : 'Transcript-only view'}
          </p>
          <p className="font-display text-xl font-medium text-[#30251F]">
            {recipe.timeline.length} aligned moments · {formatTimestamp(recipe.durationSec)} total
          </p>
          <p className="text-sm text-[#5D4E44] leading-relaxed">
            {localVideoUrl
              ? 'Clicking a segment below seeks this local MP4 preview directly to that spoken moment.'
              : recipe.isDemo
                ? 'In Demo Mode, hand-authored sample notes illustrate how speech and visual observations align. Upload your own MP4 to scrub the recording live.'
                : recipe.visionServiceRan
                  ? 'Moments pair timestamped speech with visual observations returned by your backend.'
                  : 'No visual observation service ran for this video. Visual notes clearly reflect transcript-only provenance.'}
          </p>
        </div>
      </div>

      {/* Timeline Segments */}
      {segments.length === 0 ? (
        <div className="py-16 text-center border-y border-[#E0D4C2] space-y-3">
          <p className="font-display text-xl text-[#30251F]">No moments match this filter</p>
          <p className="text-sm text-[#5D4E44]">
            Try switching back to &ldquo;All moments&rdquo; to see every spoken segment.
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="text-sm font-medium text-[#A64B32] underline underline-offset-4 cursor-pointer"
          >
            Show all moments
          </button>
        </div>
      ) : (
        <ol className="divide-y divide-[#E0D4C2] border-y border-[#E0D4C2]">
          {segments.map((seg) => {
            const isSelected = selectedSegId === seg.id;
            return (
              <li
                key={seg.id}
                id={`timeline-seg-${seg.id}`}
                className={`py-7 scroll-mt-24 transition-colors ${
                  isSelected ? 'bg-[#F2ECE1]/85 -mx-4 px-4 rounded-lg' : ''
                }`}
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8">
                  {/* Timestamp rail */}
                  <div className="md:col-span-3 flex md:flex-col items-center md:items-start justify-between md:justify-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSegmentClick(seg.id, seg.startSec)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md font-mono text-xs tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                        isSelected
                          ? 'bg-[#A64B32] text-[#FAF6EF] border-[#A64B32]'
                          : 'bg-[#F2ECE1] hover:bg-[#E5DAC8] text-[#30251F] border-[#E0D4C2]'
                      }`}
                    >
                      <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>
                        {formatTimestamp(seg.startSec)} – {formatTimestamp(seg.endSec)}
                      </span>
                    </button>

                    <div className="flex items-center gap-2 text-xs text-[#5D4E44]">
                      <span>Step {seg.stepNumber}</span>
                      <span aria-hidden="true">·</span>
                      <QuantityMarker label={seg.quantityLabel} compact />
                    </div>
                  </div>

                  {/* Speech + Visual pair */}
                  <div className="md:col-span-9 space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div className="space-y-2">
                        <p className="text-[11px] font-medium text-[#5D4E44]">
                          {seg.speakerLabel} · Spoken cue
                        </p>
                        {seg.originalQuoteHindi && (
                          <p className="font-hindi text-[15px] leading-relaxed text-[#30251F]">
                            &ldquo;{seg.originalQuoteHindi}&rdquo;
                          </p>
                        )}
                        {seg.transliteration && (
                          <p className="text-xs italic text-[#5D4E44]">{seg.transliteration}</p>
                        )}
                        <p className="text-sm text-[#5D4E44] leading-relaxed">
                          {seg.englishSummary}
                        </p>
                      </div>

                      <div className="bg-[#FAF6EF] border border-[#E0D4C2] rounded-md p-4 space-y-2">
                        <ProvenanceLabel provenance={seg.visualProvenance} />
                        <p className="text-sm text-[#30251F] leading-relaxed">
                          {seg.visualObservation}
                        </p>
                        <p className="text-xs text-[#5D4E44]">{seg.evidenceNote}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => onJumpToRecipeStep(seg.stepNumber)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#A64B32] hover:text-[#883B26] underline underline-offset-4 cursor-pointer"
                      >
                        <span>View step {seg.stepNumber} in recipe</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
