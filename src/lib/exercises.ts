import type { ExerciseTrackingType, MuscleGroup } from "../types";
export type { ExerciseTrackingType, MuscleGroup };

export interface MuscleGroupMeta {
  id: MuscleGroup;
  label: string;
  short: string;
}

export interface ExerciseLibraryItem {
  name: string;
  group: MuscleGroup;
  trackingType: ExerciseTrackingType;
  /** Enables a compact Reps | Time toggle on the exercise card (e.g. Kettlebells, interval moves). */
  supportsTimeToggle?: boolean;
}

export const MUSCLE_GROUPS: MuscleGroupMeta[] = [
  { id: "legs", label: "Legs", short: "Legs" },
  { id: "glutes", label: "Glutes", short: "Glutes" },
  { id: "chest", label: "Chest", short: "Chest" },
  { id: "back", label: "Back", short: "Back" },
  { id: "shoulders", label: "Shoulders", short: "Shoulders" },
  { id: "biceps", label: "Biceps", short: "Biceps" },
  { id: "triceps", label: "Triceps", short: "Triceps" },
  { id: "abs", label: "Abs / Core", short: "Abs" },
  { id: "fight", label: "Fight / Power", short: "Fight" },
  { id: "cardio", label: "Cardio", short: "Cardio" },
];

export const TRACKING_TYPE_OPTIONS: Array<{
  id: ExerciseTrackingType;
  label: string;
  short: string;
}> = [
  { id: "weighted", label: "Weighted (kg)", short: "Weighted" },
  { id: "bodyweight", label: "Own weight", short: "Own wt" },
  { id: "timed", label: "Time / Interval", short: "Time" },
  { id: "cardio", label: "Cardio", short: "Cardio" },
];

