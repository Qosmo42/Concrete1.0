import { createHash } from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { internal } from "../apps/queue/convex/_generated/api.js";
import { approvedPacks } from "./queue-worker.mjs";
import { phrases } from "./profiles.mjs";

// Atomic allowlist replacement. Only note timing, pitch and repeated-line
// indices travel with the backing. No guide recordings or source lyrics.
export async function syncPacks(client) {
  const entries = [];
  for (const { score, backing, revision } of approvedPacks(true)) {
    const title = score.title.trim().toLowerCase(),
      artist = score.artist.trim().toLowerCase();
    const sha256 = createHash("sha256").update(backing).digest("base64");
    const upload = await client.mutation(internal.packs.upload, { sha256 });
    let file = upload.backing;
    if (!file) {
      const res = await fetch(upload.url, {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "audio/wav" },
        body: backing,
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw Error(`Upload failed (${res.status})`);
      file = (await res.json()).storageId;
    }
    entries.push({
      title,
      artist,
      revision,
      backing: file,
      sha256,
      notes: score.lines.map((l) =>
        l.notes.map(({ key, start_frame, end_frame }) => ({
          key,
          start_frame,
          end_frame,
        })),
      ),
      groups: phrases(score.lines).map((g) => g.indices),
    });
  }
  return client.mutation(internal.packs.replace, { entries });
}

if (import.meta.main) {
  const { QUEUE_URL, CONVEX_DEPLOY_KEY } = process.env;
  if (
    !CONVEX_DEPLOY_KEY?.startsWith("prod:") ||
    QUEUE_URL !==
      `https://${CONVEX_DEPLOY_KEY.split("|")[0].slice(5)}.convex.cloud`
  )
    throw Error("Supply matching production queue credentials");
  const client = new ConvexHttpClient(QUEUE_URL);
  client.setAdminAuth(CONVEX_DEPLOY_KEY);
  try {
    console.log("Approved cloud packs:", await syncPacks(client));
  } catch {
    console.error(
      "Cloud pack sync failed; check the target and approved revisions",
    );
    process.exitCode = 1;
  }
}
