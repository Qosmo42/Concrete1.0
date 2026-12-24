import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { morningWindow } from "./morning-programming";
import { prepareDailyMix } from "./daily-mix.server";
export async function prepareScheduledMorning(db: SupabaseClient<Database>, now = new Date()) {
  const window = morningWindow(now);
  if (!window.due) return { ok: true, skipped: true };
  // Cron identifies its service caller, not an app user. Resolve only the already-pinned owner.
  const owner = await db.from("user_roles").select("user_id").eq("role", "source_owner").single();
  if (owner.error || !owner.data) throw new Error("The morning preparation owner is unavailable.");
  const userId = owner.data.user_id;
  // The Cloud job table tracks three source slots; one combined episode fills every claimed slot.
  const claimed: { source: string; lease: string }[] = [];
  for (const source of ["calendar", "weather", "technology"] as const) {
    const lease = crypto.randomUUID();
    const claim = await db.rpc("morning_claim", {
      p_owner: userId,
      p_day: window.day,
      p_source: source,
      p_lease: lease,
    });
    if (claim.error) throw new Error("Morning preparation could not be claimed.");
    if (claim.data) claimed.push({ source, lease });
  }
  if (!claimed.length) {
    await (await import("./station-programs.server")).ensureStationsReady(db, userId, true);
    await (await import("./radio-preparation.server")).preparePreferredDrives(db, userId);
    return { ok: true, skipped: false };
  }
  // Brain Gym and Curiosity Radio are best-effort, owner/day-stable editions.
  const { prepareStationProgram } = await import("./station-programs.server");
  const editions: (string | null)[] = [];
  // Sequential bounded editions: every next provider call observes any persisted pause.
  for (const station of ["brain", "curiosity", "spanish", "people", "technology"] as const) {
    editions.push(
      await prepareStationProgram(db, userId, station, true)
        .then((r) => r.episodeId)
        .catch(() => {
          console.error("Scheduled station unavailable", { station });
          return null;
        }),
    );
  }
  const { prepareChapterWalkLineup } = await import("./chapter-walk.server");
  const lineup = await prepareChapterWalkLineup(db, userId).catch(() => {
    console.error("Scheduled Chapter Walk lineup unavailable");
    return [] as string[];
  });
  let episode: string | null = null;
  try {
    episode = (await prepareDailyMix(db, userId, { day: window.day })).episodeIds[0] ?? null;
  } catch {
    // Source bodies, guest names and database details are never written to callback logs.
    console.error("Scheduled daily mix unavailable");
  }
  for (const { source, lease } of claimed) {
    const finished = await db.rpc("morning_finish", {
      p_owner: userId,
      p_day: window.day,
      p_source: source,
      p_lease: lease,
      ...(episode ? { p_episode: episode } : {}),
    });
    if (finished.error) throw new Error("Morning preparation could not be saved.");
  }
  // Drive order after the Daily Mix: Brain Gym, Curiosity Radio, Spanish Radio, then today's Chapter Walk lineup.
  const stations = [...editions.filter((id): id is string => !!id), ...lineup];
  const set = await db.rpc("morning_set_stations", {
    p_owner: userId,
    p_day: window.day,
    p_ids: stations,
  });
  if (set.error) console.error("Morning station lineup could not be saved");
  await (
    await import("./station-programs.server")
  )
    .ensureStationsReady(db, userId, true)
    .catch(() => console.error("Station preload failed"));
  await (
    await import("./radio-preparation.server")
  )
    .preparePreferredDrives(db, userId)
    .catch(() => console.error("Morning drive preparation unavailable"));
  return { ok: !!episode, skipped: false };
}
