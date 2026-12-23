import type { WeekdayKey, WeeklySchedule, WorkoutTemplate } from "../types";

/** Remove a saved workout and clear every weekday that pointed to it. */
export function removeTemplate(
  templates: WorkoutTemplate[],
  schedule: WeeklySchedule,
  templateId: string
): { templates: WorkoutTemplate[]; schedule: WeeklySchedule } {
  const next = { ...schedule };
  (Object.keys(next) as WeekdayKey[]).forEach((k) => {
    if (next[k] === templateId) next[k] = null;
  });
  return { templates: templates.filter((t) => t.id !== templateId), schedule: next };
}
