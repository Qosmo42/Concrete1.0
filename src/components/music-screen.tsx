import { useState, useEffect, type FormEvent } from "react";
import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Music2,
  Shuffle,
  Play,
  Heart,
  ThumbsUp,
  Loader2,
  ThumbsDown,
  Clock,
  ArrowUpRight,
  Search,
  Plus,
  Radio,
  ShieldCheck,
  Disc3,
  RefreshCw,
  Pause,
  SkipForward,
  SkipBack,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { musicOptions } from "@/lib/music.query";
import {
  categoryNames,
  categories,
  musicConfigSchema,
  candidateInput,
  balanced,
  mixPresets,
  musicSourceNames,
  type MusicConfig,
  type MusicCandidate,
} from "@/lib/music";
import * as f from "@/lib/music.functions";
import { useMusic } from "./music-provider";
import { parseMusicCsv, downloadMusicExport } from "@/lib/music-import";
import type { SpotifyTrack } from "@/lib/music-spotify.server";
type MusicData = Awaited<ReturnType<typeof f.getMusic>>;
function useMusicWrite<T extends (...args: any[]) => Promise<any>>(serverFn: T) {
  const call = useServerFn(serverFn);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => call(...([{ data }] as Parameters<T>)) as ReturnType<T>,
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: ["music"] });
      void qc.invalidateQueries({ queryKey: ["music-connection"] });
      void qc.invalidateQueries({ queryKey: ["music-playback"] });
      if (["needs_attention", "skip_unconfirmed"].includes(result?.radio_status)) toast.info("Preference saved; the live lineup needs attention.");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "This music action could not be saved."),
    retry: false,
  });
}
export function MusicScreen({
  section,
  q,
  page,
  mix,
}: {
  section: string;
  q: string;
  page: number;
  mix: string;
}) {
  const filter = ["favorites", "excluded", "discovery"].includes(section) ? section : "all";
  const { data } = useSuspenseQuery(musicOptions({ q, page, filter, ...(mix ? { mix } : {}) }));
  const music = useMusic();
  return (
    <div className="music-screen">
      {!data.connection.connected && (
        <div className="music-connect-strip">
          <ShieldCheck size={22} />
          <div>
            <strong>Connect Spotify to play your music.</strong>
          </div>
          <button className="primary-button" onClick={() => void music.connect()}>
            Connect Spotify <ArrowUpRight size={17} />
          </button>
        </div>
      )}
      {section === "settings" && (
        <SpotifyFavorites connection={data.connection} />
      )}
      {section === "home" || section === "supermix" ? (
        <Supermix data={data} />
      ) : section === "stations" ? (
        <Stations data={data} />
      ) : section === "preferences" ? (
        <Preferences data={data} q={q} page={page} />
      ) : section === "settings" ? (
        <MusicSettings data={data} />
      ) : section === "now-playing" ? (
        <NowPlaying data={data} />
      ) : section === "discovery" ? (
        <Discovery data={data} q={q} page={page} />
      ) : section === "history" ? (
        <MixHistory data={data} />
      ) : (
        <Collection data={data} section={section} q={q} page={page} />
      )}
    </div>
  );
}
function SpotifyFavorites({ connection }: { connection: MusicData["connection"] }) {
  const music = useMusic();
  const load = useMusicWrite(f.getSpotifyLikedSongs);
  const save = useMusicWrite(f.importSpotifyLikedSongs);
  const [page, setPage] = useState<Awaited<ReturnType<typeof f.getSpotifyLikedSongs>> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  const permitted = connection.connected && connection.scopes.includes("user-library-read");
  async function review(offset: number) {
    setSelected(new Set());
    setNotice("");
    try { setPage(await load.mutateAsync({ offset })); } catch { /* The mutation shows its error. */ }
  }
  async function importSelected() {
    if (!page) return;
    try {
      const r = await save.mutateAsync({ offset: page.offset, ids: [...selected] });
      setSelected(new Set());
      setNotice(`${r.imported} ${r.imported === 1 ? "favorite" : "favorites"} imported. ${r.preserved} already in your collection and left unchanged.`);
    } catch { /* Retain selection for a safe retry. */ }
  }
  return (
    <section className="music-panel" aria-label="Import Spotify Liked Songs">
      <div className="music-title-row"><h2>Start with your Spotify favorites</h2></div>
      <p>Review your Liked Songs and choose which become favorites here. Exact recordings are kept; existing songs, exclusions and snoozes stay unchanged. Nothing is added to your spoken queue.</p>
      {!permitted ? (
        <>
          <p>{connection.connected ? "Reconnect once to grant Liked Songs access." : "Connect Spotify to review your Liked Songs."}</p>
          <button className="secondary-button" onClick={() => void music.connect()}>
            {connection.connected ? "Reconnect for Liked Songs" : "Connect for Liked Songs"}
          </button>
        </>
      ) : (
        <button className="secondary-button" disabled={load.isPending || save.isPending} onClick={() => void review(0)}>
          {load.isPending ? "Loading Liked Songs…" : page ? "Reload Liked Songs" : "Review Liked Songs"}
        </button>
      )}
      {load.error && <p role="alert">{load.error.message}</p>}
      {save.error && <p role="alert">{save.error.message}</p>}
      {notice && <p role="status">{notice}</p>}
      {page && permitted && (
        <div>
          <p>{page.total} Liked Songs · reviewing {page.total ? page.offset + 1 : 0}–{Math.min(page.offset + 50, page.total)}{page.skipped ? ` · ${page.skipped} local or unavailable recordings skipped` : ""}</p>
          {!page.total && <p>Your Spotify Liked Songs are empty.</p>}
          <div className="music-actions">
            <button className="secondary-button" disabled={!page.tracks.length || load.isPending || save.isPending} onClick={() => setSelected(new Set(page.tracks.map((t) => t.id)))}>Select this page</button>
            <button className="secondary-button" disabled={load.isPending || save.isPending} onClick={() => setSelected(new Set())}>Clear selection</button>
          </div>
          <ul className="music-track-list">
            {page.tracks.map((t) => (
              <li key={t.id}>
                <label className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
                  <input type="checkbox" aria-label={`Import ${t.title} by ${t.artist}`} checked={selected.has(t.id)} disabled={load.isPending || save.isPending}
                    onChange={(e) => { const next = new Set(selected); if (e.target.checked) next.add(t.id); else next.delete(t.id); setSelected(next); }} />
                </label>
                <div className="min-w-0 grow"><strong>{t.title}</strong><span>{t.artist} · {t.album}</span><small>{t.explicit ? "Explicit · your explicit-content preference still applies" : "Non-explicit"} · exact Spotify recording</small></div>
              </li>
            ))}
          </ul>
          <div className="music-actions">
            <button className="primary-button" disabled={!selected.size || load.isPending || save.isPending} onClick={() => void importSelected()}>{save.isPending ? "Importing favorites…" : `Import ${selected.size} selected favorites`}</button>
            <button className="secondary-button" disabled={page.offset === 0 || load.isPending || save.isPending} onClick={() => void review(Math.max(0, page.offset - 50))}>Previous Liked Songs</button>
            <button className="secondary-button" disabled={page.nextOffset === null || load.isPending || save.isPending} onClick={() => { if (page.nextOffset !== null) void review(page.nextOffset); }}>Next Liked Songs</button>
          </div>
          <p className="text-sm text-muted-foreground">Only checked songs are imported, 50 at a time. Spotify imports are excluded from independent exports and removed from MickeyRadio when Spotify is disconnected; your Spotify library is never changed.</p>
        </div>
      )}
    </section>
  );
}
function Supermix({ data }: { data: MusicData }) {
  const generate = useMusicWrite(f.generateMusicMix);
  const music = useMusic();
  const navigate = useNavigate();
  const [minutes, setMinutes] = useState(20);
  const [duration, setDuration] = useState(false);
  const [station, setStation] = useState("");
  async function create() {
    const result = await generate.mutateAsync({
      ...(station ? { station_id: station } : {}),
      ...(duration ? { minutes } : {}),
    });
    toast.success("Your mix is ready to preview. Nothing was added to your spoken queue.");
    void navigate({
      to: "/music/$section",
      params: { section: "supermix" },
      search: { mix: result.id },
    });
  }
  return (
    <>
      <section className="supermix-hero">
        <div className="supermix-vinyl" aria-hidden="true">
          <Disc3 />
        </div>
        <div className="supermix-copy">
          <span className="eyebrow">MY SUPERMIX</span>
          <h2>Your favorites, plus <em>something unexpected.</em></h2>
          <div className="music-actions">
            <button className="primary-button" disabled={music.pending || !data.connection.connected || data.total === 0} onClick={() => void music.command({ command: "radio" }).then(() => navigate({ to: "/music/$section", params: { section: "now-playing" } })).catch(() => {})}>
              <Play size={19} />{music.pending ? "Starting…" : "Play my Supermix"}
            </button>
            <Link className="secondary-button" to="/music/$section" params={{ section: "preferences" }}>
              Shape my music
            </Link>
          </div>
        </div>
      </section>
      {data.total === 0 && (
        <section className="music-panel music-empty">
          <Music2 size={32} />
          <h2>Add a few songs to get started.</h2>
          <Link className="primary-button" to="/music/$section" params={{ section: "preferences" }}>
            Build my collection <Plus size={18} />
          </Link>
        </section>
      )}
      {data.mix && <MixPreview data={data} />}
    </>
  );
}
function MixPreview({ data }: { data: MusicData }) {
  const mix = data.mix;
  if (!mix) return null;
  const sync = useMusicWrite(f.syncMusicMix);
  const music = useMusic();
  const [published, setPublished] = useState<{ url: string; tracks: number } | null>(null);
  async function publish(separate = false) {
    const r = await sync.mutateAsync({ mix_id: mix!.id, separate });
    setPublished(r);
    toast.success(`Saved ${r.tracks} tracks to your private Spotify playlist.`);
  }
  return (
    <section className="music-panel">
      <div className="music-title-row">
        <div>
          <span className="eyebrow">GENERATED PREVIEW</span>
          <h2>{mix.name}</h2>
          <p>
            {mix.tracks.length} songs · {Math.round(mix.duration_ms / 60000)} known minutes ·{" "}
            {new Date(mix.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="music-actions">
          <button
            className="primary-button"
            disabled={!data.connection.connected || music.pending}
            onClick={() => void music.command({ command: "play", mix_id: mix.id }).catch(() => {})}
          >
            <Play size={17} />
            Play through Spotify
          </button>
          <details>
            <summary>Optional Spotify playlist tools</summary>
          <button
            className="secondary-button"
            disabled={!data.connection.connected || sync.isPending}
            onClick={() => void publish().catch(() => {})}
          >
            {sync.isPending ? "Saving to Spotify…" : "Publish private playlist"}
          </button>
          <button
            className="secondary-button"
            disabled={!data.connection.connected || sync.isPending}
            onClick={() => void publish(true).catch(() => {})}
          >
            Save separate playlist
          </button>
          </details>
        </div>
      </div>
      {published && (
        <a href={published.url} target="_blank" rel="noreferrer" className="music-link">
          Open your playlist in Spotify <ArrowUpRight size={16} />
        </a>
      )}
      <p className="music-note">
        Play handles Spotify delivery automatically. Imported favorites already have exact recordings;
        new independent songs need a match. Optional playlist tools never overwrite unrelated playlists.
      </p>
      <ol className="music-track-list">
        {mix.tracks.map((t, i) => (
          <li key={t.id}>
            <span className="music-track-index">{i + 1}</span>
            <div className="min-w-0 grow">
              <strong>{t.title}</strong>
              <span>{t.artist}</span>
              <small>
                {t.reason}
                {t.relaxed.length ? ` · Relaxed: ${t.relaxed.join(", ")}` : ""}
              </small>
            </div>
            <Feedback id={t.id} />
          </li>
        ))}
      </ol>
      <details className="music-diagnostics">
        <summary>Why this mix looks this way</summary>
        <pre>{JSON.stringify(mix.diagnostics, null, 2)}</pre>
        <p>
          Selection history records only mixes made here, not Spotify listening activity. A small
          collection may not meet every category target.
        </p>
      </details>
    </section>
  );
}
function Feedback({ id, liked: initial = false }: { id: string; liked?: boolean }) {
  const mutation = useMusicWrite(f.submitMusicFeedback);
  const [liked, setLiked] = useState(initial);
  useEffect(() => setLiked(initial), [id, initial]);
  const artist = useMusicWrite(f.editMusicArtistPreference);
  const [days, setDays] = useState(30);
  return (
    <div className="music-feedback">
      <button
        aria-label="Like song"
        disabled={mutation.isPending}
        title="Make this an explicit favorite"
        aria-pressed={liked}
        onClick={() => mutation.mutate({ id, action: liked ? "unlike" : "up" }, { onSuccess: () => { setLiked(!liked); toast.success(liked ? "Thumbs-up removed" : "Liked"); } })}
      >
        {mutation.isPending ? <Loader2 size={17} className="animate-spin" /> : <ThumbsUp size={17} fill={liked ? "currentColor" : "none"} />}
      </button>
      <button
        aria-label="Exclude song"
        disabled={mutation.isPending}
        title="Exclude this song; reversible in Excluded Music"
        onClick={() => mutation.mutate({ id, action: "down" })}
      >
        <ThumbsDown size={17} />
      </button>
      <details>
        <summary aria-label="More song preferences">•••</summary>
        <div className="music-feedback-menu">
          {[
            ["love", "Love this song"],
            ["snooze", `Snooze for ${days} days`],
            ["exclude", "Never include this song"],
            ["restore", "Restore this song"],
            ["familiar", "Mark as familiar"],
            ["discovery", "Mark as discovery"],
          ].map(([action, label]) => (
            <button
              key={action}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate({ id, action, days })}
            >
              {label}
            </button>
          ))}
          <label>
            Snooze days
            <input
              aria-label="Snooze days"
              type="number"
              min={1}
              max={365}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </label>
          <button onClick={() => artist.mutate({ id, action: "block" })}>
            Never include this artist
          </button>
          <button onClick={() => artist.mutate({ id, action: "prefer" })}>
            More from this artist
          </button>
        </div>
      </details>
    </div>
  );
}
function Collection({
  data,
  section,
  q,
  page,
}: {
  data: MusicData;
  section: string;
  q: string;
  page: number;
}) {
  const nav = useNavigate();
  const [query, setQuery] = useState(q);
  const resolve = useMusicWrite(f.resolveMusicCandidate);
  const [editing, setEditing] = useState<MusicData["candidates"][number] | null>(null);
  const [matches, setMatches] = useState<{ id: string; tracks: SpotifyTrack[] } | null>(null);
  async function match(id: string) {
    const r = await resolve.mutateAsync({ id });
    setMatches({ id, tracks: r.matches });
    toast.info(
      r.status === "matched"
        ? "Recording matched."
        : r.status === "review"
          ? "Choose the intended recording below."
          : "No exact recording matched; review the search results.",
    );
  }
  return (
    <section className="music-panel">
      <div className="music-title-row">
        <h2>
          {section === "favorites"
            ? "Favorites"
            : section === "excluded"
              ? "Excluded & snoozed music"
              : "Your independent collection"}
        </h2>
        <span>{data.count} songs</span>
      </div>
      <form
        className="music-search"
        onSubmit={(e) => {
          e.preventDefault();
          void nav({ to: "/music/$section", params: { section }, search: { q: query, page: 1 } });
        }}
      >
        <Search size={18} />
        <input
          aria-label="Search independent collection"
          placeholder="Search songs or artists"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="secondary-button">Search</button>
      </form>
      {!data.candidates.length ? (
        <div className="music-empty">
          <p>
            {section === "excluded"
              ? "No matching exclusions or snoozes."
              : "No matching songs yet."}
          </p>
        </div>
      ) : (
        <ul className="music-track-list">
          {data.candidates.map((c) => (
            <li key={c.id}>
              <Music2 size={22} className="text-muted-foreground" />
              <div className="min-w-0 grow">
                <strong>{c.title}</strong>
                <span>
                  {c.artist}
                  {c.genres.length ? ` · ${c.genres.join(", ")}` : ""}
                </span>
                <small>
                  {categoryNames[c.category as keyof typeof categoryNames]} ·{" "}
                  {musicSourceNames[c.source] ?? "Explicit user input"}
                  {c.excluded ? " · Excluded" : ""}
                  {c.snoozed_until
                    ? ` · Snoozed until ${new Date(c.snoozed_until).toLocaleDateString()}`
                    : ""}
                  <br />
                  Spotify: {c.resolution_status}
                  {c.spotify_duration_ms ? " · duration from Spotify catalog" : ""}
                </small>
              </div>
              <div className="music-row-actions">
                <Feedback id={c.id} liked={c.category === "favorite" || c.loved} />
                <button className="secondary-button" onClick={() => setEditing(c)}>
                  Edit song
                </button>
                {data.connection.connected && (
                  <button
                    className="secondary-button"
                    disabled={resolve.isPending}
                    onClick={() => void match(c.id).catch(() => {})}
                  >
                    {c.resolution_status === "matched" ? "Refresh match" : "Match Spotify"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <SongEditor candidate={editing} onClose={() => setEditing(null)} />}
      {matches && (
        <div className="music-panel">
          <h3>Choose the intended recording</h3>
          <p>
            Only exact song-and-artist matches can be saved. Different versions need their own
            independent entry.
          </p>
          {matches.tracks.map((t) => (
            <div className="music-recording" key={t.id}>
              <div>
                <strong>{t.name}</strong>
                <p>
                  {t.artists.map((a) => a.name).join(" · ")} · {t.album.name}
                </p>
              </div>
              <a href={`https://open.spotify.com/track/${t.id}`} target="_blank" rel="noreferrer">
                Open Spotify
              </a>
              <button
                className="secondary-button"
                disabled={resolve.isPending}
                onClick={() =>
                  resolve.mutate(
                    { id: matches.id, spotify_id: t.id },
                    { onSuccess: () => setMatches(null) },
                  )
                }
              >
                Choose recording
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="music-actions">
        {page > 1 && (
          <Link
            className="secondary-button"
            to="/music/$section"
            params={{ section }}
            search={{ q, page: page - 1 }}
          >
            Previous page
          </Link>
        )}
        {page * 50 < data.count && (
          <Link
            className="secondary-button"
            to="/music/$section"
            params={{ section }}
            search={{ q, page: page + 1 }}
          >
            Next page
          </Link>
        )}
      </div>
    </section>
  );
}
function ConfigEditor({
  config,
  onChange,
}: {
  config: MusicConfig;
  onChange: (config: MusicConfig) => void;
}) {
  function list(
    key: "favorite_artists" | "blocked_artists" | "genres" | "blocked_genres" | "moods",
    label: string,
  ) {
    return (
      <label key={key}>
        {label}
        <input
          value={config[key].join(", ")}
          placeholder="Separate names with commas"
          onChange={(e) =>
            onChange({
              ...config,
              [key]: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
    );
  }
  function discovery(v: number) {
    const familiar = 100 - v;
    onChange({
      ...config,
      distribution: {
        favorite: familiar * 0.5,
        familiar: familiar * 0.3125,
        forgotten: familiar * 0.1875,
        discovery: v * 0.75,
        wildcard: v * 0.25,
      },
    });
  }
  return (
    <div className="music-config">
      <label>
        Mix preset
        <select
          defaultValue="Balanced"
          onChange={(e) => {
            onChange({ ...config, distribution: mixPresets[e.target.value] ?? balanced });
          }}
        >
          {Object.keys(mixPresets).map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </select>
      </label>
      <label>
        Discovery · {Math.round(config.distribution.discovery + config.distribution.wildcard)}%
        <input
          type="range"
          min={0}
          max={100}
          value={config.distribution.discovery + config.distribution.wildcard}
          onChange={(e) => discovery(Number(e.target.value))}
        />
      </label>
      <details>
        <summary>Fine-tune category percentages (must total 100)</summary>
        <div className="music-form-row">
          {categories.map((c) => (
            <label key={c}>
              {categoryNames[c]}
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                value={config.distribution[c]}
                onChange={(e) =>
                  onChange({
                    ...config,
                    distribution: { ...config.distribution, [c]: Number(e.target.value) },
                  })
                }
              />
            </label>
          ))}
        </div>
      </details>
      <div className="music-form-row">
        <label>
          Tracks per mix
          <input
            type="number"
            min={1}
            max={300}
            value={config.track_count}
            onChange={(e) => onChange({ ...config, track_count: Number(e.target.value) })}
          />
        </label>
        <label>
          Artist spacing (tracks)
          <input
            type="number"
            min={0}
            max={30}
            value={config.artist_gap}
            onChange={(e) => onChange({ ...config, artist_gap: Number(e.target.value) })}
          />
        </label>
        <label>
          Genre variety
          <select
            value={config.variety}
            onChange={(e) =>
              onChange({ ...config, variety: e.target.value as MusicConfig["variety"] })
            }
          >
            <option value="similar">Similar music together</option>
            <option value="balanced">Balanced variety</option>
            <option value="maximum">Maximum variety</option>
          </select>
        </label>
      </div>
      <label className="music-check">
        <input
          type="checkbox"
          checked={config.allow_explicit}
          onChange={(e) => onChange({ ...config, allow_explicit: e.target.checked })}
        />
        Allow explicit songs
      </label>
      <label className="music-check"><input type="checkbox" checked={config.skip_disliked} onChange={(e) => onChange({ ...config, skip_disliked: e.target.checked })} />Skip a disliked song immediately</label>
      <p className="music-note">
        With explicit songs off, songs with unknown explicit status are also excluded until
        confirmed.
      </p>
      {list("favorite_artists", "Favorite artists")}
      {list("blocked_artists", "Blocked artists (collaborators are blocked too)")}
      {list("genres", "Include these genres (blank means any genre)")}
      {list("blocked_genres", "Never include these genres")}
      {list("moods", "Include these moods (blank means any mood)")}
      <label>
        Decades (blank means any decade)
        <input
          value={config.decades.join(", ")}
          placeholder="1970, 1980, 1990"
          onChange={(e) =>
            onChange({
              ...config,
              decades: e.target.value
                .split(",")
                .filter((s) => s.trim())
                .map((s) => Number(s.trim())),
            })
          }
        />
      </label>
    </div>
  );
}
function Preferences({ data, q, page }: { data: MusicData; q: string; page: number }) {
  const [config, setConfig] = useState(data.preferences);
  const save = useMusicWrite(f.saveMusicPreferences);
  const add = useMusicWrite(f.addMusicCandidate);
  const importMusic = useMusicWrite(f.importIndependentMusic);
  const [artist, setArtist] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("favorite");
  const [genres, setGenres] = useState("");
  const [explicit, setExplicit] = useState("unknown");
  const [exported, setExported] = useState<unknown>(null);
  const exporter = useServerFn(f.exportIndependentMusic);
  const [exporting, setExporting] = useState(false);
  async function prepareExport() {
    setExporting(true);
    try {
      const rows: unknown[] = [];
      let complete = false;
      for (let p = 0; p < 100; p++) {
        const batch = await exporter({ data: { page: p } });
        rows.push(...batch.candidates);
        if (batch.complete) {
          complete = true;
          break;
        }
      }
      if (!complete)
        throw new Error("Export exceeded the safe limit; no incomplete file was prepared.");
      setExported({ version: 1, preferences: data.preferences, candidates: rows });
      toast.success("Independent export ready. No Spotify identifiers or catalog data included.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }
  async function fileImport(file: File) {
    try {
      if (file.size > 200000) throw new Error("Import up to 200 KB at a time.");
      const text = await file.text();
      const content = file.name.toLowerCase().endsWith(".csv")
        ? { candidates: parseMusicCsv(text) }
        : JSON.parse(text);
      const result = await importMusic.mutateAsync(content);
      toast.success(
        `${result.imported} unique music entries processed; existing preferences were preserved.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed.");
    }
  }
  return (
    <>
      <div className="music-two-column">
        <section className="music-panel">
          <h2>Add music you choose</h2>
          <p>These are your explicit preferences, independent of Spotify listening activity.</p>
          <form
            className="music-config"
            onSubmit={(e) => {
              e.preventDefault();
              void add
                .mutateAsync(
                  candidateInput.parse({
                    artist,
                    title,
                    category,
                    genres: genres
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                    explicit_content: explicit === "unknown" ? null : explicit === "yes",
                  }),
                )
                .then(() => {
                  setTitle("");
                  toast.success("Song added to your independent collection.");
                })
                .catch(() => {});
            }}
          >
            <label>
              Artist
              <input
                required
                maxLength={300}
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
              />
            </label>
            <label>
              Song title
              <input
                required
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Collection category
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {categoryNames[c]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Genres
              <input
                placeholder="Classic rock, pop"
                value={genres}
                onChange={(e) => setGenres(e.target.value)}
              />
            </label>
            <label>
              Does this recording contain explicit content?
              <select value={explicit} onChange={(e) => setExplicit(e.target.value)}>
                <option value="unknown">Not sure yet</option>
                <option value="no">No — I confirm it is clean</option>
                <option value="yes">Yes</option>
              </select>
            </label>
            <button className="primary-button" disabled={add.isPending}>
              <Plus size={18} />
              Add song
            </button>
          </form>
        </section>
        <section className="music-panel">
          <h2>Your Supermix preferences</h2>
          <ConfigEditor config={config} onChange={setConfig} />
          <button
            className="primary-button"
            disabled={save.isPending}
            onClick={() => {
              const parsed = musicConfigSchema.safeParse(config);
              if (!parsed.success) {
                toast.error(parsed.error.issues[0]?.message ?? "Check music preferences.");
                return;
              }
              save.mutate(parsed.data, {
                onSuccess: () => toast.success("Music preferences saved."),
              });
            }}
          >
            Save music preferences
          </button>
        </section>
      </div>
      <section className="music-panel">
        <h2>Bring your independent collection</h2>
        <p>
          CSV requires <strong>artist,title</strong> columns. JSON restores independently maintained
          preferences and songs. Import up to 300 songs at a time; duplicates never overwrite
          existing feedback. Spotify-imported recordings are not included in this independent export.
        </p>
        <div className="music-actions">
          <label className="secondary-button">
            Import CSV or JSON
            <input
              type="file"
              accept=".csv,.json"
              aria-label="Import independent music"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void fileImport(file);
                e.target.value = "";
              }}
            />
          </label>
          <button
            className="secondary-button"
            disabled={exporting}
            onClick={() => void prepareExport()}
          >
            {exporting ? "Preparing export…" : "Prepare independent export"}
          </button>
          {exported !== null && (
            <button className="primary-button" onClick={() => downloadMusicExport(exported)}>
              <Download size={17} />
              Download independent music
            </button>
          )}
        </div>
      </section>
      <Collection data={data} section="preferences" q={q} page={page} />
    </>
  );
}
function Stations({ data }: { data: MusicData }) {
  const init = useMusicWrite(f.initializeMusic);
  const save = useMusicWrite(f.saveMusicStation);
  const remove = useMusicWrite(f.deleteMusicStation);
  const generate = useMusicWrite(f.generateMusicMix);
  const nav = useNavigate();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("My station");
  const [config, setConfig] = useState(data.preferences);
  const [days, setDays] = useState<number | null>(null);
  return (
    <>
      <div className="music-title-row">
        <div>
          <h2>Your stations</h2>
          <p>One selection engine, different ways to explore.</p>
        </div>
        <button
          className="secondary-button"
          disabled={init.isPending}
          onClick={() => init.mutate(undefined)}
        >
          Create starter stations
        </button>
      </div>
      <div className="music-station-grid">
        {data.stations.map((s, i) => (
          <section
            className={`music-station-card tone-${["teal", "parchment", "purple", "sunrise", "blue", "green"][i % 6]}`}
            key={s.id}
          >
            <div className="music-station-art">
              <Radio size={35} />
            </div>
            <div>
              <h3>{s.name}</h3>
              <p>{s.description}</p>
            </div>
            <div className="music-actions">
              <button
                className="primary-button"
                disabled={generate.isPending || data.total === 0}
                onClick={() =>
                  void generate
                    .mutateAsync({ station_id: s.id })
                    .then((r) =>
                      nav({
                        to: "/music/$section",
                        params: { section: "supermix" },
                        search: { mix: r.id },
                      }),
                    )
                    .catch(() => {})
                }
              >
                Generate
              </button>
              <button
                className="secondary-button"
                onClick={() => {
                  setEditing(s.id);
                  setName(s.name ?? "Music station");
                  setConfig(s.config);
                  setDays(s.refresh_days);
                }}
              >
                Edit
              </button>
              <button
                aria-label={s.favorite ? "Unfavorite station" : "Favorite station"}
                className="secondary-button"
                onClick={() =>
                  save.mutate({
                    id: s.id,
                    name: s.name,
                    description: s.description,
                    config: s.config,
                    favorite: !s.favorite,
                    refresh_days: s.refresh_days,
                  })
                }
              >
                <Heart size={17} fill={s.favorite ? "currentColor" : "none"} />
              </button>
            </div>
            <small>
              {s.refresh_days
                ? `Automatic refresh every ${s.refresh_days} day(s)`
                : "Manual refresh only"}
              {s.refresh_error ? ` · Needs attention: ${s.refresh_error}` : ""}
            </small>
          </section>
        ))}
      </div>
      <section className="music-panel">
        <h2>{editing ? "Edit station" : "Create a custom station"}</h2>
        <div className="music-config">
          <label>
            Station name
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <ConfigEditor config={config} onChange={setConfig} />
          <label>
            Automatic refresh
            <select
              value={days ?? ""}
              onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Off — manual only</option>
              <option value="1">Daily</option>
              <option value="3">Every three days</option>
              <option value="7">Weekly</option>
            </select>
          </label>
          <p className="music-note">
            Only enable automatic refresh after matching your songs and publishing this station’s
            playlist. It never changes the spoken queue.
          </p>
          <div className="music-actions">
            <button
              className="primary-button"
              disabled={save.isPending}
              onClick={() => {
                const parsed = musicConfigSchema.safeParse(config);
                if (!parsed.success) {
                  toast.error(parsed.error.issues[0]?.message ?? "Check station settings.");
                  return;
                }
                save.mutate(
                  {
                    ...(editing ? { id: editing } : {}),
                    name,
                    config: parsed.data,
                    refresh_days: days,
                  },
                  {
                    onSuccess: () => {
                      setEditing(null);
                      toast.success("Station saved.");
                    },
                  },
                );
              }}
            >
              Save station
            </button>
            {editing && (
              <>
                <button
                  className="secondary-button"
                  onClick={() =>
                    save.mutate(
                      { name: `${name} copy`, config, refresh_days: null },
                      { onSuccess: () => toast.success("Station duplicated.") },
                    )
                  }
                >
                  Duplicate
                </button>
                <button
                  className="secondary-button"
                  onClick={() => {
                    if (
                      window.confirm(`Delete ${name}? Existing mixes remain in selection history.`)
                    )
                      remove.mutate({ id: editing }, { onSuccess: () => setEditing(null) });
                  }}
                >
                  Delete station
                </button>
                <button className="secondary-button" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
function Discovery({ data, q, page }: { data: MusicData; q: string; page: number }) {
  const [query, setQuery] = useState(q);
  const search = useMusicWrite(f.searchIndependentMusic);
  const add = useMusicWrite(f.addMusicBrainz);
  const dismiss = useMusicWrite(f.dismissMusicDiscovery);
  const [results, setResults] = useState<Awaited<ReturnType<typeof f.searchIndependentMusic>>>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  return (
    <>
      <section className="music-panel">
        <span className="eyebrow">INDEPENDENT DISCOVERY</span>
        <h2>A little beyond the obvious</h2>
        <p>
          Search real MusicBrainz recordings. Try a favorite artist or a query such as{" "}
          <code>artist:"The Beatles"</code>. This is catalog exploration, not Spotify listening
          analysis.
        </p>
        <form
          className="music-search"
          onSubmit={(e) => {
            e.preventDefault();
            void search
              .mutateAsync({ q: query })
              .then(setResults)
              .catch(() => {});
          }}
        >
          <Search size={18} />
          <input
            aria-label="Search MusicBrainz"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            minLength={2}
            maxLength={200}
            placeholder="Artist or song"
          />
          <button className="primary-button" disabled={search.isPending}>
            {search.isPending ? "Searching…" : "Find recordings"}
          </button>
        </form>
        <p className="music-note">
          MusicBrainz core metadata is CC0. Be patient between searches; the service limits request
          frequency. No artwork, listening statistics or tags are imported.
        </p>
        <ul className="music-track-list">
          {results
            .filter((r) => !dismissed.has(r.source_id))
            .map((r) => (
              <li key={r.source_id}>
                <Music2 size={22} />
                <div className="min-w-0 grow">
                  <strong>{r.title}</strong>
                  <span>{r.artist}</span>
                  <small>
                    MusicBrainz · Independent catalog exploration{r.decade ? ` · ${r.decade}s` : ""}
                  </small>
                </div>
                <div className="music-row-actions">
                  <a
                    href={`https://musicbrainz.org/recording/${r.source_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Source
                  </a>
                  <button
                    className="secondary-button"
                    disabled={add.isPending}
                    onClick={() =>
                      add.mutate(
                        { id: r.source_id },
                        {
                          onSuccess: () =>
                            toast.success(
                              "Added to your independent discovery pool. Match it to Spotify before playing.",
                            ),
                        },
                      )
                    }
                  >
                    Add to discovery pool
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() =>
                      dismiss.mutate(
                        { id: r.source_id },
                        { onSuccess: () => setDismissed(new Set([...dismissed, r.source_id])) },
                      )
                    }
                  >
                    Dismiss suggestion
                  </button>
                </div>
              </li>
            ))}
        </ul>
      </section>
      <Collection data={data} section="discovery" q={q} page={page} />
    </>
  );
}
function NowPlaying({ data }: { data: MusicData }) {
  const m = useMusic();
  const state = m.playback?.state;
  const item = state?.item;
  const match = item ? data.candidates.find((c) => c.spotify_id === item.id) : null;
  const feedbackId = m.playback?.radio?.candidate_id ?? match?.id;
  const lineup = m.playback?.radio;
  // Spotify reports progress only on each poll; advance it locally between polls so the bar moves smoothly.
  const [anchor, setAnchor] = useState({ ms: state?.progress_ms ?? 0, at: Date.now() });
  const [now, setNow] = useState(Date.now());
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => setAnchor({ ms: state?.progress_ms ?? 0, at: Date.now() }), [state?.progress_ms, item?.id]);
  useEffect(() => {
    if (!state?.is_playing) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [state?.is_playing]);
  const live = state?.is_playing ? anchor.ms + Math.max(0, now - anchor.at) : anchor.ms;
  const position = drag ?? Math.min(item?.duration_ms ?? 0, live);
  function seekTo(ms: number) {
    setDrag(null);
    setAnchor({ ms, at: Date.now() });
    void m.command({ command: "seek", position_ms: ms }).catch(() => {});
  }
  return (
    <section className="music-panel now-playing" aria-label="Music now playing">
      <div className="now-playing-cover">
        {item?.artwork ? (
          <a href={`https://open.spotify.com/track/${item.id}`} target="_blank" rel="noreferrer">
            <img
              src={item.artwork}
              alt={`${item.album.name} album artwork`}
              width={480}
              height={480}
              fetchPriority="high"
            />
          </a>
        ) : (
          <Music2 size={70} />
        )}
      </div>
      <div className="now-playing-info">
        <span className="eyebrow">NOW PLAYING · SPOTIFY</span>
        <h2>{item?.name ?? "Choose where to listen"}</h2>
        <p>
          {item?.artists.map((a) => a.name).join(" · ") ??
            "Open Spotify on a device, or start the browser player."}
        </p>
        {item && (
          <>
            <p>{item.album.name}</p>
            <input
              type="range"
              min={0}
              max={item.duration_ms}
              value={position}
              aria-label="Spotify playback position"
              onChange={(e) => setDrag(Number(e.target.value))}
              onPointerUp={(e) => seekTo(Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => seekTo(Number((e.target as HTMLInputElement).value))}
            />
            <p>
              {Math.floor(position / 60000)}:
              {String(Math.floor((position % 60000) / 1000)).padStart(2, "0")} /{" "}
              {Math.floor(item.duration_ms / 60000)}:
              {String(Math.floor((item.duration_ms % 60000) / 1000)).padStart(2, "0")}
            </p>
          </>
        )}
        {lineup?.playlist_url && (
          <a className="secondary-button" href={lineup.playlist_url} target="_blank" rel="noreferrer">
            Open in Spotify to download <ArrowUpRight size={17} />
          </a>
        )}
        <div className="music-actions">
          <button
            className="secondary-button"
            aria-label="Previous Spotify track"
            disabled={m.pending || !data.connection.connected}
            onClick={() => void m.command({ command: "previous" }).catch(() => {})}
          >
            <SkipBack />
          </button>
          <button
            className="primary-button"
            aria-label={state?.is_playing ? "Pause Spotify" : "Play Spotify"}
            disabled={m.pending || !data.connection.connected}
            onClick={() =>
              void m.command({ command: state?.is_playing ? "pause" : "play" }).catch(() => {})
            }
          >
            {state?.is_playing ? <Pause /> : <Play />}
          </button>
          <button
            className="secondary-button"
            aria-label="Next Spotify track"
            disabled={m.pending || !data.connection.connected}
            onClick={() => void m.command({ command: "next" }).catch(() => {})}
          >
            <SkipForward />
          </button>
          {feedbackId && <div role="group" aria-label="Current song feedback"><Feedback id={feedbackId} liked={!!m.playback?.radio?.liked || (match?.id === feedbackId && (match?.category === "favorite" || !!match?.loved))} /></div>}
        </div>
        {lineup?.enabled && <div>
          <p role="status">{lineup.status === "ready" ? "Live lineup · adapts to your feedback" : lineup.status === "syncing" ? "Updating your upcoming selection…" : "Live lineup needs attention; your feedback is saved."}</p>
          {lineup.status !== "ready" && lineup.status !== "syncing" && <p>Check Spotify before starting again if an update was unconfirmed.</p>}
          <h3>Upcoming selection</h3>
          <ol className="music-track-list">{lineup.tracks.slice(Math.max(0, lineup.tracks.findIndex((t) => t.id === feedbackId) + 1), Math.max(0, lineup.tracks.findIndex((t) => t.id === feedbackId) + 1) + 6).map((t) => <li key={t.id}><div className="min-w-0 grow"><strong>{t.title}</strong><span>{t.artist}</span></div><Feedback id={t.id} /></li>)}</ol>
          <p className="music-note">This is your newly prepared selection; Spotify may retain some songs already loaded in its playback queue.</p>
        </div>}
        {item && (
          <a
            href={`https://open.spotify.com/track/${item.id}`}
            className="music-link"
            target="_blank"
            rel="noreferrer"
          >
            Open song in Spotify <ArrowUpRight size={16} />
          </a>
        )}
        <label>
          Playback device
          <select
            aria-label="Spotify playback device"
            value={m.device}
            onChange={(e) => {
              m.setDevice(e.target.value);
              if (e.target.value)
                void m.command({ command: "transfer", device_id: e.target.value }).catch(() => {});
            }}
          >
            <option value="">Current Spotify device</option>
            {m.playback?.devices
              .filter((d) => d.id && !d.is_restricted)
              .map((d) => (
                <option key={d.id} value={d.id!}>
                  {d.name}
                  {d.is_active ? " · active" : ""}
                </option>
              ))}
          </select>
        </label>
        <div className="music-actions">
          <button
            className="secondary-button"
            disabled={!data.connection.connected || m.loading}
            onClick={m.refresh}
          >
            <RefreshCw size={16} />
            Refresh playback & devices
          </button>
        </div>
        <p className="music-note">
          {m.sdkStatus}. Browser playback depends on Premium, supported protected media and autoplay
          permission. Spotify Connect is the fallback.
        </p>
        {m.error && (
          <p role="alert">
            {m.error instanceof Error ? m.error.message : "Spotify playback unavailable."}
          </p>
        )}
      </div>
    </section>
  );
}
function MusicSettings({ data }: { data: MusicData }) {
  const disconnect = useMusicWrite(f.disconnectMusic);
  const m = useMusic();
  const search = useMusicWrite(f.searchSpotifyMusic);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("track");
  const [results, setResults] = useState<Awaited<ReturnType<typeof f.searchSpotifyMusic>>>([]);
  return (
    <>
      <section className="music-panel">
        <h2>Music integrations</h2>
        <div className="music-status-row">
          <strong>Spotify</strong>
          <span>{data.connection.connected ? "Account connected" : "Not connected"}</span>
          <button className="secondary-button" onClick={() => void m.connect()}>
            {data.connection.connected ? "Reconnect Spotify" : "Connect Spotify"}
          </button>
          {data.connection.connected && (
            <button
              className="secondary-button"
              disabled={disconnect.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Disconnect Spotify and delete its credentials, Spotify-imported songs, catalog matches and playlist mappings? Independent music preferences will remain; your Spotify library is unchanged.",
                  )
                )
                  void m
                    .stop()
                    .then(() => disconnect.mutateAsync(undefined))
                    .then(() =>
                      toast.success("Spotify disconnected; independent preferences preserved."),
                    )
                    .catch(() => {});
              }}
            >
              Disconnect Spotify
            </button>
          )}
        </div>
        <div className="music-status-row">
          <strong>MusicBrainz</strong>
          <span>Public metadata provider · no key required</span>
        </div>
        <div className="music-status-row">
          <strong>Last.fm / ListenBrainz / Discogs</strong>
          <span>Not configured; no data is requested from these providers</span>
        </div>
        <p className="music-note">
          No AI calls or Spotify listening analysis are used. Independent discovery and feedback are
          explicit collection edits.
        </p>
        <details>
          <summary>Spotify authorization & capability diagnostics</summary>
          <p>OAuth uses PKCE. Registered return address:</p>
          <code>https://mickeyradio.com/api/public/spotify/callback</code>
          <p>
            Browser SDK, search, private playlists and device control are implemented but require
            real account testing. A granted permission alone does not prove an endpoint is available
            to your developer app.
          </p>
          <p>Granted permissions: {data.connection.scopes.join(", ") || "None yet"}</p>
          <p>
            {data.connection.last_error
              ? "Access needs attention: reconnect Spotify."
              : "No stored credential error."}
          </p>
          <p>
            Unconfirmed playlist outcomes are never silently retried. Check Spotify before creating
            a separate playlist.
          </p>
        </details>
        <Link className="secondary-button" to="/music/$section" params={{ section: "now-playing" }}>
          Test playback devices
        </Link>
      </section>
      <section className="music-panel">
        <h2>Test Spotify catalog search</h2>
        <form
          className="music-search"
          onSubmit={(e) => {
            e.preventDefault();
            void search
              .mutateAsync({ q: query, type })
              .then(setResults)
              .catch(() => {});
          }}
        >
          <input
            aria-label="Search Spotify catalog"
            required
            minLength={2}
            maxLength={200}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, artists or albums"
          />
          <select
            aria-label="Spotify search type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="track">Tracks</option>
            <option value="artist">Artists</option>
            <option value="album">Albums</option>
          </select>
          <button
            className="primary-button"
            disabled={!data.connection.connected || search.isPending}
          >
            Search Spotify
          </button>
        </form>
        <ul className="music-track-list">
          {results.map((r) => (
            <li key={r.id}>
              <div className="grow">
                <strong>{r.name}</strong>
                <span>{r.artist}</span>
              </div>
              <a href={r.url} target="_blank" rel="noreferrer">
                Open Spotify
              </a>
            </li>
          ))}
        </ul>
        <p className="music-note">
          Catalog results are display-only and never used to infer your preferences.
        </p>
      </section>
      <section className="music-panel">
        <h2>Your data boundaries</h2>
        <p>
          Your artist/song preferences, explicit feedback and app-generated selection records are
          separate from Spotify catalog and playback data. Disconnect removes Spotify credentials
          and identifiers; existing playlists remain in Spotify.
        </p>
        <p>
          <a href="https://developer.spotify.com/policy" target="_blank" rel="noreferrer">
            Spotify Developer Policy
          </a>{" "}
          ·{" "}
          <a href="https://musicbrainz.org/doc/About/Data_License" target="_blank" rel="noreferrer">
            MusicBrainz licensing
          </a>
        </p>
      </section>
    </>
  );
}
function MixHistory({ data }: { data: MusicData }) {
  return (
    <section className="music-panel">
      <h2>Selection history</h2>
      <p>
        Recently generated mixes—not your Spotify listening history. Restore a mix by opening its
        preview and explicitly publishing it again; current exclusions are rechecked.
      </p>
      <ul className="music-track-list">
        {data.mixes.map((m) => (
          <li key={m.id}>
            <Clock size={21} />
            <div className="grow">
              <strong>{m.name}</strong>
              <span>
                {new Date(m.created_at).toLocaleString()} · {Math.round(m.duration_ms / 60000)}{" "}
                known minutes
              </span>
            </div>
            <Link
              className="secondary-button"
              to="/music/$section"
              params={{ section: "supermix" }}
              search={{ mix: m.id }}
            >
              Preview / restore
            </Link>
          </li>
        ))}
      </ul>
      {!data.mixes.length && <p>No mixes generated yet.</p>}
    </section>
  );
}

function SongEditor({
  candidate,
  onClose,
}: {
  candidate: MusicData["candidates"][number];
  onClose: () => void;
}) {
  const edit = useMusicWrite(f.editMusicCandidate);
  const [song, setSong] = useState(candidateInput.parse(candidate));
  return (
    <section className="music-panel" aria-label="Edit independent song">
      <h3>Edit {candidate.title}</h3>
      <p>These fields are explicit independent metadata. Changing them clears the Spotify match.</p>
      <form
        className="music-config"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = candidateInput.safeParse(song);
          if (!parsed.success) {
            toast.error(parsed.error.issues[0]?.message ?? "Check song details.");
            return;
          }
          edit.mutate(
            { ...parsed.data, id: candidate.id },
            {
              onSuccess: () => {
                onClose();
                toast.success(
                  "Independent song updated. Match the recording again before playing.",
                );
              },
            },
          );
        }}
      >
        <label>
          Artist
          <input
            required
            value={song.artist}
            onChange={(e) => setSong({ ...song, artist: e.target.value })}
          />
        </label>
        <label>
          Song title
          <input
            required
            value={song.title}
            onChange={(e) => setSong({ ...song, title: e.target.value })}
          />
        </label>
        <label>
          Album
          <input value={song.album} onChange={(e) => setSong({ ...song, album: e.target.value })} />
        </label>
        <label>
          Genres
          <input
            value={song.genres.join(", ")}
            onChange={(e) =>
              setSong({
                ...song,
                genres: e.target.value
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label>
          Moods
          <input
            placeholder="energetic, relaxed"
            value={song.moods.join(", ")}
            onChange={(e) =>
              setSong({
                ...song,
                moods: e.target.value
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label>
          Decade
          <input
            type="number"
            min={1900}
            max={2030}
            step={10}
            value={song.decade ?? ""}
            onChange={(e) =>
              setSong({ ...song, decade: e.target.value ? Number(e.target.value) : null })
            }
          />
        </label>
        <label>
          Independent duration (seconds)
          <input
            type="number"
            min={1}
            value={song.duration_ms ? song.duration_ms / 1000 : ""}
            onChange={(e) =>
              setSong({
                ...song,
                duration_ms: e.target.value ? Math.round(Number(e.target.value) * 1000) : null,
              })
            }
          />
        </label>
        <label>
          Explicit content
          <select
            value={
              song.explicit_content === null ? "unknown" : song.explicit_content ? "yes" : "no"
            }
            onChange={(e) =>
              setSong({
                ...song,
                explicit_content: e.target.value === "unknown" ? null : e.target.value === "yes",
              })
            }
          >
            <option value="unknown">Unknown</option>
            <option value="no">No — I confirm this is clean</option>
            <option value="yes">Yes</option>
          </select>
        </label>
        <label>
          Category
          <select
            value={song.category}
            onChange={(e) =>
              setSong({ ...song, category: e.target.value as MusicCandidate["category"] })
            }
          >
            {categories.map((c) => (
              <option value={c} key={c}>
                {categoryNames[c]}
              </option>
            ))}
          </select>
        </label>
        <div className="music-actions">
          <button className="primary-button" disabled={edit.isPending}>
            Save song changes
          </button>
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel song editing
          </button>
        </div>
      </form>
    </section>
  );
}
