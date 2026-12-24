/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { DaySeries } from "../../api/types";

const DAY = 86_400_000;

/** The last `days` calendar days (UTC, "YYYY-MM-DD"), oldest first, ending at `now`. */
export function lastDays(days: number, now: number = Date.now()): string[] {
  return Array.from({ length: days }, (_, i) =>
    new Date(now - (days - 1 - i) * DAY).toISOString().slice(0, 10),
  );
}

/** Align sparse API series (only days with data) to a dense day list. Missing days become `fill`. */
export function densify<F extends number | null>(
  days: readonly string[],
  series: readonly DaySeries[],
  fill: F,
): Array<number | F> {
  const byDay = new Map(series.map((s) => [s.day, s.value]));
  return days.map((d) => byDay.get(d) ?? fill);
}

/** "2026-03-04" -> "Mar 4". */
export function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}
