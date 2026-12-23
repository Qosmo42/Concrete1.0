# Bakaraoke development

## Play the local jukebox

Use Node.js 24, pnpm 10, uv, FFmpeg, curl, tar and sha256sum on Apple Silicon
or Linux x86-64 (glibc 2.34+). Run from the repository root. The singer uses
the CPU. Allow about 3 GB of RAM for a 45-second chorus.

```sh
pnpm install --frozen-lockfile
CONVEX_AGENT_MODE=anonymous pnpm dev
```

The app runs at http://localhost:9120. Convex uses 9121 for the API and
9122 for the HTTP site. The optional local model uses 9123 and `pnpm preview`
uses 9124. The Convex CLI assigns its own anonymous dashboard port.

The local Convex backend starts first. It writes the development URL to
`.env.local` and starts SvelteKit. Keep both servers on loopback. This is one
shared local studio with no user accounts. Anyone with access to the local
backend can play its files or start a render.

Setup generates short arrangements of **Jingle Bells**, **Ode to Joy**,
**Frère Jacques** and **Twinkle, Twinkle, Little Star** from public-domain melodies. It uses a synthesised backing and guide, not
samples from a recording. No private files are required. The optional private
pack adds a MIDI-derived chorus with hand-written Japanese lines.

If you have the private archive, put it in `tmp/`. On a fresh checkout, unpack
it from the project root:

```sh
mkdir -p tmp/studio
tar -xzf tmp/umbrella-demo-pack.tar.gz -C tmp/studio
```

In a second terminal, with local Convex running:

```sh
CONVEX_AGENT_MODE=anonymous pnpm demo:setup
```

This installs the pinned CPU runtime and voice under `tmp/voicevox/`.
`workers/audio/catalog.py` generates the four sample packs. The installer also
reads `tmp/studio/` if it has a score, and `tmp/catalog/<slug>/` for other packs
you supply. Use lowercase letters, digits and hyphens. Reserve `bells`, `joy`,
`jacques` and `twinkle` for the sample generator. See **Worker inputs** for the format.

The installer takes a content snapshot under `tmp/editions/`. Registering
identical content again keeps builds, prepared audio and locks. Changing the
score, guide or backing creates another edition. The local selector loads editions in pages of 100. To add songs without reinstalling the voice, run
`CONVEX_AGENT_MODE=anonymous pnpm exec node scripts/install-demo.mjs`.

### Build and play a song

**Preview chorus** plays 12 seconds of the instrumental. **Hear** plays
the same original five-second jingle in each VOICEVOX voice. Neither
changes the active cover or starts a build. Samples are stored only in
local Convex storage. For an existing installation, run
`pnpm exec node scripts/install-demo.mjs` and, if you have a batch library,
`pnpm songs:import` to add previews to those editions.
Use `bash scripts/check-machine.sh` to check the controls and previews.

1. Select a song under **Playable**, then **Choose style**. **Prepare lyrics** runs the
   writing team or reuses fitted words. It does not sing. **Edit by hand**
   starts from the prepared Japanese words and notes without any model.
2. Review the lyrics. Expand a phrase to edit its Japanese caption, kana
   reading and English gloss. The singer follows the reading, not kanji.
   Kana-only captions also fill in the reading. Edits apply to all listed
   repeats. The director checks each occurrence and reports the line
   number if it does not fit. No writer replaces a rejected manual edit.
3. Continue to the singer step. Accepted changes are stored as a new draft.
   **My covers → Review** reopens a draft. **Hear** plays a voice sample.
4. **Sing with…** starts synthesis or opens a matching mix. The player
   opens on success. Use **Play** if the browser blocks autoplay. Choose
   **Full screen**, select a line to seek, or download with **MP3**.
5. **Change singer** reuses the words and backing without a model call.
   **Edit lyrics** returns to the review step. **New cover** starts over.
   Keep private arrangements and their renders local.

