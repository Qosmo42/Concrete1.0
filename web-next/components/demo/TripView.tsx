"use client";

import { useState } from "react";
import type { Decision, OpenedTrip, ProvenanceLabel, TripInfo } from "@/lib/types";
import type { ReplayControls } from "@/lib/useReplay";
import {
  LABEL_META,
  changeStationLabel,
  formatAge,
  isProvenanceLabel,
  isStaleDecision,
  latestUpdateAgeSec,
  routeSubtitle,
  routeTitle,
  tickLabel,
  tripDateLabel,
  tripPlatformChip,
} from "@/lib/format";
import { NextServicesCard } from "./NextServicesCard";
import { SourcesCard } from "./SourcesCard";
import { StatChips } from "./StatChips";
import { StateCard } from "./StateCard";
import { TimelineStrip } from "./TimelineStrip";
import { WhyCard } from "./WhyCard";

interface TripViewProps {
  opened: OpenedTrip;
  decision: Decision;
  index: number;
  tickCount: number;
  tickTimes: Array<number | null>;
  replay: ReplayControls;
  canReplay: boolean;
  onBack: () => void;
  onSelectTick: (index: number) => void;
  onPlayToggle: () => void;
  onSpeedToggle: () => void;
  onRestart: () => void;
  onHonesty?: () => void;
  onCancel?: () => void;
  cancelling?: boolean;
  cancelError?: string | null;
}

function freshnessClass(ageSec: number): "fresh" | "aging" | "old" {
  if (ageSec < 300) return "fresh";
  if (ageSec <= 900) return "aging";
  return "old";
}

/** The hero trip screen: state card, replay timeline, why-card, next services, sources. */
export function TripView({
  opened,
  decision,
  index,
  tickCount,
  tickTimes,
  replay,
  canReplay,
  onBack,
  onSelectTick,
  onPlayToggle,
  onSpeedToggle,
  onRestart,
  onHonesty,
  onCancel,
  cancelling = false,
  cancelError = null,
}: TripViewProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);

  const tripInfo: TripInfo | undefined = decision.trip ?? opened.trip ?? undefined;
  const rawLabel = decision.provenance?.label;
  const label: ProvenanceLabel = isProvenanceLabel(rawLabel) ? rawLabel : "SIMULATED";
  const labelMeta = LABEL_META[label];

  const stale = isStaleDecision(decision);
  const staleVariant: "capped" | "sticky" = decision.state === "AT_RISK" ? "sticky" : "capped";
  const staleAgeMin = Math.max(1, Math.round((decision.parts?.staleSec ?? 0) / 60));
  const ageSec = latestUpdateAgeSec(decision);

  const platform = tripPlatformChip(tripInfo);
  const changeLabel = changeStationLabel(tripInfo);
  const dateLabel = tripDateLabel(tripInfo);
  const subtitle = routeSubtitle(tripInfo);
  const title = routeTitle(tripInfo, opened.title);
  const tickLabels = tickTimes.map((at, tickIndex) => tickLabel(at, tickIndex));

  const staleText =
    staleVariant === "sticky"
      ? `Data is stale (${staleAgeMin} min old) — AT_RISK stays until fresh evidence arrives. Stale data cannot clear it.`
      : `Data is stale (${staleAgeMin} min old) — we will not raise AT_RISK until fresh evidence arrives.`;

  return (
    <div className="trip-view">
      <div className="trip-top">
        <button type="button" className="back-button" onClick={onBack}>
          <span aria-hidden="true">←</span> All trips
        </button>
        <div className="trip-top__actions">
          {onHonesty && (
            <button type="button" className="inline-link-button" onClick={onHonesty}>
              Honesty
            </button>
          )}
          {opened.createdLive && onCancel && (
            <button
              type="button"
              className="link-button link-button--danger"
              onClick={() => setConfirmCancel(true)}
              disabled={cancelling}
            >
              {cancelling ? "Cancelling…" : "Cancel trip"}
            </button>
          )}
        </div>
      </div>

      {opened.createdLive && confirmCancel && onCancel && (
        <div className="confirm" role="group" aria-label="Cancel trip confirmation">
          <p className="confirm__text">
            Cancel this trip? Fog Mode will stop watching it and this trip’s capability link will stop working.
          </p>
          <div className="confirm__actions">
            <button
              type="button"
              className="danger-button"
              onClick={() => {
                setConfirmCancel(false);
                onCancel();
              }}
              disabled={cancelling}
            >
              {cancelling ? "Cancelling…" : "Yes, cancel trip"}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setConfirmCancel(false)}
              disabled={cancelling}
            >
              Keep watching
            </button>
          </div>
          {cancelError && (
            <p className="field__error" role="alert">
              {cancelError}
            </p>
          )}
        </div>
      )}

      <header className="trip-head">
        <p className="eyebrow">{opened.title}</p>
        <h1 className="trip-title">{title}</h1>
        {subtitle && <p className="trip-sub">{subtitle}</p>}
        <div className="trip-tags">
          {changeLabel && <span className="chip chip--station">Change at {changeLabel}</span>}
          {platform && (
            <span
              className={`chip chip--platform${platform.tentative ? " chip--platform-tentative" : ""}`}
              title={
                platform.tentative
                  ? "Tentative platform from the feed — may change; check station displays"
                  : "Platform reported by the feed — never cached; check station displays"
              }
            >
              {platform.label}
              {platform.tentative && <span className="platform-chip__hint"> tentative</span>}
            </span>
          )}
          {dateLabel && <span className="chip chip--date">{dateLabel}</span>}
        </div>
      </header>

      <p className="meta-line">
        <span className={`fresh-dot fresh-dot--${freshnessClass(ageSec)}`} aria-hidden="true" />
        <span>Latest update {formatAge(ageSec)} · platforms may change</span>
      </p>

      {stale && (
        <div className={`banner banner--stale banner--stale-${staleVariant}`} role="status">
          <span className="banner__tag">
            <span aria-hidden="true">◷</span> Stale data
          </span>
          <p>{staleText}</p>
        </div>
      )}

      {label !== "LIVE" && (
        <div className={`banner banner--${label.toLowerCase()}`} role="note">
          <span className="banner__tag">
            <span aria-hidden="true">{labelMeta.icon}</span>{" "}
            {label === "SIMULATED" ? "Simulated replay" : "Replay"}
          </span>
          <p>
            {label === "SIMULATED"
              ? "Simulated replay — not live data. Same engine, synthetic fixtures."
              : "Replay of recorded data — not live."}
          </p>
        </div>
      )}

      {opened.note && (
        <p className="banner banner--note" role="status">
          {opened.note}
        </p>
      )}

      <StateCard decision={decision} trip={tripInfo} />

      {(tickCount > 1 || canReplay) && (
        <TimelineStrip
          ticks={opened.ticks}
          index={index}
          labels={tickLabels}
          canReplay={canReplay}
          replay={replay}
          onSelect={onSelectTick}
          onTogglePlay={onPlayToggle}
          onSpeedToggle={onSpeedToggle}
          onRestart={onRestart}
        />
      )}

      <StatChips decision={decision} trip={tripInfo} />
      <WhyCard decision={decision} />
      <NextServicesCard decision={decision} trip={tripInfo} />
      <SourcesCard decision={decision} />
    </div>
  );
}
