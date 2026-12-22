"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { BackendKind, DemoPreset, DemoResponse, MetaResponse, OpenedTrip, ProvenanceLabel } from "@/lib/types";
import { bootstrap, cancelTrip, fetchLatestDecision, openPreset, requestReplay } from "@/lib/api/client";
import { useReplay } from "@/lib/useReplay";
import { SCENARIO_SUMMARIES } from "@/lib/scenarios";
import { HomeView } from "./HomeView";
import { TripView } from "./TripView";
import { HonestyModal } from "./HonestyModal";

type View = { kind: "home" } | { kind: "trip"; trip: OpenedTrip };

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Preset lookup: the API list first, then the embedded fixtures. */
function findPreset(presets: DemoPreset[], id: string): DemoPreset | undefined {
  return presets.find((preset) => preset.id === id) ?? SCENARIO_SUMMARIES.find((summary) => summary.id === id);
}

/**
 * Mirrors the selected preset into ?preset=<id> without a navigation, so the
 * deep link is shareable and reload-safe on a static host.
 */
function syncPresetParam(id: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("preset", id);
  else url.searchParams.delete("preset");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/**
 * The interactive Fog Mode demo (ported from the Vite app's App.tsx):
 * preset picker, tick replay with play/pause/speed, decision view, create-trip
 * form with 422 validation and the honesty modal. Public, no sign-in.
 */
export function DemoApp() {
  const searchParams = useSearchParams();
  const presetParam = searchParams.get("preset");

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [demo, setDemo] = useState<DemoResponse | null>(null);
  const [backend, setBackend] = useState<BackendKind>("mock");
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [view, setView] = useState<View>({ kind: "home" });
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const [honestyOpen, setHonestyOpen] = useState(false);

  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  /** Last ?preset= value that was already opened (or deliberately cleared). */
  const handledPresetRef = useRef<string | null>(null);

  /* ---------- bootstrap: /api/meta + /api/demo, falling back to mock ---------- */

  useEffect(() => {
    let alive = true;
    setBooting(true);
    setBootError(null);
    bootstrap()
      .then((result) => {
        if (!alive) return;
        setMeta(result.meta);
        setDemo(result.demo);
        setBackend(result.backend);
        setBooting(false);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setBootError(error instanceof Error ? error.message : "Couldn’t load the demo presets.");
        setBooting(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadToken]);

  /* ---------- replay / timeline state for the active trip ---------- */

  const activeTrip = view.kind === "trip" ? view.trip : null;
  const tickCount = activeTrip?.ticks.length ?? 0;
  const lastTick = activeTrip && tickCount > 0 ? activeTrip.ticks[tickCount - 1] : null;
  const tripLabel: ProvenanceLabel = lastTick?.provenance?.label ?? "SIMULATED";
  const isReplayMode = tripLabel === "REPLAY" || tripLabel === "SIMULATED";
  const reduceMotion = prefersReducedMotion();

  const replay = useReplay({
    count: tickCount,
    resetKey: activeTrip?.uid ?? "home",
    autoPlay: isReplayMode && tickCount > 1 && !reduceMotion,
    startAtEnd: tripLabel === "LIVE",
  });

  const safeIndex = tickCount > 0 ? Math.min(replay.index, tickCount - 1) : 0;
  const decision = activeTrip && tickCount > 0 ? activeTrip.ticks[safeIndex] : null;

  /* ---------- live polling: refresh the latest decision of LIVE API trips ---------- */

  const activeUid = activeTrip?.uid ?? null;
  const pollLive = Boolean(
    activeTrip && activeTrip.backend === "api" && activeTrip.token !== "" && decision?.provenance?.label === "LIVE"
  );

  useEffect(() => {
    if (!activeUid || !pollLive || !activeTrip) return;
    const { id, token } = activeTrip;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void fetchLatestDecision(id, token).then((fresh) => {
        if (!fresh || cancelled) return;
        setView((current) => {
          if (current.kind !== "trip" || current.trip.uid !== activeUid) return current;
          const ticks = current.trip.ticks.slice();
          if (ticks.length === 0) ticks.push(fresh);
          else ticks[ticks.length - 1] = fresh;
          return { ...current, trip: { ...current.trip, ticks } };
        });
      });
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // Only re-arm when the open trip or its liveness changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUid, pollLive]);

  /* ---------- navigation / actions ---------- */

  const openPresetById = useCallback(
    async (preset: DemoPreset) => {
      if (openingId) return;
      setOpenError(null);
      setOpeningId(preset.id);
      try {
        const opened = await openPreset(preset);
        setCancelError(null);
        setView({ kind: "trip", trip: opened });
        window.scrollTo(0, 0);
      } catch (error) {
        setOpenError(error instanceof Error ? error.message : "Couldn’t open that trip. Try another preset.");
      } finally {
        setOpeningId(null);
      }
    },
    [openingId]
  );

  const openPresetOnClick = (preset: DemoPreset) => {
    handledPresetRef.current = preset.id;
    syncPresetParam(preset.id);
    void openPresetById(preset);
  };

  /**
   * Deep link: /demo/?preset=<id> opens that preset once the presets are known.
   * The ref stops a second open after the user returns to the preset list.
   */
  useEffect(() => {
    if (!presetParam) {
      handledPresetRef.current = null;
      return;
    }
    if (booting || !demo || openingId) return;
    if (handledPresetRef.current === presetParam) return;
    handledPresetRef.current = presetParam;
    const preset = findPreset(demo.presets, presetParam);
    if (!preset) {
      setOpenError(`No preset named “${presetParam}”. Pick one of the trips below.`);
      return;
    }
    void openPresetById(preset);
  }, [presetParam, booting, demo, openingId, openPresetById]);

  const handleCreated = (trip: OpenedTrip) => {
    setCancelError(null);
    handledPresetRef.current = presetParam;
    syncPresetParam(null);
    setView({ kind: "trip", trip });
    window.scrollTo(0, 0);
  };

  const goHome = () => {
    handledPresetRef.current = presetParam ?? handledPresetRef.current;
    syncPresetParam(null);
    setView({ kind: "home" });
    setOpenError(null);
    setCancelError(null);
    setCancelling(false);
    window.scrollTo(0, 0);
  };

  const handlePlayToggle = () => {
    if (
      activeTrip &&
      activeTrip.backend === "api" &&
      activeTrip.token &&
      activeTrip.id &&
      isReplayMode &&
      !replay.playing &&
      (replay.index === 0 || replay.atEnd)
    ) {
      // Best-effort: tell the API a replay is starting; local playback continues either way.
      void requestReplay(activeTrip.id, activeTrip.token, {
        scenario: activeTrip.scenarioId,
        speed: replay.speed,
      });
    }
    replay.toggle();
  };

  const handleCancel = async () => {
    if (!activeTrip || activeTrip.backend !== "api" || !activeTrip.createdLive) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const confirmed = await cancelTrip(activeTrip.id, activeTrip.token);
      if (!confirmed) {
        setCancelError("The API didn’t confirm cancellation. Please try again.");
        return;
      }
      setView({ kind: "home" });
      window.scrollTo(0, 0);
    } finally {
      setCancelling(false);
    }
  };

  const openHonesty = useCallback(() => setHonestyOpen(true), []);
  const closeHonesty = useCallback(() => setHonestyOpen(false), []);

  /* ---------- render ---------- */

  const honestyRows = meta?.honesty?.length ? meta.honesty : (demo?.honesty ?? []);

  return (
    <>
      {view.kind === "trip" && activeTrip && decision ? (
        <TripView
          key={activeTrip.uid}
          opened={activeTrip}
          decision={decision}
          index={safeIndex}
          tickCount={tickCount}
          tickTimes={activeTrip.tickAt}
          replay={replay}
          canReplay={isReplayMode && tickCount > 1}
          onBack={goHome}
          onSelectTick={replay.setIndex}
          onPlayToggle={handlePlayToggle}
          onSpeedToggle={replay.toggleSpeed}
          onRestart={replay.restart}
          onHonesty={openHonesty}
          onCancel={activeTrip.createdLive && activeTrip.backend === "api" ? handleCancel : undefined}
          cancelling={cancelling}
          cancelError={cancelError}
        />
      ) : (
        <HomeView
          meta={meta}
          demo={demo}
          backend={backend}
          loading={booting}
          loadError={bootError}
          openingId={openingId}
          openError={openError}
          onOpenPreset={openPresetOnClick}
          onRetry={() => setReloadToken((token) => token + 1)}
          onCreated={handleCreated}
          onHonesty={openHonesty}
        />
      )}

      {honestyOpen && (
        <HonestyModal
          honesty={honestyRows}
          backend={backend}
          fogSeason={meta?.fogSeason}
          region={meta?.region}
          onClose={closeHonesty}
        />
      )}
    </>
  );
}
