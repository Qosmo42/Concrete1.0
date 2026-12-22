"use client";

import { useCallback, useEffect, useState } from "react";

export type ReplaySpeed = 1 | 4;

export interface UseReplayOptions {
  /** Number of ticks in the current scenario (>= 1). */
  count: number;
  /** Changes whenever a different trip/scenario is opened; resets playback. */
  resetKey: string;
  /** Start playing on reset (mock / REPLAY mode). */
  autoPlay?: boolean;
  /** Live trips show the newest tick instead of the first. */
  startAtEnd?: boolean;
  /** Milliseconds per tick at 1x; 4x divides this by four. */
  baseMs?: number;
}

export interface ReplayControls {
  index: number;
  playing: boolean;
  speed: ReplaySpeed;
  atEnd: boolean;
  canPlay: boolean;
  setIndex: (index: number) => void;
  toggle: () => void;
  pause: () => void;
  setSpeed: (speed: ReplaySpeed) => void;
  toggleSpeed: () => void;
  restart: () => void;
}

export const REPLAY_BASE_MS = 1500;

/**
 * Tiny tick stepper for REPLAY / SIMULATED timelines. Steps one tick per
 * timeout at 1x or 4x; stops on the last tick; restarts from the top when
 * play is pressed at the end. Real LIVE trips never autoplay.
 */
export function useReplay({
  count,
  resetKey,
  autoPlay = false,
  startAtEnd = false,
  baseMs = REPLAY_BASE_MS,
}: UseReplayOptions): ReplayControls {
  const lastIndex = Math.max(0, count - 1);
  const [index, setIndexState] = useState(() => (startAtEnd ? lastIndex : 0));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);

  const clamp = useCallback((value: number) => Math.min(lastIndex, Math.max(0, value)), [lastIndex]);

  // Reset only when a different scenario is opened: live polling or unrelated
  // re-renders for the same scenario must not rewind the replay.
  useEffect(() => {
    setIndexState(startAtEnd ? Math.max(0, count - 1) : 0);
    setSpeed(1);
    setPlaying(Boolean(autoPlay && count > 1 && !startAtEnd));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // Timer: advance one tick per interval while playing, stop on the last tick.
  useEffect(() => {
    if (!playing) return;
    if (lastIndex <= 0 || index >= lastIndex) {
      setPlaying(false);
      return;
    }
    const wait = Math.max(120, baseMs / speed);
    const timer = window.setTimeout(() => {
      setIndexState((current) => Math.min(lastIndex, current + 1));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [playing, index, lastIndex, speed, baseMs]);

  const setIndex = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return;
      setIndexState(clamp(Math.round(value)));
    },
    [clamp]
  );

  const toggle = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (lastIndex <= 0) return;
    if (index >= lastIndex) setIndexState(0);
    setPlaying(true);
  }, [playing, index, lastIndex]);

  const pause = useCallback(() => setPlaying(false), []);

  const setSpeedSafe = useCallback((next: ReplaySpeed) => {
    setSpeed(next === 4 ? 4 : 1);
  }, []);

  const toggleSpeed = useCallback(() => {
    setSpeed((current) => (current === 1 ? 4 : 1));
  }, []);

  const restart = useCallback(() => {
    if (lastIndex <= 0) return;
    setIndexState(0);
    setPlaying(true);
  }, [lastIndex]);

  const safeIndex = clamp(index);

  return {
    index: safeIndex,
    playing: playing && count > 1 && safeIndex < lastIndex,
    speed,
    atEnd: safeIndex >= lastIndex,
    canPlay: count > 1,
    setIndex,
    toggle,
    pause,
    setSpeed: setSpeedSafe,
    toggleSpeed,
    restart,
  };
}