VOICEVOX predicts the singing frames with style 6000. The selected voice
decodes the frames: **VOICEVOX:波音リツ** (6000), **VOICEVOX:ずんだもん** (3003),
**VOICEVOX:四国めたん** (3002), **VOICEVOX:青山龍星** (3013),
**VOICEVOX:春日部つむぎ** (3008), **VOICEVOX:雨晴はう** (3010),
**VOICEVOX:玄野武宏** (3011) or **VOICEVOX:白上虎太郎** (3012).
Samples and new mixes share the tone and note dynamics in `workers/audio/delivery.py`.
The renderer matches vocal levels on sustained sounds before it applies the
note accents. It filters only the vocal, without shifting the lyrics or backing.
Ryusei and Takehiro sing an octave lower. Metan and Ryusei add vibrato.
Zundamon and Tsumugi bend the attack in opposite directions. Hau trails
off; Kotaro locks to the note. Ritsu keeps the baseline pitch curve.
**Hear singers → Voice studio** and the singer step use the same settings.
The six presets pair a base voice with six integer values (0–100).
Expression shapes note accents and bends, vibrato adds pitch movement on
sustained notes, and tuning pulls notes toward the MIDI pitch. These three
require a new VOICEVOX performance. The audition action returns the dry
jingle, not a saved run. Web Audio adjusts brightness, body and reverb live.
The Python worker applies the same EQ and room controls to the dry vocal
after line edits, before mixing it with the backing.

**Save singer** stores a named preset in the local workspace, not a trained
model. Each cover stores its own settings. Changing a setting makes a new
mix without rewriting lyrics. The batch queue still uses the base voices.

Rerun the demo installer to refresh saved previews. Bump `mixVersion` in
`workshop.ts` when the vocal sound changes. Saved MP3s stay playable.
Use **Change singer** and sing again to update an old take, even with the
same voice. The first render after a version change rebuilds the full vocal
so a line edit cannot mix old and new voices.
Check the voice, composition and arrangement rights before any public use.
VOICEVOX terms — https://voicevox.hiroshiba.jp/term/
Voice model terms — https://github.com/VOICEVOX/voicevox_vvm/tree/0.17.1

## Settings and editing

Open the gear icon (**Advanced settings**) to pick
the model and edit the English source. When no source is provided, the demo
uses back-translations. Paste one English line per phrase (up to 240 characters
each). Use only text you have permission to process. The score, accompaniment and voice stay local.

- **Offline fixture** is always available. It uses scripted jokes and real
  fitting and synthesis, not a model or a translation.
- **Local** needs a loopback OpenAI-compatible chat completions server with
  JSON output. Start the server before writing. We tested
  `mlx-community/Qwen3-14B-4bit` on Apple Silicon with the model already cached.
  Example, with `mlx-lm` installed in a separate environment:

```sh
HF_HUB_OFFLINE=1 mlx_lm.server --model mlx-community/Qwen3-14B-4bit \
  --host 127.0.0.1 --port 9123 --chat-template-args '{"enable_thinking":false}'
```

In a second terminal, with the anonymous local backend running:

```sh
CONVEX_AGENT_MODE=anonymous pnpm exec convex env set LYRIC_BASE_URL http://127.0.0.1:9123/v1
CONVEX_AGENT_MODE=anonymous pnpm exec convex env set LYRIC_MODEL mlx-community/Qwen3-14B-4bit
```

Restart local development after changing model settings so Node actions and
queries see the same configuration. Refresh the browser. Remove both settings
with `convex env remove` to hide this option. The server must listen on loopback
and must not redirect. Check its own privacy settings before using private text.

- **Gateway** is off by default and cannot run on anonymous Convex. It needs
  a linked local backend with Convex AI Gateway access and an operator-set
  `LYRIC_GATEWAY_MODEL` (provider/model). Do not enable it for the private demo.
  It sends English lines, direction and candidate text to a paid service, not
  audio or MIDI. The UI asks for confirmation. This is not access control:
  anyone who can reach the backend could start a paid session. Never expose
  this single-user studio to a network. We did not test a paid call.

### How a take works

1. Convex saves each step and schedules one Node action at a time. Each
   creative step runs one Google ADK agent turn. The Producer sets a brief.
   Literal Disaster, Corporate Keigo and Phonetic Chaos each pitch a line
   per distinct English phrase and note count. Matching repeats share a pick.
