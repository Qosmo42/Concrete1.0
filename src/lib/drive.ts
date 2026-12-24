import { z } from "zod";
import { buildDrive, type Episode } from "./radio";

export const driveInput = z.object({
  minutes: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(45), z.literal(60), z.literal(90)]),
  mode: z.enum(["Daily Mix", "Learning Drive", "Morning Drive", "Deep Dive"]),
}).strict();
export type DriveInput = z.infer<typeof driveInput>;

export function selectOwnerDrive(episodes: Episode[], input: DriveInput, speed: number, preparedIds: string[]) {
  const prepared = input.minutes === 20 && input.mode === "Daily Mix" ? [...new Set(preparedIds)].flatMap(id => {
    const episode = episodes.find(e => e.id === id && !e.sample && !!e.audio);
    return episode ? [episode] : [];
  }) : [];
  const selected = (prepared.length ? prepared : buildDrive(episodes, input.minutes, speed, false, input.mode)).slice(0, 500);
  return { selected, prepared: prepared.length > 0, drive_seconds: Math.ceil(selected.reduce((n, e) => n + e.duration / speed, 0)) };
}