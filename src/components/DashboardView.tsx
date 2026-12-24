import React, { useMemo, useState } from 'react';
import { Search, X, Clock, Target } from 'lucide-react';
import type { MasteryStage, Place, PlaceCategory, StoredCardState } from '../types';
import { PLACES, formatArea, formatPopulation, getCategoryLabel } from '../data/places';
import {
  MASTERY_STAGE_META,
  STAGE_ORDER,
  computeMasteryBreakdown,
  formatDuration,
  getMasteryStage,
} from '../lib/fsrsEngine';
import { WorldMap } from './WorldMap';

interface DashboardViewProps {
  cards: Record<string, StoredCardState>;
  showMicrostateDots: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  cards,
  showMicrostateDots,
}) => {
  const [selectedStageFilter, setSelectedStageFilter] = useState<MasteryStage | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'countries' | PlaceCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedPlace, setInspectedPlace] = useState<Place | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const masteryMap = useMemo(() => {
    const map: Record<string, MasteryStage> = {};
    for (const p of PLACES) {
      map[p.id] = getMasteryStage(cards[p.id]);
    }
    return map;
  }, [cards]);

  const breakdown = useMemo(() => computeMasteryBreakdown(cards), [cards]);

  const filteredPlaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PLACES.filter((p) => {
      if (selectedStageFilter && masteryMap[p.id] !== selectedStageFilter) return false;
      if (categoryFilter === 'countries' && p.category === 'territory') return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'countries' &&
        p.category !== categoryFilter
      ) {
        return false;
      }
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !(p.parent && p.parent.toLowerCase().includes(q)) &&
        !p.continent.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).sort((a, b) => b.population - a.population);
  }, [selectedStageFilter, categoryFilter, searchQuery, masteryMap]);

  const handleInspect = (place: Place) => {
    setInspectedPlace(place);
    setFocusTrigger((n) => n + 1);
  };

  const toggleStage = (stage: MasteryStage) => {
    setSelectedStageFilter((prev) => (prev === stage ? null : stage));
  };

  const inspectedCard = inspectedPlace ? cards[inspectedPlace.id] : undefined;
  const inspectedStage = inspectedPlace ? masteryMap[inspectedPlace.id] : 'unseen';
  const inspectedAccuracy =
    inspectedCard && inspectedCard.totalReviews > 0
      ? Math.round((inspectedCard.correctReviews / inspectedCard.totalReviews) * 100)
      : null;

  return (
    <div className="h-full overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-6xl space-y-5 px-3 py-4 sm:px-6 sm:py-6">
        {/* Overall Progress Hero Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-600">
                Overall Mastery Progress
              </p>
              <div className="mt-1 flex items-baseline gap-3">
                <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                  {breakdown.progressPercent.toFixed(1)}%
                </h2>
                <span className="text-sm font-medium text-slate-500">
                  {breakdown.seenCount} of {breakdown.total} places seen
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                193 UN member states + 4 non-UN countries (197 countries) + 50 inhabited territories
              </p>
            </div>

            {selectedStageFilter && (
              <button
                type="button"
                onClick={() => setSelectedStageFilter(null)}
                className="inline-flex items-center gap-1.5 self-start rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:self-auto"
              >
                <span>Filter: {MASTERY_STAGE_META[selectedStageFilter].label}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Stacked Progress Bar */}
          <div className="mt-4 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-200">
            {STAGE_ORDER.map((stage) => {
              const count = breakdown.counts[stage];
              if (count === 0) return null;
              const pct = (count / breakdown.total) * 100;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => toggleStage(stage)}
                  title={`${MASTERY_STAGE_META[stage].label}: ${count}`}
                  style={{ width: `${pct}%`, backgroundColor: MASTERY_STAGE_META[stage].color }}
                  className="h-full transition-opacity hover:opacity-85"
                />
              );
            })}
          </div>

          {/* 6 Stage Breakdown Cards */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {STAGE_ORDER.map((stage) => {
              const meta = MASTERY_STAGE_META[stage];
              const count = breakdown.counts[stage];
              const isSelected = selectedStageFilter === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => toggleStage(stage)}
                  className={`flex flex-col rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50/70 text-slate-900 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className={`text-xl font-bold ${isSelected ? 'text-white' : 'text-slate-900'}`}>
                      {count}
                    </span>
                  </div>
                  <div
                    className={`mt-1 text-[11px] font-semibold leading-tight ${
                      isSelected ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    {meta.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Color-Coded Mastery World Map */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Mastery World Map</h3>
              <p className="text-xs text-slate-500">
                Tap or hover any country or territory dot to inspect its review status
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
              {STAGE_ORDER.map((stage) => (
                <span key={stage} className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: MASTERY_STAGE_META[stage].color }}
                  />
                  <span>{MASTERY_STAGE_META[stage].shortLabel}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="relative h-[340px] w-full sm:h-[440px]">
            <WorldMap
              mode="mastery"
              masteryMap={masteryMap}
              highlightStage={selectedStageFilter}
              selectedId={inspectedPlace?.id ?? null}
              focusPlaceId={inspectedPlace?.id ?? null}
              focusTrigger={focusTrigger}
              showMicrostateDots={showMicrostateDots}
              interactive={true}
              showHoverTooltip={true}
              onPlaceClick={handleInspect}
            />

            {/* Inspected Place Floating Card */}
            {inspectedPlace && (
              <div className="animate-slide-up absolute bottom-3 left-3 z-20 w-[min(320px,calc(100%-64px))] rounded-2xl border border-slate-200 bg-white/96 p-3.5 shadow-xl backdrop-blur-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{inspectedPlace.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {getCategoryLabel(inspectedPlace)} • {inspectedPlace.continent}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedPlace(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Close inspector"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: `${MASTERY_STAGE_META[inspectedStage].color}28`,
                      color: inspectedStage === 'unseen' ? '#334155' : '#0f172a',
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: MASTERY_STAGE_META[inspectedStage].color }}
                    />
                    {MASTERY_STAGE_META[inspectedStage].label}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    <span className="text-slate-400">Pop:</span>{' '}
                    <strong className="font-semibold text-slate-800">
                      {formatPopulation(inspectedPlace.population)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Area:</span>{' '}
                    <strong className="font-semibold text-slate-800">
                      {formatArea(inspectedPlace.areaKm2)}
                    </strong>
                  </div>
                  {inspectedCard && inspectedCard.totalReviews > 0 && (
                    <>
                      <div className="flex items-center gap-1">
                        <Target className="h-3 w-3 text-slate-400" />
                        <span>
                          {inspectedAccuracy}% ({inspectedCard.correctReviews}/{inspectedCard.totalReviews})
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-400" />
                        <span>
                          {new Date(inspectedCard.card.due).getTime() <= Date.now()
                            ? 'Due now'
                            : `In ${formatDuration(new Date(inspectedCard.card.due).getTime() - Date.now())}`}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Searchable Directory of All 247 Places */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              All Places ({filteredPlaces.length} of {PLACES.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56 sm:flex-initial">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search place or region..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | 'countries' | PlaceCategory)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-sky-400 focus:bg-white focus:outline-none"
              >
                <option value="all">All (247)</option>
                <option value="countries">Countries (197)</option>
                <option value="un-member">UN Members (193)</option>
                <option value="non-un-country">Non-UN Countries (4)</option>
                <option value="territory">Territories (50)</option>
              </select>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {filteredPlaces.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                No places match your filters.
              </div>
            ) : (
              filteredPlaces.map((place) => {
                const stage = masteryMap[place.id];
                const meta = MASTERY_STAGE_META[stage];
                const card = cards[place.id];
                return (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => handleInspect(place)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 ${
                      inspectedPlace?.id === place.id ? 'bg-sky-50/70' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {place.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {getCategoryLabel(place)} • Pop {formatPopulation(place.population)} •{' '}
                          {formatArea(place.areaKm2)}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[11px] font-semibold text-slate-700">
                        {meta.shortLabel}
                      </div>
                      {card && card.totalReviews > 0 && (
                        <div className="text-[10px] text-slate-400">
                          {card.correctReviews}/{card.totalReviews} correct
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