2. The Vocal Director runs `workers/audio/director.py`. It checks the kana
   and fits all occurrences with `fit.py`. A long note can split, or a vowel
   can continue into an adjacent note. No model supplies note timings.
   Only phrases without a valid choice return to the writers, at most twice.
3. The Comedy Editor chooses from fitted lines. Interactive writing stops
   with a draft. The singer is a separate job that runs only on request.
   Batch jobs still continue automatically. A step times out
   after 150 seconds. Local failures get at most one retry per step. Gateway
   failures stop the run; a full successful run uses five model calls plus
   up to two fit repairs. A failed run leaves the preceding mix available.
4. Open **Remix** and choose a phrase to see its reading and English gloss.
   **Use this line** prepares the choice for singing without model calls. **Rewrite** runs the team on that phrase. **Lock** protects the
   phrase and its repeats. Only changed windows are sung again. Keep the
   accepted vocal cache. If it goes missing, restore it or unlock the lines
   and regenerate the full chorus.

### Build history and cache

**My covers** shows the song’s attempts, their parents, timing, usage,
selected lyrics and highest fit penalty. Lower means easier to sing, not
necessarily funnier. Local costs exclude hardware and electricity. An older
entry marked **Audio expired** predates persistent storage and cannot be replayed.

**My covers** reopens saved takes. The cache matches the song
edition, trimmed source lines, profile, singer, Japanese language, model route, locked
lyrics and versioned prompt, fit, voice and mix settings. Update the pipeline
version in `workshop.ts` when those settings change. Concurrent identical
requests share a job. Failed attempts do not replace a successful result.
**Write another version** bypasses the completed cache. Choosing another line or rewriting
a phrase creates a child revision of the open build, not a new default.

Builds no longer expire. The local Convex database and storage hold the
history and MP3s. Back up both plus `tmp/editions/` and `tmp/studio/renders/`
to keep the inputs and vocal caches needed for edits. Disk usage grows with
each render. Do not expose this private, single-user library to the internet.

## Convex storage proof

With the anonymous local backend running and the demo installed, run:

```sh
pnpm storage:poc
```

This opts the installed Twinkle edition into Convex File Storage. It adds
two drafts and two covers to its history and selects the edited cover.
Open Twinkle → **My covers** to compare. Repeating the proof keeps the
same edition and input files but creates new takes. No model API is needed.

The import reads `tmp/catalog/twinkle/`. After import, the workshop fetches
the score and backing by file ID. New takes store a dry vocal for future
edits as well as the finished MP3. Each edit gets the source vocal and its
original readings. The action removes its temporary files after each job.
The proof checks both MP3s with FFmpeg and reports stored file sizes.
Missing stored inputs fail the job; reimport the identical pack to repair
the inputs. Reimport cannot recover deleted performances.

This is a local storage proof, not a remote worker. The worker still needs
the code and VOICEVOX runtime at the configured root. Other editions, edits
of takes made before opt-in, and the legacy two-version player can still
need the original disk files. Keep the backups above. Protect the local
deployment: file URLs grant access to anyone who receives them.

## Private listening site

After singer setup, run `pnpm songs:listen`. It reuses local Qwen drafts,
and calls the local model for missing drafts. It reads `songs/index.json`
if present. To add music, prepare permitted inputs and run `pnpm songs:render`
as described below. A missing or held arrangement stays text only.

To add the six studio translation profiles, run `pnpm songs:profiles` after
`pnpm songs:render` and before `pnpm songs:listen`. Local Qwen drafts the
missing styles. Review the files under `songs/profiles/<song>/<revision>/`.
Each JSON array contains a Japanese reading (`ja`, full-width katakana only)
and a literal English meaning (`en`) for each distinct phrase in score order.
Repeated phrases with the same note count share a line. Fix rejected lines
by hand, then rerun the command. It checks every occurrence against the
notes and preserves existing files. Fit does not guarantee a good joke or
an accurate gloss. Back up these private files with the arrangements.

The private site bundles the studio karaoke player without the studio's
Convex connection. Select a line to jump to it, or use **Full screen** and
**MP3 ↓**. The progress highlight uses the first and last notes of each line.

