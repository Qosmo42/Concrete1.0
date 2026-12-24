import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRadio } from "./radio-context";
import {
  getMusicPlayback,
  getMusicDevices,
  controlMusicPlayback,
  getMusicConnection,
  getMusicSDKToken,
  startMusicConnect,
  finishMusicConnect,
  refreshMusicRadio,
  submitMusicFeedback,
} from "@/lib/music.functions";
import { registerMusicResume, registerMusicStop } from "@/lib/music-playback-coordination";
import { z } from "zod";
import { commandInput, MUSIC_CALLBACK } from "@/lib/music";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Music2, Pause, Play, SkipForward, X, ThumbsUp, ThumbsDown, Loader2 } from "lucide-react";
type Command = z.infer<typeof commandInput>;
import { MusicBrowserPlayer, type BrowserSpotifyPlayer } from "@/lib/music-browser-player";
declare global {
  interface Window {
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume: number;
      }) => BrowserSpotifyPlayer;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}
function useMusicController() {
  const r = useRadio();
  const qc = useQueryClient();
  const [active, setActive] = useState(false);
  const [device, setDevice] = useState("");
  const [sdkStatus, setSdkStatus] = useState("Not started");
  const [mixId, setMixId] = useState<string | null>(null);
  const sdk = useRef<MusicBrowserPlayer | null>(null);
  const selectedDevice = useRef("");
  const playPending = useRef<Promise<unknown> | null>(null);
  const control = useServerFn(controlMusicPlayback);
  const read = useServerFn(getMusicPlayback);
  const devicesRead = useServerFn(getMusicDevices);
  const connectionRead = useServerFn(getMusicConnection);
  const token = useServerFn(getMusicSDKToken);
  const start = useServerFn(startMusicConnect);
  const finish = useServerFn(finishMusicConnect);
  const rebuild = useServerFn(refreshMusicRadio);
  const feedbackCall = useServerFn(submitMusicFeedback);
  const connection = useQuery({
    queryKey: ["music-connection", r.user?.id],
    queryFn: () => connectionRead(),
    enabled: !!r.user,
    staleTime: 30000,
    retry: false,
  });
  const playback = useQuery({
    queryKey: ["music-playback", r.user?.id],
    queryFn: () => read(),
    enabled: !!r.user && active && connection.data?.connected === true,
    // Check again right as the song ends so the next song's details appear immediately, and keep showing the last state meanwhile.
    refetchInterval: (q) => {
      if (!active) return false;
      const st = q.state.data?.state;
      const left = st?.is_playing && st.item ? st.item.duration_ms - (st.progress_ms ?? 0) : Infinity;
      return Math.max(1500, Math.min(10000, left + 800));
    },
    placeholderData: (prev) => prev,
    retry: false,
  });
  const art = playback.data?.state?.item?.album.images[0]?.url;
  useEffect(() => { if (art) { const img = new Image(); img.src = art; } }, [art]);
  const latest = useRef({
    active,
    connected: connection.data?.connected,
    playing: playback.data?.state?.is_playing,
    deviceId: playback.data?.state?.device?.id ?? undefined,
  });
  latest.current = {
    active,
    connected: connection.data?.connected,
    playing: playback.data?.state?.is_playing,
    deviceId: playback.data?.state?.device?.id ?? undefined,
  };
  const spokenRef = useRef(r);
  spokenRef.current = r;
  const mutation = useMutation({
    mutationFn: async (data: Command) => {
      const startsPlayback = data.command === "play" || data.command === "radio";
      if (startsPlayback) {
        spokenRef.current.pause();
        latest.current.active = true;
        setActive(true);
      }
      const request = (async () => {
        if (startsPlayback) await sdk.current?.activate();
        let destination: string | undefined = data.device_id || selectedDevice.current || undefined;
        if (startsPlayback && !destination) destination = await startBrowser();
        else if (destination) {
          const available = await devicesRead();
          if (!available.some(d => d.id === destination && !d.is_restricted)) {
            selectedDevice.current = "";
            setDevice("");
            if (startsPlayback && !data.device_id) destination = await startBrowser();
            else throw new Error("That Spotify device disconnected. Refresh devices and choose it again.");
          }
        }
        return control({
          data: { ...data, ...(destination ? { device_id: destination } : {}) },
        });
      })();
      if (startsPlayback) playPending.current = request;
      let result;
      try { result = await request; }
      finally { if (playPending.current === request) playPending.current = null; }
      if (startsPlayback) {
        setActive(true);
        if (data.mix_id) setMixId(data.mix_id);
        if ("mix_id" in result) setMixId(result.mix_id);
      }
      return result;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["music-playback"] });
      void qc.invalidateQueries({ queryKey: ["music"] });
      void qc.invalidateQueries({ queryKey: ["radio-account"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Spotify action failed."),
    retry: false,
  });
  const liveRefresh = useMutation({
    mutationFn: () => rebuild(),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["music-playback"] }); void qc.invalidateQueries({ queryKey: ["music"] }); },
    onError: () => toast.error("The live lineup needs attention; your current song has not been restarted."),
    retry: false,
  });
  useEffect(() => {
    if (active && playback.data?.radio?.should_refresh && !liveRefresh.isPending) liveRefresh.mutate();
  }, [active, playback.data?.radio?.mix_id, playback.data?.radio?.should_refresh]);
  const feedback = useMutation({
    mutationFn: (data: { id: string; action: "up" | "unlike" | "down" }) => feedbackCall({ data }),
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: ["music"] });
      void qc.invalidateQueries({ queryKey: ["music-playback"] });
      if (["needs_attention", "skip_unconfirmed"].includes(result.radio_status)) toast.info("Preference saved; Spotify delivery needs attention.");
    },
    onError: (error) => toast.error(error.message), retry: false,
  });
  async function stop() {
    // A delayed play response must finish before pause confirmation, not after spoken audio resumes.
    await playPending.current?.catch(() => {});
    if (latest.current.active) {
      await sdk.current?.pause();
      if (connection.data?.connected || connection.data?.last_error === "reconnect_required")
        await control({ data: { command: "pause" } });
    }
    latest.current.active = false;
    setActive(false);
  }
  useEffect(
    () => registerMusicStop(() => (latest.current.active ? stop() : null)),
    [connection.data?.connected, control],
  );
  useEffect(() => registerMusicResume(() => mutation.mutateAsync({ command: "radio" })), [mutation.mutateAsync]);
  useEffect(() => { if (r.lastSource === "music" && r.user) setActive(true); }, [r.lastSource, r.user?.id]);
  useEffect(() => {
    if (!r.user) {
      sdk.current?.disconnect();
      sdk.current = null;
      selectedDevice.current = "";
      setActive(false);
      setDevice("");
    }
  }, [r.user?.id]);
  useEffect(() => () => sdk.current?.disconnect(), []);
  // Coming back to the tab: if the music was on this browser but its player went silent, rebuild it and resume.
  useEffect(() => {
    let busy = false;
    const onVisible = (e?: Event) => {
      const p = sdk.current;
      if (!p?.started) return;
      if (document.hidden || e?.type === "blur") { p.markHidden(); return; }
      if (!p.markVisible() || busy || !latest.current.active || selectedDevice.current) return;
      const onDevice = latest.current.deviceId;
      if (onDevice && onDevice !== p.lastDevice) return; // playing elsewhere on purpose
      busy = true;
      void (async () => {
        try {
          if (await p.alive()) return; // still playing; rebuilding would interrupt it
          setSdkStatus("Reconnecting browser player…");
          const id = await p.restart();
          await control({ data: { command: "transfer", device_id: id, play: true } });
        } catch {
          setSdkStatus("Browser player reconnected; press Play to resume.");
        } finally {
          busy = false;
          void qc.invalidateQueries({ queryKey: ["music-playback"] });
        }
      })();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    // Clicking into another window never hides the tab, so blur/focus count as leaving and returning too.
    window.addEventListener("blur", onVisible); window.addEventListener("focus", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pageshow", onVisible); window.removeEventListener("blur", onVisible); window.removeEventListener("focus", onVisible); };
  }, [control, qc]);
  async function connect() {
    const popup = window.open("", "mickeyradio-spotify", "width=600,height=760");
    if (!popup) {
      toast.error("Allow popups to connect Spotify.");
      return;
    }
    let poll: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let listener: ((e: MessageEvent) => void) | undefined;
    try {
      const result = await start({ data: { origin: window.location.origin } });
      const completed = new Promise<void>((resolve, reject) => {
        listener = (e) => {
          if (
            e.origin !== new URL(MUSIC_CALLBACK).origin ||
            e.source !== popup ||
            e.data?.type !== "mickeyradio-spotify-return" ||
            e.data?.state !== result.state
          )
            return;
          if (e.data.success) resolve();
          else reject(new Error("Spotify permission was not granted."));
        };
        window.addEventListener("message", listener);
        poll = setInterval(() => {
          if (popup.closed) reject(new Error("Spotify connection window was closed."));
        }, 500);
        timeout = setTimeout(
          () => reject(new Error("Spotify connection expired. Try again.")),
          600000,
        );
      });
      popup.location.href = result.authorization_url;
      await completed;
      await finish({ data: { state: result.state } });
      await qc.invalidateQueries({ queryKey: ["music"] });
      await qc.invalidateQueries({ queryKey: ["music-connection"] });
      toast.success("Connected to Spotify.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Spotify connection failed.");
    } finally {
      if (listener) window.removeEventListener("message", listener);
      if (poll) clearInterval(poll);
      if (timeout) clearTimeout(timeout);
      popup.close();
    }
  }
  async function startBrowser() {
    if (!sdk.current) {
      sdk.current = new MusicBrowserPlayer(async () => {
        if (!window.Spotify) {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("Spotify browser player could not load. Try Play again.")), 15000);
            window.onSpotifyWebPlaybackSDKReady = () => { clearTimeout(timer); resolve(); };
            const script = document.createElement("script");
            script.src = "https://sdk.scdn.co/spotify-player.js";
            script.async = true;
            script.onerror = () => { clearTimeout(timer); reject(new Error("Spotify browser playback is unavailable.")); };
            document.head.appendChild(script);
          });
        }
        if (!window.Spotify) throw new Error("Browser playback is unsupported.");
        return new window.Spotify.Player({
          name: "MickeyRadio",
          getOAuthToken: cb => { void token().then(t => cb(t.access_token)).catch(() => setSdkStatus("Reconnect Spotify to renew access.")); },
          volume: 0.8,
        });
      }, () => devicesRead(), (message, id) => {
        setSdkStatus(message);
        if (!selectedDevice.current) setDevice(id);
      });
      sdk.current.onRecovered = (id) => {
        // Returning to the tab gives the browser player a fresh device; move the music back onto it.
        if (!latest.current.active || selectedDevice.current) return;
        void control({ data: { command: "transfer", device_id: id, play: true } })
          .catch(() => setSdkStatus("Browser player reconnected; press Play to resume."))
          .finally(() => void qc.invalidateQueries({ queryKey: ["music-playback"] }));
      };
      sdk.current.onTrack = (st) => {
        // Show the new song from the browser player instantly; the server read then confirms it and the feedback state.
        const t = st.track_window?.current_track;
        const key = ["music-playback", r.user?.id];
        type Data = typeof playback.data;
        qc.setQueryData<Data>(key, (prev) => {
          if (!prev?.state || !t) return prev;
          const item = { ...(prev.state.item ?? {}), id: t.id ?? prev.state.item?.id, uri: t.uri, name: t.name, duration_ms: t.duration_ms || st.duration, artists: t.artists, album: { ...(prev.state.item?.album ?? {}), name: t.album.name, images: t.album.images } };
          return { ...prev, state: { ...prev.state, is_playing: !st.paused, progress_ms: st.position, item } } as Data;
        });
        void qc.invalidateQueries({ queryKey: key });
      };
    }
    return sdk.current.start();
  }
  return {
    active,
    connection: connection.data,
    playback: playback.data,
    error: playback.error,
    loading: playback.isFetching,
    device,
    setDevice: (id: string) => { selectedDevice.current = id; setDevice(id); },
    mixId,
    sdkStatus,
    startBrowser,
    connect,
    stop,
    command: (data: Command) => mutation.mutateAsync(data),
    pending: mutation.isPending,
    feedbackPending: feedback.isPending,
    feedback: (id: string, action: "up" | "unlike" | "down") => feedback.mutateAsync({ id, action }),
    refresh: () => {
      setActive(true);
      void qc.invalidateQueries({ queryKey: ["music-playback"] });
    },
  };
}
type MusicController = ReturnType<typeof useMusicController>;
const MusicContext = createContext<MusicController | null>(null);
export function MusicProvider({ children }: { children: ReactNode }) {
  const controller = useMusicController();
  return <MusicContext.Provider value={controller}>{children}</MusicContext.Provider>;
}
export function useMusic() {
  const value = useContext(MusicContext);
  if (!value) throw new Error("Music provider is missing.");
  return value;
}
export function MusicMiniPlayer() {
  const m = useMusic();
  if (!m.active) return null;
  const item = m.playback?.state?.item;
  return (
    <div className="persistent-player music-mini" role="region" aria-label="Music mini player">
      <Music2 size={24} />
      <div className="min-w-0 grow">
        <Link to="/music/$section" params={{ section: "now-playing" }}>
          <strong>{item?.name ?? "Spotify music"}</strong>
          <span className="block text-muted-foreground">
            {item?.artists.map((a) => a.name).join(" · ") ??
              "Starting Spotify…"}
          </span>
        </Link>
      </div>
      {m.playback?.radio?.candidate_id && (
        <>
          <button aria-label="Like current music song" aria-pressed={!!m.playback.radio.liked} disabled={m.feedbackPending} onClick={() => { const was = !!m.playback!.radio.liked; void m.feedback(m.playback!.radio.candidate_id!, was ? "unlike" : "up").then(() => toast.success(was ? "Thumbs-up removed" : "Liked")).catch(() => {}); }}>{m.feedbackPending ? <Loader2 size={18} className="animate-spin" /> : <ThumbsUp size={18} fill={m.playback.radio.liked ? "currentColor" : "none"} />}</button>
          <button aria-label="Dislike current music song" disabled={m.feedbackPending} onClick={() => void m.feedback(m.playback!.radio.candidate_id!, "down").catch(() => {})}><ThumbsDown size={18} /></button>
        </>
      )}
      <button
        aria-label={m.playback?.state?.is_playing ? "Pause Spotify" : "Resume Spotify"}
        disabled={m.pending}
        onClick={() =>
          void m
            .command({ command: m.playback?.state?.is_playing ? "pause" : "radio" })
            .catch(() => {})
        }
      >
        {m.playback?.state?.is_playing ? <Pause /> : <Play />}
      </button>
      <button
        aria-label="Next Spotify track"
        disabled={m.pending}
        onClick={() => void m.command({ command: "next" }).catch(() => {})}
      >
        <SkipForward />
      </button>
      <button
        aria-label="Return to spoken audio"
        onClick={() => void m.stop().catch((e) => toast.error(e.message))}
      >
        <X />
      </button>
    </div>
  );
}
