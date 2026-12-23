import { describe, expect, it } from "vitest";
import { removeTemplate } from "../templates";
import { EXERCISE_LIBRARY, getMuscleGroupForExercise, MUSCLE_GROUPS } from "../exercises";
import type { WeeklySchedule, WorkoutTemplate } from "../../types";

describe("v2.2", () => {
  it("deleting a saved workout clears every weekday that used it", () => {
    const tpls = [
      { id: "a", name: "Legs", exercises: [], updatedAt: "" },
      { id: "b", name: "Upper", exercises: [], updatedAt: "" },
    ] as unknown as WorkoutTemplate[];
    const sched: WeeklySchedule = { mon: "a", tue: "b", wed: null, thu: "a", fri: "b", sat: null, sun: "a" };
    const r = removeTemplate(tpls, sched, "a");
    expect(r.templates.map((t) => t.id)).toEqual(["b"]);
    expect(r.schedule).toEqual({ mon: null, tue: "b", wed: null, thu: null, fri: "b", sat: null, sun: null });
  });

  it("has a Cardio group with 10 exercises and infers cardio names", () => {
    expect(MUSCLE_GROUPS.some((g) => g.id === "cardio")).toBe(true);
    expect(EXERCISE_LIBRARY.filter((e) => e.group === "cardio")).toHaveLength(10);
    for (const n of ["Jump Rope", "Rowing Machine", "Swimming", "Evening run", "Spin bike 20 min", "Treadmill intervals"]) {
      expect(getMuscleGroupForExercise(n)).toBe("cardio");
    }
    expect(getMuscleGroupForExercise("Battle Ropes")).toBe("fight");
    expect(getMuscleGroupForExercise("Walking Lunges")).toBe("legs");
    expect(getMuscleGroupForExercise("Cable row")).toBe("back");
  });
});