The player keeps the prepared version and adds each available profile in
three voices. Missing files do not create placeholder versions. An invalid
or duplicate translation stops the build. Rendered MP3s are cached in
`tmp/listening-cache/` by arrangement revision, singer and readings.
After building and starting the complete six-profile site, run
`bash scripts/check-listening.sh` to check playback and captions.

The build writes a fresh `tmp/listening-*` directory and prints the Vite
preview command. Use that command from the repository root, then visit
http://127.0.0.1:9125. Vite serves MP3 byte ranges for seeking. Keep this
directory private. It contains the pilot mixes, not the original recordings.
The lyric drafts are separate from the captions fitted to the notes.

**Request a song** needs the local Convex API at 127.0.0.1:9121. The same
browser on the same origin can see its last 20 requests with **Refresh status**.
Clearing browser storage loses the lookup key. This is local testing, not
public authentication. A matching open title, artist, translation profile,
singer and idea from that browser reuses the existing request. Requests do not launch jobs.

Review up to 50 requests per phase, oldest first. Only the operator can move
them. Replace ID with the request ID returned by the queue:

```sh
export CONVEX_AGENT_MODE=anonymous
pnpm exec convex run requests:queue '{"phase":"requested"}'
pnpm exec convex run requests:move '{"id":"ID","phase":"approved"}'
```

Use `requested` → `approved` → `generating` → `ready`, or `declined` from
any open phase. These are manual updates. Verify rights, prepare and review
the arrangement, include the song in the catalogue and shortlist if needed,
then rebuild and check playback before setting `ready`. No upload or public
release is part of this workflow.

## Local batch library

**Choose a song → Catalogue** searches all 500 entries by title, artist, hook, premise,
year or rank (for example, `#15`). Search ignores case and accents. Select
**Available** to show installed arrangements. Use **Select** to return to **Playable** with that song selected.
The chart links in `bakaraoke-500.json` are references, not music files.

### Lyrics first, then music

Run `pnpm songs:pipeline` from the project root with the local Convex backend
and the Qwen3-14B server above running. It calls `pnpm songs:lyrics`, then
the render, import and build steps below. The last step queues asynchronous
jobs. Keep both services running. `pnpm songs:status` counts saved drafts,
imported drafts and the current batch separately.

The first pass uses the local MLX endpoint on port 9123. It writes one
untimed, four-line Japanese parody chorus and English glosses per eligible
premise to `songs/lyrics/NNN.json`. It does not need a MIDI file. Bad Romance
is excluded. It checks the format and supplied hook, not artistic quality.
If a draft fails validation after three attempts or the model goes offline,
music does not start. Run the same command again to reuse valid drafts with
matching inputs. Stop the foreground drafting process with Ctrl-C; the
Convex pause command only affects the music queue.

After import, open **Catalogue → Chorus draft** to see the untimed lines.
For arranged songs, the local producer adapts this draft to each requested
profile and the existing score. The final lyrics can differ from the draft.
Changing the draft invalidates the corresponding default local mixes, not
the saved history. Custom English lines, fixture and gateway runs do not
use the draft. No draft unlocks a missing or unapproved arrangement.

### Import and prebuild

1. Run `pnpm songs:render` to prepare the permitted local inputs. This step
   runs without Convex. It writes `songs/index.json` and the private mixes.
2. With local Convex running, run `pnpm songs:import`. It indexes all 500
   ranks, including blocked entries. It installs eligible snapshots, not
   placeholder tracks. A matching Call Me Maybe pack keeps its existing builds.
3. Start the local writing model (see Settings), then run `pnpm songs:build`.
   Convex processes one mix at a time. Keep the backend and model running.
   The queue cannot use a paid model or the scripted rehearsal route.
4. Run `pnpm songs:status` for counts. `pnpm songs:pause` stops scheduling
   after the current mix. Run `pnpm songs:build` to resume. A second pass
   retries incomplete songs and reuses successful mixes. Pause before
   importing a different arrangement for a queued song.

