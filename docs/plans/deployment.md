# Bakaraoke deployment

The launch target is 50 songs, not 50 existing arrangements. Each song has
Literal Disaster, Corporate Keigo and Phonetic Chaos in three voices. Base
lyrics and the other styles stay in the private studio. The first four
songs have separate listening, publication and generation approvals.

```text
Mac → approved static files → Cloudflare Pages → anyone can listen
Listener → anonymous browser + Turnstile → Convex Cloud → drafts, queue and 50 extra MP3s
                                  ↑
                 Convex scheduled actions → Daytona Qwen and VOICEVOX
```

The 36 pilot mixes total 18,025,713 bytes. At this average size, 450 static
mixes need about 225 MB and the 50 additional mixes need about 25 MB.
Previews, lyrics, source packs and transfer costs are separate. These are
estimates for choruses, not full songs or a hosting quote.

## Cloud cutover

The owner chose on-demand cloud jobs instead of keeping the Mac running.
Keep Pages playback, browser isolation, Turnstile and the two-stage UI.
Both stages use private Daytona snapshots: Qwen3-4B-Instruct-2507 (Q4_K_M)
for writing and VOICEVOX s0 for singing. No paid Convex AI Gateway plan is
required. The Mac remains an offline pack publisher.
Keep approved backing and score data out of Pages and out of the reusable
singer image. Bind each pack to the reviewed revision. Unknown titles stay
untimed. Never use client paths, commands or model-supplied note times.

Schedule work from committed mutations and recover interrupted attempts
using the existing lease. Limit concurrent work, keep the one-retry rule
and do not charge for cache hits. Verify the full path with the Mac pollers
stopped: generated timed lyrics, singing, decoded MP3, repeat play and sandbox
cleanup. Leave rehearsal polling on loopback. Roll back to playback only
if generation is unavailable; never publish private packs as a fallback.

## Private rehearsal

Use Node 24, `pnpm install --frozen-lockfile`, singer setup, local Qwen on
9123 and the permitted arrangements in `DEVELOPMENT.md`. Run
`pnpm songs:profiles` and review the three chosen styles. No song packs are
in Git. The existing 9120 studio and 9125 private review player stay separate.

1. Run `pnpm queue:local` from the root. This starts a **different** anonymous
   Convex instance. Only the loopback queue skips Turnstile. Each browser has its own library. The Convex CLI can bind ports 9131 and 9132 on
   all interfaces. Use an isolated development machine or block incoming
   connections to those ports. Never tunnel them or use personal data.
2. In another terminal, set up the local environment once. Keep the worker
   secret out of Git, browser output and command arguments. Use a separate
   secret for production. The following commands create a new file and will
   not overwrite an existing worker secret.

```sh
export CONVEX_AGENT_MODE=anonymous
mkdir -p tmp/check
node --input-type=module -e 'import {writeFileSync} from "node:fs"; import {randomBytes} from "node:crypto"; writeFileSync("tmp/check/queue-worker.env", "WORKER_SECRET=" + randomBytes(32).toString("hex") + "\n", {mode:0o600, flag:"wx"})'
pnpm --dir apps/queue exec convex env set --from-file ../../tmp/check/queue-worker.env
```

3. Start each worker in a separate terminal. The demo accepts only the
   Twinkle pack from `pnpm demo:setup`. Add `--once` for a single poll.

```sh
QUEUE_SITE=http://127.0.0.1:9132 node --env-file=tmp/check/queue-worker.env scripts/queue-worker.mjs lyrics --demo
QUEUE_SITE=http://127.0.0.1:9132 node --env-file=tmp/check/queue-worker.env scripts/queue-worker.mjs audio --demo
```

4. Run `pnpm release:local`. Run the printed Vite preview command. Open
   http://127.0.0.1:9130 and run `bash scripts/check-release.sh` for the
   current private pilots. Never upload `tmp/rehearsal-*`, `tmp/listening-*`,
   `apps/web/build` or the repository root.
5. Request `Twinkle, Twinkle, Little Star` by `Traditional · Starlight mix`.
   Choose a style and write lyrics. Read them, optionally save an edited
   revision, then select a singer and press **Sing karaoke**. Reload while
   queued. Play the finished mix. An unknown title gets untimed lyrics only.
   **Check for an arrangement** lets the worker fit a new version later
   without destroying the original. Stop the workers and local backend when
   finished. Static playback does not require either worker or Convex.

## Player routes

The release builder writes an HTML file per catalogue, song, style and mix.
Serve the directory at the origin root, with extensionless HTML URLs. For
example, `/songs/umbrella/keigo/zundamon` resolves to
`songs/umbrella/keigo/zundamon.html`. Vite preview and Pages support this.
Keep the index fallback for unknown paths and `/library/:id`. A missing
combination shows an unavailable page, never a different recording.

When the queue is enabled, `/request` accepts catalogue selections and
`/library` shows recent requests. A draft page looks up its ID only in
the caller's recent results. The static export contains no private drafts.

## Queue contract

`apps/queue/convex` is a standalone project. Do not deploy `apps/backend`
for requests. No studio tables, operator credentials or browser UUIDs migrate.

- A 256-bit browser secret identifies the library; only its hash is stored in drafts. Clearing site data loses access. No migration from sign-in or the shared demo. Matching requests reuse that owner's draft.
  The UI shows the most recent 20. Lyrics and edits survive audio eviction.
  New work and saves share a limit of ten operations per owner per minute. Production writes require a fresh Turnstile token for bakaraoke.app. Limit outstanding jobs across sessions; do not trust client-supplied IP addresses.
