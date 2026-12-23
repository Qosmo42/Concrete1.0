import { describe, expect, it } from "vitest";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";

describe("v3 WorkoutSet.completed persistence", () => {
  it("preserves completed=true on sets and stays backward-compatible when omitted", () => {
    const data = createEmptyAppData();
    data.workouts = [
      {
        id: "wk-1",
        date: "2026-12-20",
        updatedAt: "2026-12-20T10:00:00.000Z",
        exercises: [
          {
            id: "ex-1",
            name: "Barbell Bench Press",
            sets: [
              { id: "s1", weightKg: 80, reps: 8, completed: true },
              { id: "s2", weightKg: 82.5, reps: 8 },
            ],
          },
        ],
      },
    ];
    const json = exportBackupJson(data);
    const parsed = parseBackupJson(json);
    const sets = parsed.workouts[0].exercises[0].sets;
    expect(sets[0].completed).toBe(true);
    expect(sets[1].completed).toBeUndefined();
  });
});