Each eligible song has six profiles and eight singers (48 mixes). Each
profile's first singer establishes the fitted lyrics for the other seven.
A failed first take skips those voices for this pass. The index counts
finished mixes separately from failures and skips. Batch mixes appear in
**My covers** without replacing the open take. Convex stores the MP3s;
local files are in `tmp/studio/renders/<studio>/<run>-<step>/`.
The 500 ranks give 24,000 possible mixes, but the reservation excludes 48.
Missing music cannot be replaced with a different track.

### Arrangement review

After singer setup, the first pass processes only the existing Umbrella
fixture and four pilot ranks: 003 Call Me Maybe,
005 Work, 015 Sorry and 004 APT. Rank 002 (Bad Romance / Bad Ramen) is
**reserved**. The batch skips it before reading inputs. All other ranks are
**held** until two different pilot songs pass listening review. Umbrella
does not count. The pilots are available for private testing before approval.
Later arrangements need their own `verified` review before import.

- `songs/index.json` records status and relative paths. **Unavailable** means
  no permitted local MIDI. **Needs review** means no arrangement plan.
  **Unsuitable** means the input failed arrangement checks. **Missing** means
  an incomplete prepared pack. **Failed** means a build or file error.
  **Ready** means a rendered version exists, not that it has listening approval.
- `songs/<rank>-<title>/<version>/` contains `japanese.mp3`, `japanese.wav`,
  synced `japanese.lrc`, `vocal.npy`, isolated `vocal.wav`, `backing.wav`,
  `score.json`, `review.json` and the MIDI manifest when present.
  The batch checks the stem lengths, vocal signal and decoded MP3 before
  saving a version. It reuses unchanged renders and keeps older versions.
  Check the chorus, pickups, pronunciation, vocal bleed and key before
  changing the version's review status from `needs_listen` to `verified`.
  Run `pnpm songs:render` again to check the current revisions and refresh the index.
- A prepared `songs/inputs/<rank>/` takes precedence. It must contain
  `score.json` and `backing.wav`. Use the exact title and artist from the
  catalogue. Titles alone are ambiguous.
- Back up `songs/` separately. Git ignores it. Batch outputs do not replace
  the browser mixes in `tmp/studio/renders/<studio>/<run>-<step>/`.

### MIDI pilot inputs

Use only permitted MIDI files for private local testing. The batch never
downloads a file. Keep the MIDI, arrangement plan, soundfont and outputs out
of version control. Check rights separately before any public use.

1. Use the singer environment from `workers/audio/setup-voice.sh` (includes
   Mido 1.3.3). Provide FluidSynth on PATH or at `tmp/voicevox/fluidsynth`.
   Set `BAKARAOKE_SF2` to the absolute path of a permitted General MIDI
   soundfont, or link it to `tmp/voicevox/general.sf2`. The local pilot used
   FluidSynth 2.6.4 and TimGM6mb. FluidSynth must support stereo raw S16 output.
2. Pair `songs/midi/003.mid` with `songs/midi/003.json`, for example.
   Record the rank, title, artist, version, source URL, retrieval date,
   permission basis and MIDI SHA-256. Set `midi` to the adjacent filename.
3. For a reference manifest, use zero-based `lead: [track, channel]` and
   `mute` (additional pairs to silence). Set `window` (clip) and `sing`
   (lead attacks) to half-open ranges in absolute quarter-note beats.
   Allow rests before and after the lead. Batch clips must be 15–45 seconds.
   The worker integrates tempo changes and renders the backing from the
   start before trimming. The exported score's window is in seconds.
4. In `phrases`, set `notes` (number of source attacks), `reading` (kana),
   optional `ja` (caption, defaults to reading) and optional `en` (gloss).
   Counts must cover the melody exactly. Gaps up to five frames close
   automatically. `join_after` extends selected notes to the next attack.
   Its indices start at one in each phrase. Do not bridge breaths.
5. Older plans use `lines` with `count`, `ja` and `reading`, absolute seconds
   for `window` and optional `onsets`, global zero-based `holds` and a
   `join_frames` threshold. Only this format can omit the window for a
   bounded Chorus or Refrain marker. Without an explicit lead the worker
   requires an unambiguous channel or a unique match to lyric attacks.
   Review the melody and chorus by ear. Repetition alone is not approval.