- A scheduled Convex mutation claims one job per kind. It records a five-minute
  lease and schedules both the Node action and a recovery check in one transaction.
  If the action never starts or stops before completion, the check recovers
  the job. Each job gets one automatic retry. Late attempts cannot read the
  work or publish a result. A failed job can be retried manually.
- Only a singing request creates an audio job. The key includes title, artist,
  score and backing revision, sung readings, voice and renderer version.
  Changes to the model or rendering pipeline require a version bump in
  `queue.ts`. Equivalent requests share one job. Each render uses a fresh
  network-isolated sandbox, deleted in a finally block with an idle expiry
  as backup. Only the MP3 comes back from the singer.
- Saving a mix and deleting the least recently played unprotected file are
  one Convex mutation. Playback reserves a file for 90 seconds and renews
  every 30 seconds. If all 50 are protected, the queue waits until the first
  reservation expires and checks again before starting a singer. If the last
  slot becomes protected during a render, the queue defers that mix and retries.
  Mixer output is limited to 8 MiB. Playback URLs are bearer links: anyone
  who receives a URL can access the file until it is deleted.

## Release gates

1. **Rights and listening.** Check the composition, arrangement, translation,
   recording, distribution, voice licences and attribution. A `verified` review
   is necessary but not permission. Review the exact nine mixes, captions and
   three VOICEVOX previews for each song. `pnpm release:local` writes
   `tmp/rehearsal-*.review.json` outside the site. Copy only permitted entries
   into a JSON array in `songs/release.json`. Keep their `folder`, `revision`
   and `digest`; set `cleared` to true only after approval. The digest covers
   the score and backing revision, captions, audio hashes and voice samples.
   Changing the previews requires a fresh review. Empty, missing, duplicate,
   changed, incomplete and unverified releases fail closed.
2. **Queue.** Use the separate production project bakaraoke-queue. Deploy only
   apps/queue. Configure TURNSTILE_SECRET_KEY and a Managed widget for
   bakaraoke.app. Preview hosts cannot request work. Set DAYTONA_API_KEY in
   the queue deployment only after images and packs are ready. This key
   enables cloud dispatch and disables the legacy HTTP worker endpoints.
   Never send the key to Pages or to a sandbox. Remove WORKER_SECRET from
   production; it is needed only for private rehearsal.
3. **Cloud processing.** Build the two private runtime snapshots once with
   `node scripts/cloud-images.mjs lyrics` and `node scripts/cloud-images.mjs audio`.
   Use a new snapshot version for a runtime change. Keep image names in
   sync with `apps/queue/convex/cloud.ts`. No songs are baked into either
   image. For on-demand singing, put only approved folder, revision and
   cleared: true entries in songs/worker.json. With QUEUE_URL and a matching
   queue-only production CONVEX_DEPLOY_KEY supplied via secure environment,
   run `node scripts/cloud-packs.mjs` to replace the private pack list.
   It checks each review and hash before upload and removes superseded
   backing files. Use [] to withdraw all packs. No local process runs in
   production. After enabling the key or recovering an outage, invoke
   internal cloud:run once for each kind (lyrics and audio) to resume any
   queued work. Subsequent requests schedule themselves.
4. **Pages build.** Supply `QUEUE_URL` (HTTPS `*.convex.cloud`),
   `TURNSTILE_SITE_KEY` for requests.
   These default to the root .env. Set both to empty strings for playback only. Run `pnpm test`, `pnpm lint`, `pnpm build`
   and `pnpm release:build`. Inspect the fresh `dist/pages-*` directory. Only
   approved titles, captions, credits, player assets and MP3s belong there.
   Check mobile playback, seeking, an unavailable API, browser isolation and
   the request workflow before publishing. The tests do not verify live Turnstile.
5. **Publish with approval.** For the existing production queue and Pages
   project, run these commands from the repository root after the checks above:

   ```sh
   pnpm deploy:production --check
   pnpm deploy:production
   ```

   Set `PAGES_PROJECT`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`
   in the environment or ignored root `.env`. Use the Convex CLI login or a
   matching queue-only `CONVEX_DEPLOY_KEY` in the process environment, never
   the root `.env`. `--check` builds the approved player and verifies the
   queue, `bakaraoke.app` domain and `master` production branch without
   publishing. The second command repeats those checks, deploys `apps/queue`,
   verifies the dispatcher and uploads that run's build to Pages. It does not
   deploy the studio, sync packs, change secrets or change DNS.

   If Pages fails after Convex succeeds, the new queue stays live. For Pages
   only, export `PAGES_PROJECT`, authenticate Wrangler and run `pnpm run deploy`.
   Treat preview URLs as public too. Verify HTTPS, MP3 range responses and
   playback on a phone after deployment.

**Rollback:** select the previous retained Pages deployment. Remove DAYTONA_API_KEY
to suspend new cloud jobs. In-flight sandboxes may still finish. Keep the queue
and drafts. For a rights issue, remove the affected files
from the cache, allowlists and all accessible deployments, including previews.
Rolling back the production URL alone does not remove old URLs.

- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/get-started/direct-upload/
- https://developers.cloudflare.com/pages/configuration/custom-domains/
- https://developers.cloudflare.com/pages/configuration/rollbacks/
- https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- https://www.daytona.io/docs/en/
