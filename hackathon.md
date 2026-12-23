# Hackathon log

- **Project:** Bakaraoke
- **Event:** Build Break
- **What it does:** Pick a song, comedy profile and singer, follow timed Japanese lyrics and request another song.
- **Live app:** https://bakaraoke.app
- **Repo:** https://github.com/keongalvin/bakaraoke
- **Frontend:** Other
- **Convex deployment:** unknown
- **Components:** @convex-dev/static-hosting
- **Partner stack:** convex, daytona
- **Convex features:** schema, indexes, realtime queries, mutations, actions, HTTP actions, scheduled functions, file storage, static hosting, optional AI Gateway
- **Auth:** Other (anonymous browser sessions for requests; no sign-in for playback)
- **AI models:** mlx-community/Qwen3-14B-4bit (local lyrics), Qwen3-4B-Instruct-2507 (cloud lyrics), VOICEVOX s0 (eight studio voices, three in the static player)
- **Started:** 2026-12-19T10:53:12Z
- **Last updated:** 2026-12-20T15:59:25Z

## Partner evidence

- **Convex:** The [request queue][queue] isolates browser libraries, schedules jobs and stores up to 50 extra MP3s without deleting lyrics. The [local studio][studio] also uses Convex static hosting (`apps/queue/convex/queue.ts`, `apps/backend/convex/convex.config.ts`).
- **Daytona:** The [cloud action][cloud] creates a private sandbox for each writing or singing job, transfers the inputs and result, then deletes the sandbox. The [audio adapter][adapter] also supports a separate worker (`apps/queue/convex/cloud.ts`, `scripts/daytona.mjs`).

[queue]: apps/queue/convex/queue.ts
[studio]: apps/backend/convex/convex.config.ts
[cloud]: apps/queue/convex/cloud.ts
[adapter]: scripts/daytona.mjs

## Log

### 2026-12-19 - 3e2fb4f

Moved the sample lyric page to SvelteKit and verified it on the local Convex
static host at desktop and mobile sizes. The separate Python worker fits a
Japanese reading to prepared notes (`workers/audio/main.py`, `workers/audio/fit.py`).

### 2026-12-19 - 4f4be27

Rendered a private 45.5-second chorus from a prepared score and hand-written
Japanese lyrics with VOICEVOX:波音リツ. Switched between the guide and vocal
without losing the beat, changed one punchline and downloaded the MP3.
Verified retry after a failed render and identical WAV samples outside the edit
(`apps/backend/convex/studio.ts`, `workers/audio/render.py`, `apps/web/src/routes/Studio.svelte`).

### 2026-12-20 - d6d71a2

Added a chorus jukebox with six translation profiles. Three Google ADK writers
pitch lines, Python checks the melody, and a comedy editor selects a take.
Convex joins matching requests and stores playable revisions. Verified cache
replay and edits from older builds without changing surrounding WAV samples
(`apps/backend/convex/workshop.ts`, `workers/audio/catalog.py`,
`apps/web/src/routes/Workshop.svelte`).

Shortlisted 100 of 500 song ideas. Four have private arrangements awaiting listening review.
Each of the four has base lyrics and six hand-edited translations in three voices.
Restored the bilingual karaoke controls, singer previews and searchable shortlist.
Verified playback and timed captions for all 84 mixes (`apps/web/src/routes/Listening.svelte`, `scripts/check-listening.sh`).
Added a Convex request queue that keeps different profile requests separate.
Tested a local render and lyric edit with inputs and vocals in Convex File Storage
(`scripts/shortlist.mjs`, `apps/backend/convex/requests.ts`, `scripts/storage-poc.mjs`).

### 2026-12-20 - eedfc1a

Narrowed the shortlist to 50 songs. Each song, style and singer combination
has a shareable karaoke page. In a private preview, checked playback and timed
captions for 351 mixes: 39 songs, three styles and three singers. Eleven songs
still need music. The recordings are not in Git or published
(`apps/web/src/routes/SongPages.svelte`, `apps/web/src/songPaths.ts`, `workers/audio/render.py`).

Separated writing and singing jobs in Convex. The queue keeps lyrics when
it removes older recordings from the 50-file cache. Tested retries, browser
library isolation and request limits. Production writes use Turnstile
(`apps/queue/convex/queue.ts`, `apps/queue/convex/queue.test.ts`, `apps/web/src/turnstile.ts`).

Saved a Twinkle draft and MP3 in local Convex. Tested the reduced Daytona
render inputs locally. All 96 tests, lint and build passed. The live sandbox
and Turnstile widget remain untested. No production deployment
(`scripts/queue-worker.mjs`, `scripts/daytona.mjs`, `scripts/release.mjs`).

### 2026-12-20 - 9fb37d2

The live player has four songs and 36 pre-rendered mixes. Added a one-click
APT. demo locally and checked all 36 routes with timed captions. The
[walkthrough][example] shows how five Japanese sounds fit six notes.
Made a separate 15-second submission clip with original music. Catalogue
distribution rights remain unconfirmed (`apps/web/src/routes/SongPages.svelte`,
`docs/demo/stamp-the-form.mp3`).

On-demand requests now have separate [Qwen writing][writer] and [VOICEVOX
singing][singer] steps in the [Daytona action][cloud]. Catalogue playback
runs neither step. Tests covered the local code, not a live request.

### 2026-12-20 - 4e11315

Convex now retries a job if the worker never starts. When listeners have all
50 cached mixes in use, the queue waits before starting another singer.
Local tests covered a lost worker, a paused queue and renewed playback
reservations without calling Daytona (`apps/queue/convex/queue.ts`,
`apps/queue/convex/queue.test.ts`).

Added “How we made this mix” under the demo. It shows the lyric rewrite,
the vocal start time and what runs only on request. Checked the mobile
layout and all 36 mix pages in the local preview
(`apps/web/src/routes/SongPages.svelte`, `scripts/check-release.sh`).

### 2026-12-20 - 034831c

Deployed the queue to Convex and the one-click demo to Cloudflare Pages.
The [deployment script][deploy] checks both targets before publishing.
All 104 tests, lint and build passed. On [the live site][live], verified
mobile-width playback, seeking to “Out of ink.” and the Convex library
connection. The four songs and 36 mixes are unchanged. No live generation
request was submitted.

[deploy]: scripts/deploy.mjs
[live]: https://bakaraoke.app
[example]: README.md#from-a-rent-reminder-to-a-singing-stamp
[writer]: workers/audio/cloud_lyrics.py
[singer]: workers/audio/render.py