## How the private chorus was made

1. **Prepare the score offline.** We selected the lead from a MIDI transcription
   at 87 BPM. We rounded absolute note boundaries to the VOICEVOX clock before
   calculating durations. The 125 notes include extended vowels in the four
   hook repetitions. We wrote the Japanese readings, English back-translations
   and one alternative for line 3 by hand.
2. **Make two tracks on the same clock.** We synthesised the accompaniment
   and added a pitched guide to a copy. The guide is not the studio recording.
   These tracks and the score are the three private inputs listed below.
   The song-specific exporter is not part of the app.
3. **Render on request.** `scripts/install-demo.mjs` registers the guide and
   captions. `apps/backend/convex/studio.ts` schedules a job and rejects stale
   results. `apps/backend/convex/singer.ts` launches the local Python worker in
   a separate process. Each attempt writes to its own output directory.
4. **Sing and mix.** `workers/audio/chorus.py` inserts rests between notes.
   `workers/audio/render.py` synthesises the vocal, nudges voiced frames toward
   the melody, saves the vocal and mixes it with the backing at fixed gain.
   FFmpeg encodes the result. Convex stores the MP3 for the player.
5. **Replace one line.** The worker sings the new reading with silence on
   both sides. It trims that padding and crossfades inside the original note
   boundaries. The rest of the accepted vocal stays unchanged.

### What we verified

The private reference and the app score matched on all 125 note timings and
readings. The first hook starts at 22.07 seconds. We decoded both 45.515-second
MP3s and checked duration, levels and silence. For line 3, we compared the
stereo WAV samples before frame 711 and from frame 931 onward. They matched
exactly; the samples inside the edit differed. Compare WAVs, not MP3 bytes,
because lossy encoding can affect adjacent audio.

Earlier checks of the prepared demo player covered synthesis, switching tracks, timed seeking,
editing and restoring the line, MP3 download, and retry after a missing backing
file. These were local checks, not part of `pnpm test`. Japanese pronunciation
and comic timing still need a listening review.

## Worker inputs

- `guide.mp3`: melody preview on the same clock as the backing.
- `backing.wav`: 24 kHz stereo floating-point samples, a multiple of 256 frames.
- `score.json`: title, artist, bpm, lines, zero-based edit index, and an
  alternative with ja, en and a kana reading. Each line has ja, en, notes and
  an optional English source field named `source`.
  Each note has kana, MIDI key, start_frame and exclusive end_frame at
  93.75 Hz. Include a rest before and after the song. Give the alternative
  one mora per note. The renderer never stretches the backing to fit.

To render the optional private pack without the browser after setup:

```sh
tmp/voicevox/.venv/bin/python workers/audio/render.py tmp/studio
tmp/voicevox/.venv/bin/python workers/audio/render.py tmp/studio --alternate
```

Run the full render first. It saves a vocal cache for the edited version.
Standalone output goes directly to `tmp/studio/`, separate from browser jobs.
For a failed render, check the Convex terminal, correct the input and press retry.

## Checks and hosting

`pnpm test` runs the Python tests and Convex workflow tests. `pnpm lint` checks
TypeScript, Svelte and ESLint. `pnpm build` produces `apps/web/build/`.
After confirming that Convex is local, test that build on the local HTTP server:

```sh
pnpm exec static-hosting upload --dist apps/web/build
```

This upload checks the **local studio only**. The local Node action uses the
installed Python executable. It never accepts a path from the browser.
The singer does not run in Convex Cloud.

For the separate Pages build, request backend, workers and release gates,
see `docs/plans/deployment.md`. Run `pnpm release:local` for a rehearsal.
The release queue in `apps/queue` is independent of the manual review queue
in `apps/backend`. Never use the studio deployment key for the release queue.

## Standalone alignment experiment

The original alignment CLI still reads one request from standard input. It is
not the singer. The small Docker image packages only this CLI.

```sh
uv run --directory workers/audio python main.py < packages/contracts/align.example.json
docker build -t bakaraoke-audio workers/audio
docker run --rm -i bakaraoke-audio < packages/contracts/align.example.json
```
