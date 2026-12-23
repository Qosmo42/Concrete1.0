# Bakaraoke

**Good music. Terrible translations.**

What if a pop chant turned into office paperwork?

**[Hear “Stamp the Form!”][clip]** · 15 seconds · original music · VOICEVOX:ずんだもん

## From a rent reminder to a singing stamp

Here’s how we made **[APT. → Corporate Keigo → Zundamon][player]**.
No sign-in is needed for playback.

1. **Input:** The arrangement starts with 家賃 家賃 (“Rent! Rent!”).
   The first phrase has six notes. Corporate Keigo turns a conversation
   into an office procedure.
2. **Rewrite:** ハンコオセ (“Stamp the form!”) has five sound units.
   The [lyric fitter][fit] holds the vowel across two notes:
   **ハ · ン · コ · オ · オ · セ**. It checks every repeat against the score.
3. **Vocal:** The [singer][sing] renders Zundamon on that clock.
   At **0:02.41**: “Stamp the form!” At **0:07.24**: “Your personal seal,
   please.” At **0:13.69**: インクナシ (“Out of ink.”).

**Pre-rendered:** The four launch songs have three styles and three singers
each. [The exporter][export] writes 36 MP3s, timed captions and a page for
each mix. Playing one does not run a model or send a request.

**Generated on request:** [Convex][queue] saves a draft in the browser’s
library and schedules work. [A Daytona sandbox][cloud] runs the
[Qwen lyric writer][writer]. Only **Sing karaoke** requests a vocal for a
fitted draft. A separate sandbox renders it on a cache miss. The queue keeps
up to 50 extra recordings without deleting the lyrics. Songs without a score
get text only.

The linked submission clip uses the office joke with a **new melody and
synth backing**, not the APT. arrangement or a commercial recording.
Voice: VOICEVOX:ずんだもん. Singing guide: VOICEVOX:波音リツ.
Keep these credits and follow the [VOICEVOX][vv], [Zundamon][zun] and
[Ritsu][ritsu] terms, including when passing the clip on. The code licence
does not grant rights to catalogue music.

[clip]: docs/demo/stamp-the-form.mp3
[player]: https://bakaraoke.app/songs/apt/keigo/zundamon
[fit]: workers/audio/director.py
[sing]: workers/audio/render.py
[export]: scripts/release.mjs
[queue]: apps/queue/convex/queue.ts
[cloud]: apps/queue/convex/cloud.ts
[writer]: workers/audio/cloud_lyrics.py
[vv]: https://voicevox.hiroshiba.jp/term/
[zun]: https://zunko.jp/con_ongen_kiyaku.html
[ritsu]: https://www.canon-voice.com/terms

## Karaoke walkthrough

Run `pnpm release:local` with the private arrangements installed. Use the
printed preview command, then open http://127.0.0.1:9130/songs.

1. **Song** — Search the catalogue or preview a chorus.
2. **Style** — Compare a real line from each translation.
3. **Singer** — Use **Hear** to compare voices, then select one.
4. **Sing** — Play the mix, jump to a lyric or use **Copy link**.

Each step has its own URL. For example, `/songs/umbrella/keigo/zundamon`
opens that mix directly. A local link works only on the machine running
the preview. No queue connection is needed for catalogue playback.

## Try the local studio

Follow `DEVELOPMENT.md` to run local Convex and `pnpm demo:setup`. Setup creates
four playable arrangements: **Jingle Bells**, **Ode to Joy**, **Frère Jacques**
and **Twinkle, Twinkle, Little Star**. The private demo pack is optional. No studio recordings or private lyrics are in Git.

1. Open http://localhost:9120. Pick a song and preview the chorus. Use
   **Hear singers** to compare voices before you start.
2. Choose a style. **Prepare lyrics** writes a draft without singing.
   **Edit by hand** starts from the prepared song instead, without a model.
3. Open a line to edit the Japanese, kana pronunciation or English meaning.
   The fit check covers every repeat. **My covers** keeps saved drafts.
4. Use **Voice studio** to choose a preset or tune any of the eight voices.
   **Hear settings** plays a five-second sample. Brightness, body and reverb
   change as it plays. For expression, vibrato and tuning, press **Hear settings**
   again. **Reset** restores the base voice. **Save singer** makes your settings
   available on other songs. **Sing with…** opens the player when the mix is ready.
5. Use **Full screen**, jump to a line, or download the MP3. **Edit lyrics**
   and **Change singer** go straight back to those steps.

Under **Choose a song**, search **Playable** by song or artist. Switch to
**Catalogue** to search all 500 candidates by title, artist, hook, premise,
year or rank. Use **Select** to pick an installed song. The catalogue shows
missing MIDI, reserved entries and the number of completed mixes.
The chart list does not include recordings or grant reuse rights.

To try a render and edit using Convex File Storage, see **Convex storage proof**
in `DEVELOPMENT.md`. The proof uses Twinkle and runs locally.

For a private review of **50 song ideas and three singers**, run
`pnpm songs:shortlist` after singer setup. The command uses local Qwen
for missing or outdated drafts. Open `tmp/shortlist/index.html` directly.
It works offline and contains only draft text and three original jingle
samples, not song recordings. The ten sets in `scripts/shortlist.mjs`
do not change the studio batch or grant publication rights.

For the **static player and request queue**, prepare the translation profiles
with `pnpm songs:profiles`. Review and correct the local lyrics, then run
`pnpm songs:listen` and use the preview command it prints. **Change song**
searches the 50-song shortlist. Select an arranged song or use **Request**
to fill in the form for a missing one. **Base lyrics** is the arrangement's
Japanese parody before the six comedy rewrites. Pick a style, use **Hear**
to compare voices, then press **Sing karaoke**. Each translation has its own
audio and captions. Convex handles requests, not playback.
See **Private listening site** in `DEVELOPMENT.md` for queue controls.

For private MIDI pilots, see **Local batch library** in `DEVELOPMENT.md`.
With local Qwen and Convex running, `pnpm songs:pipeline` drafts Japanese
choruses before preparing music. Unfitted drafts stay in `songs/lyrics/`.
Only permitted, eligible arrangements enter the six-profile × eight-singer queue.
Use `pnpm songs:status` to check progress or `pnpm songs:pause` to pause.
Bad Romance is reserved for separate development.

SvelteKit runs the player. Convex saves each Google ADK turn and the finished
mix. Python checks the notes and sings with the selected VOICEVOX voice. The studio
does not translate uploaded recordings or clone the original singer.

## Deployment model

Cloudflare Pages serves the pre-rendered mixes at https://bakaraoke.app.
The separate Convex queue stores lyrics and up to 50 additional MP3s. Convex starts private Daytona sandboxes on demand.
Qwen3-4B writes the lyrics and VOICEVOX renders the vocals. Closing the
studio or turning off the Mac does not stop the cloud queue.
Only **Sing karaoke** queues audio. A song without an approved arrangement
can have lyrics but cannot be sung.

Use `pnpm release:local` for a private rehearsal on port 9130.
See `docs/plans/deployment.md` for the worker setup, release checks and
rollback. The public build requires separate permission for each revision.
See `DEVELOPMENT.md` for setup and the [Build Break log][log] for partner evidence.

[log]: hackathon.md