export const EXERCISE_LIBRARY: ExerciseLibraryItem[] = [
  // Legs (27)
  { name: "Back Squat", group: "legs", trackingType: "weighted" },
  { name: "Front Squat", group: "legs", trackingType: "weighted" },
  { name: "Goblet Squat", group: "legs", trackingType: "weighted" },
  { name: "Sumo Squat", group: "legs", trackingType: "weighted" },
  { name: "Smith Machine Squat", group: "legs", trackingType: "weighted" },
  { name: "Hack Squat", group: "legs", trackingType: "weighted" },
  { name: "Sissy Squat", group: "legs", trackingType: "bodyweight" },
  { name: "Leg Press", group: "legs", trackingType: "weighted" },
  { name: "Romanian Deadlift", group: "legs", trackingType: "weighted" },
  { name: "Conventional Deadlift", group: "legs", trackingType: "weighted" },
  { name: "Good Mornings", group: "legs", trackingType: "weighted" },
  { name: "Bulgarian Split Squat", group: "legs", trackingType: "weighted" },
  { name: "Walking Lunges", group: "legs", trackingType: "weighted" },
  { name: "Reverse Lunges", group: "legs", trackingType: "weighted" },
  { name: "Curtsy Lunges", group: "legs", trackingType: "weighted" },
  { name: "Leg Extension", group: "legs", trackingType: "weighted" },
  { name: "Seated Leg Curl", group: "legs", trackingType: "weighted" },
  { name: "Lying Leg Curl", group: "legs", trackingType: "weighted" },
  { name: "Nordic Hamstring Curl", group: "legs", trackingType: "bodyweight" },
  { name: "Glute Ham Raise", group: "legs", trackingType: "bodyweight" },
  { name: "Step-Downs", group: "legs", trackingType: "bodyweight" },
  { name: "Standing Calf Raise", group: "legs", trackingType: "weighted" },
  { name: "Seated Calf Raise", group: "legs", trackingType: "weighted" },
  { name: "Calf Press on Leg Press", group: "legs", trackingType: "weighted" },
  { name: "Tibialis Raises", group: "legs", trackingType: "bodyweight" },
  { name: "Adductor Machine", group: "legs", trackingType: "weighted" },
  { name: "Abductor Machine", group: "legs", trackingType: "weighted" },

  // Glutes (11)
  { name: "Barbell Hip Thrust", group: "glutes", trackingType: "weighted" },
  { name: "Single-Leg Hip Thrust", group: "glutes", trackingType: "bodyweight" },
  { name: "Glute Bridge", group: "glutes", trackingType: "bodyweight" },
  { name: "Frog Pumps", group: "glutes", trackingType: "bodyweight" },
  { name: "Cable Pull-Through", group: "glutes", trackingType: "weighted" },
  { name: "Cable Kickback", group: "glutes", trackingType: "weighted" },
  { name: "Dumbbell Step-Ups", group: "glutes", trackingType: "weighted" },
  { name: "Deficit Reverse Lunge", group: "glutes", trackingType: "weighted" },
  { name: "Sumo Deadlift", group: "glutes", trackingType: "weighted" },
  { name: "Back Extension", group: "glutes", trackingType: "bodyweight" },
  { name: "Clamshells", group: "glutes", trackingType: "bodyweight" },

  // Chest (14)
  { name: "Bench Press", group: "chest", trackingType: "weighted" },
  { name: "Incline Bench Press", group: "chest", trackingType: "weighted" },
  { name: "Decline Bench Press", group: "chest", trackingType: "weighted" },
  { name: "Incline DB Press", group: "chest", trackingType: "weighted" },
  { name: "Flat DB Press", group: "chest", trackingType: "weighted" },
  { name: "Machine Chest Press", group: "chest", trackingType: "weighted" },
  { name: "Pec Deck / Chest Fly", group: "chest", trackingType: "weighted" },
  { name: "Cable Fly", group: "chest", trackingType: "weighted" },
  { name: "Cable Crossover", group: "chest", trackingType: "weighted" },
  { name: "Dumbbell Pullover", group: "chest", trackingType: "weighted" },
  { name: "Svend Press", group: "chest", trackingType: "weighted" },
  { name: "Chest Dips", group: "chest", trackingType: "bodyweight" },
  { name: "Push-Ups", group: "chest", trackingType: "bodyweight" },
  { name: "Diamond Push-Ups", group: "chest", trackingType: "bodyweight" },

  // Back (17)
  { name: "Pull-Ups", group: "back", trackingType: "bodyweight" },
  { name: "Chin-Ups", group: "back", trackingType: "bodyweight" },
  { name: "Inverted Row", group: "back", trackingType: "bodyweight" },
  { name: "Lat Pulldown", group: "back", trackingType: "weighted" },
  { name: "Barbell Row", group: "back", trackingType: "weighted" },
  { name: "Pendlay Row", group: "back", trackingType: "weighted" },
  { name: "Chest-Supported Row", group: "back", trackingType: "weighted" },
  { name: "Meadows Row", group: "back", trackingType: "weighted" },
  { name: "Seated Cable Row", group: "back", trackingType: "weighted" },
  { name: "Single-Arm DB Row", group: "back", trackingType: "weighted" },
  { name: "T-Bar Row", group: "back", trackingType: "weighted" },
  { name: "Rack Pull", group: "back", trackingType: "weighted" },
  { name: "Face Pulls", group: "back", trackingType: "weighted" },
  { name: "Rear Delt Machine", group: "back", trackingType: "weighted" },
  { name: "Straight-Arm Pulldown", group: "back", trackingType: "weighted" },
  { name: "Hyperextension", group: "back", trackingType: "bodyweight" },
  { name: "Dead Hang", group: "back", trackingType: "timed" },

  // Shoulders (13)
  { name: "Overhead Press", group: "shoulders", trackingType: "weighted" },
  { name: "DB Shoulder Press", group: "shoulders", trackingType: "weighted" },
  { name: "Machine Shoulder Press", group: "shoulders", trackingType: "weighted" },
  { name: "Arnold Press", group: "shoulders", trackingType: "weighted" },
  { name: "Lateral Raises", group: "shoulders", trackingType: "weighted" },
  { name: "Cable Lateral Raises", group: "shoulders", trackingType: "weighted" },
  { name: "Front Raises", group: "shoulders", trackingType: "weighted" },
  { name: "Lu Raises", group: "shoulders", trackingType: "weighted" },
  { name: "Y-Raises", group: "shoulders", trackingType: "weighted" },
  { name: "Rear Delt Fly", group: "shoulders", trackingType: "weighted" },
  { name: "Upright Row", group: "shoulders", trackingType: "weighted" },
  { name: "Dumbbell Shrugs", group: "shoulders", trackingType: "weighted" },
  { name: "Band Pull-Aparts", group: "shoulders", trackingType: "bodyweight" },

  // Biceps (13)
  { name: "Barbell Curl", group: "biceps", trackingType: "weighted" },
  { name: "Dumbbell Curl", group: "biceps", trackingType: "weighted" },
  { name: "Hammer Curl", group: "biceps", trackingType: "weighted" },
  { name: "Preacher Curl", group: "biceps", trackingType: "weighted" },
  { name: "Incline DB Curl", group: "biceps", trackingType: "weighted" },
  { name: "Cable Curl", group: "biceps", trackingType: "weighted" },
  { name: "Bayesian Cable Curl", group: "biceps", trackingType: "weighted" },
  { name: "EZ-Bar Curl", group: "biceps", trackingType: "weighted" },
  { name: "Zottman Curl", group: "biceps", trackingType: "weighted" },
  { name: "Concentration Curl", group: "biceps", trackingType: "weighted" },
  { name: "Spider Curl", group: "biceps", trackingType: "weighted" },
  { name: "Reverse Curl", group: "biceps", trackingType: "weighted" },
  { name: "Wrist Curl", group: "biceps", trackingType: "weighted" },

  // Triceps (10)
  { name: "Tricep Rope Pushdown", group: "triceps", trackingType: "weighted" },
  { name: "Single-Arm Cable Pushdown", group: "triceps", trackingType: "weighted" },
  { name: "Overhead Tricep Extension", group: "triceps", trackingType: "weighted" },
  { name: "Overhead Cable Extension", group: "triceps", trackingType: "weighted" },
  { name: "Skull Crushers", group: "triceps", trackingType: "weighted" },
  { name: "JM Press", group: "triceps", trackingType: "weighted" },
  { name: "Close-Grip Bench Press", group: "triceps", trackingType: "weighted" },
  { name: "Dumbbell Kickbacks", group: "triceps", trackingType: "weighted" },
  { name: "Tricep Dips", group: "triceps", trackingType: "bodyweight" },
  { name: "Bench Dips", group: "triceps", trackingType: "bodyweight" },

  // Abs / Core (17)
  { name: "Hanging Leg Raises", group: "abs", trackingType: "bodyweight" },
  { name: "Lying Leg Raises", group: "abs", trackingType: "bodyweight" },
  { name: "Toe-to-Bar", group: "abs", trackingType: "bodyweight" },
  { name: "Cable Crunch", group: "abs", trackingType: "weighted" },
  { name: "Bicycle Crunch", group: "abs", trackingType: "bodyweight" },
  { name: "Sit-Ups", group: "abs", trackingType: "bodyweight" },
  { name: "V-Ups", group: "abs", trackingType: "bodyweight" },
  { name: "Ab Wheel Rollout", group: "abs", trackingType: "bodyweight" },
  { name: "Plank", group: "abs", trackingType: "timed" },
  { name: "Side Plank", group: "abs", trackingType: "timed" },
  { name: "Hollow Body Hold", group: "abs", trackingType: "timed" },
  { name: "Mountain Climbers", group: "abs", trackingType: "bodyweight", supportsTimeToggle: true },
  { name: "Flutter Kicks", group: "abs", trackingType: "bodyweight", supportsTimeToggle: true },
  { name: "Russian Twists", group: "abs", trackingType: "bodyweight" },
  { name: "Cable Woodchopper", group: "abs", trackingType: "weighted" },
  { name: "Pallof Press", group: "abs", trackingType: "weighted" },
  { name: "Dead Bug", group: "abs", trackingType: "bodyweight" },

  // Fight / Power & Kettlebell (20)
  { name: "Trap Bar Deadlift", group: "fight", trackingType: "weighted" },
  { name: "Kettlebell Swings", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Kettlebell Goblet Squat", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Kettlebell Clean & Press", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Kettlebell Snatch", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Kettlebell Thrusters", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Turkish Get-Up", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Farmer's Walk", group: "fight", trackingType: "timed", supportsTimeToggle: true },
  { name: "Med Ball Slams", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Wall Balls", group: "fight", trackingType: "weighted", supportsTimeToggle: true },
  { name: "Sled Push", group: "fight", trackingType: "timed", supportsTimeToggle: true },
  { name: "Battle Ropes", group: "fight", trackingType: "timed", supportsTimeToggle: true },
  { name: "Shadowboxing", group: "fight", trackingType: "timed", supportsTimeToggle: true },
  { name: "Bear Crawl", group: "fight", trackingType: "timed", supportsTimeToggle: true },
  { name: "Box Jumps", group: "fight", trackingType: "bodyweight" },
  { name: "Broad Jumps", group: "fight", trackingType: "bodyweight" },
  { name: "Ramp / Hill Jumps", group: "fight", trackingType: "bodyweight" },
  { name: "Burpees", group: "fight", trackingType: "bodyweight", supportsTimeToggle: true },
  { name: "Landmine Press", group: "fight", trackingType: "weighted" },
  { name: "Neck Harness / Bridges", group: "fight", trackingType: "bodyweight" },

  // Cardio (10)
  { name: "Treadmill Run", group: "cardio", trackingType: "cardio" },
  { name: "Incline Treadmill Walk", group: "cardio", trackingType: "cardio" },
  { name: "StairMaster", group: "cardio", trackingType: "cardio" },
  { name: "Rowing Machine", group: "cardio", trackingType: "cardio" },
  { name: "Air / Assault Bike", group: "cardio", trackingType: "cardio" },
  { name: "Stationary Bike", group: "cardio", trackingType: "cardio" },
  { name: "Jump Rope", group: "cardio", trackingType: "cardio" },
  { name: "Elliptical", group: "cardio", trackingType: "cardio" },
  { name: "Hill / Treadmill Sprints", group: "cardio", trackingType: "cardio" },
  { name: "Swimming", group: "cardio", trackingType: "cardio" },
];

const EXACT_ITEM_MAP = new Map<string, ExerciseLibraryItem>(
  EXERCISE_LIBRARY.map((item) => [item.name.toLowerCase(), item])
);

function normKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function getMuscleGroupForExercise(name: string): MuscleGroup {
  const n = normKey(name);
  const exact = EXACT_ITEM_MAP.get(n);
  if (exact) return exact.group;

  if (
    /treadmill|stair|stepmill|rowing machine|rower|erg\b|ski ?erg|bike|cycling|spinning|assault|jump rope|skipping|elliptical|sprint|swim|\brun\b|running|jog|cardio|incline walk/.test(n) ||
    (/\bwalk\b|walking/.test(n) && !/lunge|carry|farmer/.test(n))
  ) {
    return "cardio";
  }

  if (/glute|hip thrust|kickback|step-up|sumo|frog pump|clamshell|pull-through/.test(n)) return "glutes";
  if (/squat|leg |lunge|calf|adductor|abductor|rdl|romanian|deadlift|good morning|nordic|tibialis|step-down/.test(n)) return "legs";
  if (/bench|chest|pec|push-up|pushup|fly|svend|pullover/.test(n)) return "chest";
  if (/row|pulldown|pull-up|pullup|chin-up|lat |face pull|rack pull|hyperextension|dead hang/.test(n)) return "back";
  if (/shoulder|overhead|lateral|delt|arnold|shrug|ohp|upright|lu raise|y-raise|front raise|band pull/.test(n)) return "shoulders";
  if (/bicep|curl/.test(n)) return "biceps";
  if (/tricep|pushdown|skull|dip|jm press/.test(n)) return "triceps";
  if (/ab |abs\b|crunch|plank|core|twist|pallof|dead bug|leg raise|v-up|sit-up|situp|toe-to-bar|hollow|flutter|mountain climber|woodchop/.test(n)) return "abs";
  if (/kettlebell|kb |turkish|sled|jump|slam|rope|landmine|trap bar|bag|spar|burpee|shadowbox|bear crawl|wall ball|farmer|neck/.test(n)) return "fight";
  return "legs";
}

export function getMuscleGroupLabel(group: MuscleGroup): string {
  return MUSCLE_GROUPS.find((g) => g.id === group)?.short ?? group;
}

export function inferTrackingType(
  name: string,
  category?: MuscleGroup,
  customTypes?: Record<string, ExerciseTrackingType>
): ExerciseTrackingType {
  const n = normKey(name);
  if (customTypes && n && customTypes[n]) {
    return customTypes[n];
  }
  const exact = EXACT_ITEM_MAP.get(n);
  if (exact) return exact.trackingType;

  if (category === "cardio") return "cardio";

  // Cardio keywords
  if (
    /treadmill|stair|stepmill|rowing machine|rower|erg\b|ski ?erg|bike|cycling|spinning|assault|jump rope|skipping|elliptical|sprint|swim|\brun\b|running|jog|cardio|incline walk/.test(n) ||
    (/\bwalk\b|walking/.test(n) && !/lunge|carry|farmer/.test(n))
  ) {
    return "cardio";
  }

  // Timed / Interval keywords (includes custom kettlebell exercises)
  if (
    /plank|\bhold\b|\bhang\b|shadowbox|battle rope|farmer'?s? walk|bear crawl|sled|wall sit|isometric|interval|kettlebell|\bkb\b/.test(n)
  ) {
    return "timed";
  }

  // Bodyweight ("Own weight") keywords
  if (
    /jump|push-?up|pull-?up|chin-?up|\bdips?\b|crunch|sit-?up|v-?up|leg raise|toe-?to-?bar|burpee|mountain climber|flutter|dead bug|ab wheel|\babs\b|bicycle|glute bridge|frog pump|clamshell|nordic|sissy|inverted row|hyperextension|back extension|step-?down|tibialis|band pull|neck bridge|bodyweight|own weight|calisthenics/.test(n)
  ) {
    return "bodyweight";
  }

  return "weighted";
}

export function resolveExerciseTrackingType(
  ex: { name: string; category?: MuscleGroup; trackingType?: ExerciseTrackingType },
  customTypes?: Record<string, ExerciseTrackingType>
): ExerciseTrackingType {
  if (ex.trackingType) return ex.trackingType;
  return inferTrackingType(ex.name, ex.category, customTypes);
}

export function supportsRepsTimeToggle(
  name: string,
  trackingType?: ExerciseTrackingType
): boolean {
  if (trackingType === "cardio") return false;
  const n = normKey(name);
  const exact = EXACT_ITEM_MAP.get(n);
  if (exact?.supportsTimeToggle) return true;
  if (/kettlebell|\bkb\b|turkish|battle rope|shadowbox|sled|farmer|bear crawl|burpee|wall ball|slam|mountain climber|flutter/.test(n)) {
    return true;
  }
  return trackingType === "timed";
}

export function getDefaultRepsModeForExercise(name: string): "weighted" | "bodyweight" {
  const n = normKey(name);
  const exact = EXACT_ITEM_MAP.get(n);
  if (exact && exact.trackingType === "bodyweight") return "bodyweight";
  if (/burpee|mountain climber|flutter|jump|push-?up|pull-?up|shadowbox|bear crawl|plank|hold|hang/.test(n)) {
    return "bodyweight";
  }
  return "weighted";
}

export function getTrackingTypeShortLabel(t: ExerciseTrackingType): string {
  return TRACKING_TYPE_OPTIONS.find((o) => o.id === t)?.short ?? t;
}

export function isCardioExercise(
  name: string,
  category?: MuscleGroup,
  trackingType?: ExerciseTrackingType
): boolean {
  if (trackingType) return trackingType === "cardio";
  if (category) return category === "cardio";
  return getMuscleGroupForExercise(name) === "cardio";
}

export interface CardioInclineMeta {
  short: string;
  label: string;
  unit: string;
  placeholder: string;
}

export function getCardioInclineMeta(name: string): CardioInclineMeta {
  const n = name.trim().toLowerCase();
  if (/treadmill|walk|run|jog|sprint|hill|incline/.test(n)) {
    return { short: "Incl %", label: "Incline (%)", unit: "%", placeholder: "12" };
  }
  if (/stair|step|bike|cycling|spinning|elliptical|row|erg|ski|assault/.test(n)) {
    return { short: "Level", label: "Level", unit: "lvl", placeholder: "8" };
  }
  return { short: "Incl/Lvl", label: "Incline / Level", unit: "", placeholder: "—" };
}
