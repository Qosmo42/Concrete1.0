import { preloadStations } from "@/lib/station-programs.functions";
import { useRouter } from "@tanstack/react-router";
import { resolveRadioOwner } from "@/lib/radio-access";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { stationFor, type Episode } from "@/lib/radio";
import { useServerFn } from "@tanstack/react-start";
import { enqueueWorkerEpisode } from "@/lib/worker.functions";
import { saveListeningClip } from "@/lib/listening-clips.functions";
import { curatePodcastEpisode } from "@/lib/podcast-player.functions";
import { useAudioDownloads } from "./use-audio-downloads";
import { localAudioUrl, type DownloadStatus } from "@/lib/audio-downloads";
import { prependProgram } from "@/lib/listening-queue";
import { playbackSaveLane, sourcePosition } from "@/lib/playback-handoff";
import { usesPodcastSpeed } from "@/lib/playback-speed";
import { playChapterWalkBook, rememberChapterWalkBook } from "@/lib/chapter-walk.functions";
import { adjacentBookChapter, type ChapterWalkBookInput, type ChapterWalkBookSession } from "@/lib/chapter-walk-book";
import { resumeLastListening, beforeSpokenPlayback } from "@/lib/music-playback-coordination";

type Progress = Record<string, number>;
type RadioState = {
  episodes: Episode[];
  user: User | null;
  current: Episode | null;
  playing: boolean;
  position: number;
  duration: number;
  queue: Episode[];
  downloads: Record<string, DownloadStatus>;
  speed: number;
  volume: number;
  progress: Progress;
  saved: string[];
  theme: string;
  ready: boolean;
  lastSource: "episodes" | "music" | null;
  lastSourceAt: string | null;
  resume: () => void;
  play: (e: Episode) => void;
  playAt: (e: Episode, position: number, end?: number) => void;
  clip: () => void;
  clipping: boolean;
  canClip: boolean;
  addToQueue: (e: Episode) => void;
  toggle: () => void;
  pause: () => void;
  seek: (n: number) => void;
  next: () => void;
  previous: () => void;
  setSpeed: (n: number) => void;
  podcastSpeed: number;
  recent: Episode[];
  otherSpeed: number;
  setPodcastSpeed: (n: number) => void;
  setOtherSpeed: (n: number) => void;
  setVolume: (n: number) => void;
  setQueue: (e: Episode[]) => void;
  markListened: (e: Episode) => void;
  prependQueue: (e: Episode[]) => void;
  acceptQueue: (e: Episode[]) => void;
  save: (id: string) => void;
  setTheme: (s: string) => void;
  signOut: () => Promise<void>;
  refresh: () => void;
  waitingForAudio: string | null;
  cancelWaiting: () => void;
  remakeAudio: (e: Episode) => void;
  bookSession: ChapterWalkBookSession | null;
  bookLoading: boolean;
  bookError: string | null;
  startBook: (input: ChapterWalkBookInput) => void;
  cancelBookLoading: () => void;
};
const RadioContext = createContext<RadioState | null>(null);
export function useRadio() {
  const state = useContext(RadioContext);
  if (!state) throw new Error("Radio provider missing");
  return state;
}
export function RadioProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [lastSource, setLastSource] = useState<"episodes" | "music" | null>(null);
  const [lastSourceAt, setLastSourceAt] = useState<string | null>(null);
  const lastSourceRef = useRef<string | null>(null);
  const [current, setCurrent] = useState<Episode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loadedAudioId, setLoadedAudioId] = useState<string | null>(null);
  const [queue, setQueueState] = useState<Episode[]>([]);
  const [otherSpeed, setSpeedState] = useState(1);
  const [podcastSpeed, setPodcastSpeedState] = useState(1);
  const [volume, setVolumeState] = useState(0.8);
  const [progress, setProgress] = useState<Progress>({});
  const [saved, setSaved] = useState<string[]>([]);
  const [theme, setThemeState] = useState("dark");
  const [waitingForAudio, setWaitingForAudio] = useState<string | null>(null);
  const [bookSession, setBookSession] = useState<ChapterWalkBookSession | null>(null);
  const [bookLoading, setBookLoading] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const bookRef = useRef<ChapterWalkBookSession | null>(null);
  const bookRequest = useRef(0);
  const bookBusy = useRef(false);
  const bookStart = useServerFn(playChapterWalkBook);
  const bookRemember = useServerFn(rememberChapterWalkBook);
  function clearBook() {
    bookRequest.current++; bookRef.current = null; bookBusy.current = false; setBookSession(null); setBookLoading(false); setBookError(null);
  }
  async function loadBook(input: ChapterWalkBookInput, continuing = false) {
    if (!user) return;
    if (!continuing) clearBook();
    const request = ++bookRequest.current;
    void persist(); audio.current?.pause(); setPlaying(false); stateRef.current.playing = false;
    bookBusy.current = true; setBookLoading(true); setBookError(null);
    try {
      const result = await bookStart({ data: input });
      await beforeSpokenPlayback();
      if (request !== bookRequest.current || stateRef.current.user?.id !== user.id) return;
      if (!result.ok) { setBookError(result.message); toast.error(result.message); return; }
      playAt(result.episode, 0);
      bookRef.current = result.session; setBookSession(result.session);
      // Only an accepted start changes the bookmark; a cancelled preload cannot move it.
      void bookRemember({ data: { slug: result.session.slug, chapter: result.session.chapter, mode: result.session.mode } })
        .then(() => { void queryClient.invalidateQueries({ queryKey: ["chapter-walk-book-positions"] }); })
        .catch(() => { toast.error("Your chapter could not be remembered. Try Continue again when connected."); });
      void queryClient.invalidateQueries({ queryKey: ["radio-account"] });
    } catch (error) {
      if (request !== bookRequest.current) return;
      const message = error instanceof Error ? error.message : "This chapter could not be loaded. Nothing was skipped.";
      setBookError(message); toast.error(message);
    } finally { if (request === bookRequest.current) { bookBusy.current = false; setBookLoading(false); } }
  }
  const enqueue = useServerFn(enqueueWorkerEpisode);
  const workerMutation = useMutation({ mutationFn: enqueue, retry: false,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["radio-account"] }); },
    onError: () => { setWaitingForAudio(null); toast.error("Your episode could not be queued for your home PC."); },
  });
  const audio = useRef<HTMLAudioElement | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const seekAssignedAt = useRef(0);
  const loadedSource = useRef<string | null>(null);
  const previewEnd = useRef<number | null>(null);
  const previewMode = useRef(false);
  const pendingClip = useRef<{ id: string; episodeId: string; position: number } | null>(null);
  const saveClip = useServerFn(saveListeningClip);
  const preload = useServerFn(preloadStations);
  const preloaded = useRef(false);
  const clipMutation = useMutation({ mutationFn: saveClip, retry: false,
    onSuccess: ({ position }) => { pendingClip.current = null; void queryClient.invalidateQueries({ queryKey: ["listening-clips"] }); toast.success(`Clipped at ${Math.floor(position / 60)}:${String(Math.floor(position % 60)).padStart(2, "0")}. Find it in Clips.`); },
    onError: () => toast.error("Clip could not be saved. Tap Clip again to retry this same moment."),
  });
  const curate = useServerFn(curatePodcastEpisode);
  const queueMutation = useMutation({ mutationFn: async (episode: Episode) => { await curate({ data: { id: episode.id, action: "queued" } }); return episode; },
    onSuccess: episode => { const q = stateRef.current.queue; if (!q.some(e => e.id === episode.id)) { const next = [...q, episode]; setQueueState(next); stateRef.current.queue = next; ownsPlayback.current = true; void persist(true, true); } void queryClient.invalidateQueries({ queryKey: ["podcast-inbox"] }); void queryClient.invalidateQueries({ queryKey: ["radio-account"] }); toast.success("Added to your queue"); },
    onError: () => toast.error("This podcast could not be queued. Try again."),
  });
  const lastSaved = useRef(0);
  const writer = useRef<string | null>(null);
  const ownsPlayback = useRef(false);
  const saveLane = useRef(playbackSaveLane());
  const sharedUpdatedAt = useRef<string | null>(null);
  const handoffEpoch = useRef(0);
  const stateRef = useRef({ current, position, queue, user, playing });
  stateRef.current = { current, position, queue, user, playing };
  useEffect(() => {
    let active = true;
    resolveRadioOwner().then((owner) => {
      if (active) {
        setUser(owner);
        setReady(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) {
        // Supabase re-announces SIGNED_IN whenever the tab regains focus; the same account must not reset playback.
        if (event !== "SIGNED_OUT" && session?.user?.id && session.user.id === stateRef.current.user?.id) return;
        setUser(null);
        if (event !== "SIGNED_OUT") void resolveRadioOwner().then(owner => { setUser(owner); void router.invalidate(); });
        else void router.invalidate();
        if (event === "SIGNED_OUT") {
          clearBook();
          queryClient.clear();
          setProgress({});
          setSaved([]);
          setCurrent(null);
          lastSourceRef.current = null; setLastSource(null); setLastSourceAt(null);
          setLoadedAudioId(null); pendingClip.current = null; pendingSeek.current = null; previewEnd.current = null; previewMode.current = false;
          setWaitingForAudio(null);
          setQueueState([]);
          ownsPlayback.current = false; writer.current = null; sharedUpdatedAt.current = null; handoffEpoch.current++;
          audio.current?.pause();
        } else queryClient.invalidateQueries();
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient, router]);
  const data = useQuery({
    queryKey: ["radio-account", user?.id],
    enabled: !!user,
    refetchInterval: (query) => waitingForAudio || query.state.data?.episodes.some(e => e.audioStatus === "waiting" || e.audioStatus === "making") ? 5000 : false,
    queryFn: async () => {
      const preload = await supabase.rpc("worker_preload");
      if (preload.error) throw preload.error;
      const [profile, episodes, history, savedRows, state, jobs] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user!.id).single(),
        supabase.from("episodes").select("*").eq("is_sample", false).order("created_at", { ascending: false }).limit(500),
        supabase.from("playback_progress").select("*"),
        supabase.from("saved_episodes").select("episode_id"),
        supabase.from("listening_states").select("*").eq("user_id", user!.id).maybeSingle(),
        supabase.from("audio_jobs").select("episode_id,priority,queued_at,state,created_at").order("created_at", { ascending: false }).limit(200),
      ]);
      for (const result of [profile, episodes, history, savedRows, state, jobs])
        if (result.error) throw result.error;
      const referenced = [...new Set([...(state.data?.queue_ids ?? []).slice(0, 500), ...(state.data?.episode_id ? [state.data.episode_id] : [])])].filter(id => !(episodes.data ?? []).some(e => e.id === id));
      if (referenced.length) {
        const extra = await supabase.from("episodes").select("*").eq("user_id", user!.id).in("id", referenced);
        if (extra.error) throw extra.error;
        episodes.data = [...(episodes.data ?? []), ...extra.data];
      }
      const paths = (episodes.data ?? []).flatMap(e => e.audio_path ? [e.audio_path] : []);
      const signed = paths.length ? await supabase.storage.from("radio-audio").createSignedUrls(paths, 3600) : null;
      if (signed?.error) throw signed.error;
      const mapped: Episode[] = await Promise.all(
        (episodes.data ?? []).map(async (e) => {
          let url: null | string = e.audio_url;
          if (e.audio_path) {
            url = signed?.data?.find(s => s.path === e.audio_path)?.signedUrl ?? null;
          }
          return {
            id: e.id,
            stationId: e.station_id,
            title: e.title,
            description: e.description,
            duration: e.duration_seconds,
            audio: url,
            audioVersion: e.audio_path ?? e.audio_url ?? "",
            transcript: e.transcript,
            sample: e.is_sample,
            inboxState: e.inbox_state,
            createdAt: e.created_at,
            ...(e.published_at ? { publishedAt: e.published_at } : {}),
            audioStatus: e.audio_status === "waiting" || e.audio_status === "making" || e.audio_status === "failed" ? e.audio_status : "ready",
            scriptFinal: e.script_final,
            ...(e.audio_error ? { audioError: e.audio_error } : {}),
            ...(() => {
              const j = jobs.data?.find(j => j.episode_id === e.id);
              return j ? { jobPriority: j.priority === "now" ? "now" as const : "preload" as const, jobQueuedAt: j.queued_at } : {};
            })(),
            ...(e.publisher ? { publisher: e.publisher } : {}),
            ...(e.artwork_url ? { artwork: e.artwork_url } : {}),
            ...(e.source_url ? { sourceUrl: e.source_url } : {}),
            privacy:
              e.privacy === "general"
                ? "general"
                : e.privacy === "confidential"
                  ? "confidential"
                  : "personal",
          };
        }),
      );
      return {
        profile: profile.data,
        episodes: mapped,
        progress: history.data ?? [],
        saved: savedRows.data ?? [],
        state: state.data,
      };
    },
  });
  const episodes = data.data?.episodes ?? [];
  const episodesRef = useRef(episodes); episodesRef.current = episodes;
  const downloads = useAudioDownloads(user?.id, queue, episodes, current?.id ?? null);
  useEffect(() => {
    if (!data.data) return;
    const all = data.data.episodes;
    setQueueState(q => q.map(e => all.find(x => x.id === e.id) ?? e));
    if (waitingForAudio) {
      const finished = all.find(e => e.id === waitingForAudio);
      if (finished?.audioStatus === "failed") {
        setWaitingForAudio(null);
        toast.error("Your home PC could not make this audio. See the episode for the last error.");
      } else if (finished?.audio && finished.audioStatus === "ready") {
        setWaitingForAudio(null);
        play(finished);
      }
    }
  }, [data.data]);
  useEffect(() => {
    const d = data.data;
    if (!d) return;
    if (!preloaded.current) { preloaded.current = true; void preload().then(r => { if (r.filled.length) void queryClient.invalidateQueries({ queryKey: ["radio-account"] }); }).catch(() => {}); }
    setProgress(
      Object.fromEntries(d.progress.map((p) => [p.episode_id, Number(p.position_seconds)])),
    );
    setSaved(d.saved.map((s) => s.episode_id));
    if (d.profile) {
      setSpeedState(Number(d.profile.playback_speed));
      setPodcastSpeedState(Number(d.profile.podcast_playback_speed));
      setThemeState(d.profile.theme);
    }
    if (d.state) applySharedState(d.state, Number(d.progress.find(p => p.episode_id === d.state?.episode_id)?.position_seconds ?? 0), d.episodes);
  }, [data.data]);
  function applySharedState(shared: { episode_id: string | null; queue_ids: string[]; updated_at: string; playback_writer: string | null; last_source: string | null; last_source_at: string | null }, at: number, all: Episode[]) {
    if (shared.updated_at === sharedUpdatedAt.current) return;
    sharedUpdatedAt.current = shared.updated_at;
    lastSourceRef.current = shared.last_source;
    setLastSource(shared.last_source === "music" ? "music" : shared.last_source === "episodes" ? "episodes" : null);
    setLastSourceAt(shared.last_source_at);
    const nextQueue = shared.queue_ids.flatMap(id => { const item = all.find(e => e.id === id); return item ? [item] : []; });
    setQueueState(nextQueue); stateRef.current.queue = nextQueue;
    // A drive queue update keeps the current writer: refresh its queue without stopping audio.
    if (shared.playback_writer === writer.current && ownsPlayback.current) return;
    ownsPlayback.current = false; handoffEpoch.current++;
    clearBook();
    audio.current?.pause(); setPlaying(false); stateRef.current.playing = false;
    const restored = all.find(e => e.id === shared.episode_id) ?? null;
    setQueueState(nextQueue); stateRef.current.queue = nextQueue;
    setCurrent(restored); stateRef.current.current = restored;
    const position = sourcePosition(at);
    setPosition(position); stateRef.current.position = position;
    setDuration(restored?.duration ?? 0);
    if (restored) setProgress(p => ({ ...p, [restored.id]: position }));
    if (restored && loadedAudioId === restored.id && audio.current?.readyState) audio.current.currentTime = position;
    else pendingSeek.current = position;
    previewEnd.current = null; previewMode.current = false;
  }
  const applySharedRef = useRef(applySharedState); applySharedRef.current = applySharedState;
  useEffect(() => {
    if (!user) return;
    let disposed = false, timer: ReturnType<typeof setTimeout> | undefined;
    async function refreshShared() {
      const state = await supabase.from("listening_states").select("*").eq("user_id", user!.id).maybeSingle();
      if (disposed || state.error || !state.data || state.data.updated_at === sharedUpdatedAt.current) return;
      const all = episodesRef.current;
      if ([...state.data.queue_ids, ...(state.data.episode_id ? [state.data.episode_id] : [])].some(id => !all.some(e => e.id === id))) {
        if (state.data.playback_writer !== writer.current || !ownsPlayback.current) { ownsPlayback.current = false; handoffEpoch.current++; audio.current?.pause(); }
        void queryClient.invalidateQueries({ queryKey: ["radio-account", user!.id] }); return;
      }
      const ids = [...new Set([...all.map(e => e.id), ...state.data.queue_ids, ...(state.data.episode_id ? [state.data.episode_id] : [])])];
      const progress = ids.length ? await supabase.from("playback_progress").select("episode_id,position_seconds").eq("user_id", user!.id).in("episode_id", ids) : null;
      if (!disposed && !progress?.error) {
        setProgress(p => ({ ...p, ...Object.fromEntries((progress?.data ?? []).map(row => [row.episode_id, Number(row.position_seconds)])) }));
        applySharedRef.current(state.data, Number(progress?.data?.find(p => p.episode_id === state.data?.episode_id)?.position_seconds ?? 0), all);
      }
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(() => void refreshShared(), 100); };
    let subscribed = false;
    const channel = supabase.channel(`playback:${user.id}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, schedule)
      .subscribe(status => { if (status === "SUBSCRIBED") { if (subscribed) schedule(); subscribed = true; } });
    const visibility = () => { if (document.visibilityState === "hidden") void persist(); else schedule(); };
    const leaving = () => { void persist(); };
    window.addEventListener("focus", schedule); window.addEventListener("online", schedule); window.addEventListener("pagehide", leaving);
    document.addEventListener("visibilitychange", visibility);
    void refreshShared();
    return () => { disposed = true; clearTimeout(timer); void supabase.removeChannel(channel); window.removeEventListener("focus", schedule); window.removeEventListener("online", schedule); window.removeEventListener("pagehide", leaving); document.removeEventListener("visibilitychange", visibility); };
  }, [user?.id]);
  useEffect(() => {
    document.documentElement.dataset["theme"] = theme;
  }, [theme]);
  async function persist(takeover = false, queueChanged = false) {
    const s = stateRef.current;
    if (!s.user || (!takeover && !ownsPlayback.current)) return;
    writer.current ??= crypto.randomUUID();
    const at = sourcePosition(s.current?.id === loadedAudioId ? audio.current?.currentTime ?? s.position : s.position);
    const epoch = handoffEpoch.current;
    // Generated RPC types omit nullable SQL arguments; null explicitly clears the current track.
    const input = { p_writer: writer.current, p_episode: (s.current?.id ?? null) as unknown as string, p_position: at, p_completed: !!s.current && s.current.duration > 0 && at >= s.current.duration * 0.95, ...(queueChanged ? { p_queue: s.queue.map(e => e.id) } : {}), p_takeover: takeover, p_playing: s.playing };
    const result = await saveLane.current(async () => {
      if (epoch !== handoffEpoch.current || stateRef.current.user?.id !== s.user?.id) return null;
      return supabase.rpc("playback_save_state", input);
    });
    if (!result) return;
    if (result.error) toast.error("Listening progress could not be saved.");
    else if (!result.data) {
      ownsPlayback.current = false; handoffEpoch.current++; audio.current?.pause(); setPlaying(false);
      void queryClient.invalidateQueries({ queryKey: ["radio-account"] });
    } else if (queueChanged) void queryClient.invalidateQueries({ queryKey: ["podcast-inbox"] });
  }
  const speed = usesPodcastSpeed(current) ? podcastSpeed : otherSpeed;
  useEffect(() => {
    if (!audio.current) return;
    audio.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    if (!audio.current) return;
    if (!user || !current?.audio) { audio.current.pause(); audio.current.removeAttribute("src"); return; }
    let cancelled = false; let objectUrl: string | null = null;
    const owner = user.id, episode = current;
    void (async () => {
      const local = typeof caches !== "undefined" ? await localAudioUrl(owner, episode).catch(() => null) : null;
      if (cancelled || stateRef.current.user?.id !== owner || stateRef.current.current?.id !== episode.id) { if (local) URL.revokeObjectURL(local); return; }
      objectUrl = local;
      if (!audio.current) return;
      loadedSource.current = null;
      audio.current.src = local ?? episode.audio!;
      audio.current.load();
      if (stateRef.current.playing) audio.current.play().catch(() => {
        if (!cancelled) { setPlaying(false); toast.error("Audio could not start. Try Play again."); }
      });
    })();
    if ("mediaSession" in navigator) {
      const station = stationFor(current.stationId);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.publisher ?? station.name,
        album: "MickeyRadio",
        artwork: [{ src: current.artwork ?? station.art, sizes: "512x512", type: "image/webp" }],
      });
      navigator.mediaSession.setActionHandler("play", () => {
        if (!stateRef.current.playing) toggle();
      });
      navigator.mediaSession.setActionHandler("pause", () => audio.current?.pause());
      navigator.mediaSession.setActionHandler("seekbackward", () =>
        seek((audio.current?.currentTime ?? 0) - 15),
      );
      navigator.mediaSession.setActionHandler("seekforward", () =>
        seek((audio.current?.currentTime ?? 0) + 30),
      );
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        if (advanceBook(1)) return;
        const s = stateRef.current;
        const i = s.queue.findIndex((e) => e.id === s.current?.id);
        const target = s.queue[i + 1];
        if (target) play(target);
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        if (advanceBook(-1)) return;
        const s = stateRef.current;
        const i = s.queue.findIndex((e) => e.id === s.current?.id);
        const target = s.queue[i - 1];
        if (target) play(target);
        else seek(0);
      });
    }
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [current?.id, current?.audioVersion ?? current?.audio, user?.id]);
  function play(e: Episode) {
    const pending = beforeSpokenPlayback();
    if (pending) { void pending.then(() => playEpisode(e)).catch(() => toast.error("Pause Spotify before starting spoken audio.")); return; }
    playEpisode(e);
  }
  function pause() {
    bookRequest.current++; bookBusy.current = false; setBookLoading(false);
    setWaitingForAudio(null);
    audio.current?.pause(); setPlaying(false); stateRef.current.playing = false;
    void persist();
  }
  function playEpisode(e: Episode) {
    clearBook();
    pendingSeek.current = null; previewEnd.current = null; previewMode.current = false;
    if (!e.audio) {
      if (!user || !e.scriptFinal || !e.transcript || e.sample || e.publisher) {
        toast.info("Sign in and finalize this episode's script before making audio.");
        return;
      }
      void persist();
      audio.current?.pause();
      setCurrent(e);
      setPosition(0);
      stateRef.current.current = e; stateRef.current.position = 0; ownsPlayback.current = true;
      void persist(true);
      setDuration(0);
      setWaitingForAudio(e.id);
      workerMutation.mutate({ data: { episodeId: e.id, priority: "now", remake: false } });
      return;
    }
    setWaitingForAudio(null);
    void persist();
    if (current?.id === e.id && current.audio) {
      ownsPlayback.current = true; void persist(true);
      audio.current
        ?.play()
        .then(() => setPlaying(true))
        .catch(() => toast.error("Audio could not start."));
      return;
    }
    // A finished (or nearly finished) episode starts over instead of ending instantly.
    const saved = progress[e.id] ?? 0;
    const start = e.duration > 0 && saved >= e.duration - 3 ? 0 : saved;
    pendingSeek.current = start;
    setPosition(start);
    setLoadedAudioId(null);
    setCurrent(e);
    stateRef.current.current = e; stateRef.current.position = start; ownsPlayback.current = true;
    void persist(true);
    setDuration(e.duration);
    lastSaved.current = 0;
    setPlaying(true);
  }
  function resume() {
    void resumeLastListening(lastSourceRef.current, () => {
      if (stateRef.current.playing) return;
      if (!stateRef.current.current && stateRef.current.queue[0]) play(stateRef.current.queue[0]);
      else toggleEpisodes();
    }).catch(() => toast.error("Music could not resume. Try My Supermix again."));
  }
  function toggle() {
    if (!stateRef.current.playing && lastSourceRef.current === "music") { resume(); return; }
    toggleEpisodes();
  }
  function toggleEpisodes() {
    if (!stateRef.current.playing) {
      const pending = beforeSpokenPlayback();
      if (pending) { void pending.then(toggleSpoken).catch(() => toast.error("Pause Spotify before starting spoken audio.")); return; }
    }
    toggleSpoken();
  }
  function toggleSpoken() {
    if (bookBusy.current) { clearBook(); audio.current?.pause(); setPlaying(false); stateRef.current.playing = false; return; }
    if (!current) {
      const first = episodes.find((e) => e.audio);
      if (first) play(first);
      return;
    }
    if (!current.audio) { play(current); return; }
    if (playing) {
      setPlaying(false); stateRef.current.playing = false;
      audio.current?.pause();
      void persist();
    } else { ownsPlayback.current = true; void persist(true); if (previewEnd.current === null) previewMode.current = false; audio.current?.play().catch(() => toast.error("Audio could not start.")); }
  }
  function seek(n: number) {
    previewEnd.current = null; previewMode.current = false;
    const value = Math.min(duration || current?.duration || 0, Math.max(0, n));
    if (audio.current) audio.current.currentTime = value;
    setPosition(value);
    stateRef.current.position = value; ownsPlayback.current = true;
    void persist(true);
  }
  function playAt(e: Episode, position: number, end?: number) {
    const pending = beforeSpokenPlayback();
    if (pending) { void pending.then(() => playAtReady(e, position, end)).catch(() => toast.error("Pause Spotify before starting spoken audio.")); return; }
    playAtReady(e, position, end);
  }
  function playAtReady(e: Episode, position: number, end?: number) {
    if (!e.audio) { toast.error("This clipped audio is not available."); return; }
    playEpisode(e);
    const n = Math.max(0, position);
    if (current?.id === e.id && audio.current && audio.current.readyState >= 1) {
      audio.current.currentTime = n; setPosition(n); stateRef.current.position = n;
    } else { pendingSeek.current = n; setPosition(n); stateRef.current.position = n; }
    void persist(true);
    previewEnd.current = end ?? null;
    previewMode.current = end !== undefined;
  }
  function clip() {
    if (!current?.audio || current.id !== loadedAudioId || !user || clipMutation.isPending) return;
    pendingClip.current ??= { id: crypto.randomUUID(), episodeId: current.id, position: Math.round((audio.current?.currentTime ?? position) * 1000) / 1000 };
    downloads.pin(pendingClip.current.episodeId);
    clipMutation.mutate({ data: pendingClip.current });
  }
  function next() {
    if (advanceBook(1)) return;
    const idx = queue.findIndex((e) => e.id === current?.id);
    const target = queue[idx + 1];
    if (target) play(target);
    else {
      audio.current?.pause();
      setPlaying(false);
    }
  }
  function previous() {
    if (advanceBook(-1)) return;
    const idx = queue.findIndex((e) => e.id === current?.id);
    const target = queue[idx - 1];
    if (target) play(target);
    else seek(0);
  }
  function advanceBook(direction: 1 | -1) {
    const session = bookRef.current;
    if (!session || session.episodeId !== stateRef.current.current?.id) return false;
    if (bookBusy.current) return true;
    const chapter = adjacentBookChapter(session, direction);
    if (chapter !== null) void loadBook({ slug: session.slug, mode: session.mode, chapter }, true);
    else if (direction === -1 && stateRef.current.current) {
      playAt(stateRef.current.current, 0); bookRef.current = session; setBookSession(session);
    } else { audio.current?.pause(); setPlaying(false); stateRef.current.playing = false; toast.success(`Finished ${session.name}.`); }
    return true;
  }
  const savedMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error("Sign in to keep saved episodes across devices.");
      const exists = saved.includes(id);
      const result = exists
        ? await supabase.from("saved_episodes").delete().eq("user_id", user.id).eq("episode_id", id)
        : await supabase.from("saved_episodes").insert({ user_id: user.id, episode_id: id });
      if (result.error) throw result.error;
      return { id, exists };
    },
    onSuccess: ({ id, exists }) => {
      setSaved((v) => (exists ? v.filter((s) => s !== id) : [...v, id]));
      toast.success(exists ? "Removed from your library" : "Saved to your library");
    },
    onError: (e) => toast.error(e.message),
  });
  async function updatePreference(values: { theme?: string; playback_speed?: number; podcast_playback_speed?: number }) {
    if (!user) return;
    const { error } = await supabase.from("profiles").update(values).eq("id", user.id);
    if (error) toast.error("Your preference could not be saved.");
  }
  const value: RadioState = {
    episodes,
    user,
    current,
    playing,
    position,
    duration,
    queue,
    downloads: downloads.statuses,
    speed,
    volume,
    progress,
    saved,
    theme,
    ready,
    lastSource,
    lastSourceAt,
    resume,
    play,
    playAt,
    clip,
    clipping: clipMutation.isPending,
    canClip: !!current?.audio && loadedAudioId === current.id,
    addToQueue: e => { if (e.publisher) queueMutation.mutate(e); else { const q = [...stateRef.current.queue.filter(x => x.id !== e.id), e]; setQueueState(q); stateRef.current.queue = q; ownsPlayback.current = true; void persist(true, true); } },
    toggle,
    pause,
    seek,
    next,
    previous,
    setSpeed: (n) => {
      if (usesPodcastSpeed(current)) { setPodcastSpeedState(n); void updatePreference({ podcast_playback_speed: n }); }
      else { setSpeedState(n); void updatePreference({ playback_speed: n }); }
    },
    podcastSpeed,
    recent: (data.data?.progress ?? []).filter(p => p.completed).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(p => episodes.find(e => e.id === p.episode_id)).filter((e): e is Episode => !!e && !queue.some(q => q.id === e.id)).slice(0, 20),
    otherSpeed,
    setPodcastSpeed: (n) => { setPodcastSpeedState(n); void updatePreference({ podcast_playback_speed: n }); },
    setOtherSpeed: (n) => { setSpeedState(n); void updatePreference({ playback_speed: n }); },
    setVolume: setVolumeState,
    acceptQueue: (items) => {
      const next = items.map(e => episodesRef.current.find(existing => existing.id === e.id) ?? e);
      setQueueState(next); stateRef.current.queue = next;
    },
    markListened: async (e) => {
      const u = stateRef.current.user;
      if (!u) return;
      const saved = await supabase.from("playback_progress").upsert({ user_id: u.id, episode_id: e.id, position_seconds: e.duration > 0 ? e.duration : 0, completed: true, updated_at: new Date().toISOString() }, { onConflict: "user_id,episode_id" });
      if (saved.error) { toast.error("Could not mark this as listened."); return; }
      downloads.played(e.id);
      const next = stateRef.current.queue.filter(x => x.id !== e.id);
      setQueueState(next); stateRef.current.queue = next;
      ownsPlayback.current = true; void persist(true, true);
      void queryClient.invalidateQueries({ queryKey: ["radio-account"] });
      toast.success("Marked as listened");
    },
    setQueue: (e) => {
      setQueueState(e);
      stateRef.current.queue = e;
      ownsPlayback.current = true; void persist(true, true);
    },
    prependQueue: (episodes) => {
      const next = prependProgram(stateRef.current.queue, episodes);
      setQueueState(next);
      stateRef.current.queue = next;
      ownsPlayback.current = true; void persist(true, true);
    },
    save: (id) => savedMutation.mutate(id),
    setTheme: (s) => {
      setThemeState(s);
      void updatePreference({ theme: s });
    },
    signOut: async () => {
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      await router.navigate({ to: "/auth", replace: true });
    },
    refresh: () => void queryClient.invalidateQueries({ queryKey: ["radio-account"] }),
    waitingForAudio,
    cancelWaiting: () => setWaitingForAudio(null),
    remakeAudio: e => workerMutation.mutate({ data: { episodeId: e.id, priority: "preload", remake: true } }),
    bookSession, bookLoading, bookError,
    startBook: input => { void loadBook(input); },
    cancelBookLoading: clearBook,
  };
  return (
    <RadioContext.Provider value={value}>
      {children}
      <audio
        ref={audio}
        preload="metadata"
        onLoadedMetadata={() => {
          if (audio.current) {
            const actualDuration = audio.current.duration;
            setLoadedAudioId(current?.id ?? null);
            setDuration(Number.isFinite(actualDuration) ? actualDuration : current?.duration ?? 0);
            if (current?.publisher && user && Number.isFinite(actualDuration) && actualDuration > 0 && Math.abs(actualDuration - current.duration) >= 1) {
              const seconds = Math.round(actualDuration);
              void supabase.from("episodes").update({ duration_seconds: seconds }).eq("id", current.id).eq("user_id", user.id).then(result => {
                if (!result.error) { setQueueState(q => q.map(e => e.id === current.id ? { ...e, duration: seconds } : e)); void queryClient.invalidateQueries({ queryKey: ["radio-account"] }); }
              });
            }
            audio.current.currentTime = pendingSeek.current ?? stateRef.current.position;
            seekAssignedAt.current = performance.now();
            loadedSource.current = stateRef.current.current?.id ?? null;
            audio.current.playbackRate = speed;
            audio.current.volume = volume;
          }
        }}
        onSeeked={() => {
          if (audio.current && pendingSeek.current !== null) {
            // A playing audio clock can move before seeked is delivered; do not report that as a failed seek.
            const elapsed = audio.current.paused ? 0 : Math.max(0, performance.now() - seekAssignedAt.current) / 1000 * audio.current.playbackRate;
            if (Math.abs(audio.current.currentTime - pendingSeek.current) > elapsed + 0.05) toast.error("This recording could not resume at the saved position.");
            pendingSeek.current = null;
          }
        }}
        onPlay={() => { setPlaying(true); stateRef.current.playing = true; lastSourceRef.current = "episodes"; setLastSource("episodes"); ownsPlayback.current = true; void persist(true); }}
        onPause={() => {
          setPlaying(false);
          stateRef.current.playing = false;
          void persist();
        }}
        onTimeUpdate={() => {
          // Loading a new source emits a zero-position event before metadata.
          // It must not erase a restored handoff seek or the previous track's progress.
          if (loadedSource.current !== stateRef.current.current?.id || pendingSeek.current !== null) return;
          const n = audio.current?.currentTime ?? 0;
          if (previewEnd.current !== null && n >= previewEnd.current) { previewEnd.current = null; audio.current?.pause(); }
          setPosition(n);
          stateRef.current.position = n;
          if (current) setProgress((v) => ({ ...v, [current.id]: n }));
          if (ownsPlayback.current && (n - lastSaved.current >= 5 || n < lastSaved.current)) {
            lastSaved.current = n;
            void persist();
          }
        }}
        onEnded={() => {
          void persist();
          if (previewMode.current) { previewEnd.current = null; setPlaying(false); return; }
          if (!current) return;
          downloads.played(current.id);
          const ended = current;
          const idx = queue.findIndex((e) => e.id === ended.id);
          const target = idx >= 0 ? queue[idx + 1] : undefined;
          // Completion may remove a recording explicitly queued earlier; a book never adds or replaces items.
          if (idx >= 0) {
            const remaining = queue.filter((e) => e.id !== ended.id);
            setQueueState(remaining); stateRef.current.queue = remaining;
            void persist(false, true);
          }
          void queryClient.invalidateQueries({ queryKey: ["radio-account"] });
          if (advanceBook(1)) return;
          if (target) play(target); else { audio.current?.pause(); setPlaying(false); }
        }}
        onError={() => {
          if (current?.audio) {
            setPlaying(false);
            if (bookRef.current) setBookError(`${bookRef.current.name} ${bookRef.current.chapter}: this recording could not be played. Nothing was skipped.`);
            toast.error("This audio is unavailable. Try again or refresh your library.");
          }
        }}
      />
    </RadioContext.Provider>
  );
}
