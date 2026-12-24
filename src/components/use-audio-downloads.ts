import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { downloadAudio, audioDownloadVersion, expireAudioDownloads, listAudioDownloads, markDownloadPlayed, purgeAudioDownloads, type DownloadStatus } from "@/lib/audio-downloads";
import type { Episode } from "@/lib/radio";

export function useAudioDownloads(owner: string | undefined, queue: Episode[], episodes: Episode[], currentId: string | null) {
  const [statuses, setStatuses] = useState<Record<string, DownloadStatus>>({});
  const [revision, setRevision] = useState(0);
  const session = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const pending = useRef(false);
  const hadOwner = useRef(false);
  const latestOwner = useRef(owner); latestOwner.current = owner;
  const completed = useRef(new Map<string, number>());
  const pinned = useRef(new Set<string>());
  const latest = useRef({ queue, episodes, currentId }); latest.current = { queue, episodes, currentId };
  const protection = useQuery({ queryKey: ["listening-clips", "download-protection", owner], enabled: !!owner,
    queryFn: async () => {
      const result = await supabase.from("listening_clips").select("episode_id", { count: "exact" }).eq("user_id", owner!).limit(1000);
      if (result.error) throw result.error;
      return { ids: result.data.map(c => c.episode_id), complete: result.count !== null && result.data.length >= result.count };
    },
  });
  const protectionRef = useRef(protection); protectionRef.current = protection;
  useEffect(() => {
    const controller = new AbortController(); session.current = controller;
    setStatuses({}); completed.current.clear(); pinned.current.clear(); busy.current = false; pending.current = false;
    if (typeof caches !== "undefined" && (owner || hadOwner.current)) void purgeAudioDownloads(owner).catch(() => {});
    hadOwner.current = !!owner;
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener("online", refresh); window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 3600000);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("online", refresh); window.removeEventListener("focus", refresh); };
  }, [owner]);
  useEffect(() => {
    const controller = session.current;
    if (!owner || !controller || controller.signal.aborted) return;
    if (typeof caches === "undefined") { setStatuses(Object.fromEntries(queue.filter(e => e.audio).map(e => [e.id, "streaming"]))); return; }
    if (busy.current) { pending.current = true; return; }
    busy.current = true;
    void (async () => {
      try {
        const protectionState = protectionRef.current;
        const protectedIds = pinned.current;
        for (const id of protectionState.data?.ids ?? []) protectedIds.add(id);
        await expireAudioDownloads(owner, protectedIds, () => latest.current.currentId, !!protectionState.data?.complete && !protectionState.isFetching && !protectionState.isError);
        const targets = [...latest.current.queue, ...latest.current.episodes.filter(e => protectedIds.has(e.id)), ...latest.current.episodes.filter(e => e.id === latest.current.currentId)];
        const seen = new Set<string>();
        for (const episode of targets) {
          if (controller.signal.aborted) return;
          if (seen.has(episode.id) || !episode.audio || episode.sample) continue; seen.add(episode.id);
          const existing = (await listAudioDownloads(owner)).find(r => r.id === episode.id);
          const version = await audioDownloadVersion(episode);
          if (existing?.version === version && existing.expired && !protectedIds.has(episode.id) && latest.current.currentId !== episode.id) { setStatuses(s => ({ ...s, [episode.id]: "expired" })); continue; }
          if (existing?.version === version && !existing.expired) { setStatuses(s => ({ ...s, [episode.id]: "saved" })); continue; }
          setStatuses(s => ({ ...s, [episode.id]: "downloading" }));
          try {
            await downloadAudio(owner, episode, controller.signal, async (episodeId, signal) => {
              const { data } = await supabase.auth.getSession();
              signal.throwIfAborted();
              if (!data.session) throw new Error("Sign-in required.");
              return fetch(`/api/audio-download/${encodeURIComponent(episodeId)}`, { credentials: "omit", headers: { Authorization: `Bearer ${data.session.access_token}` }, signal });
            });
            const playedAt = completed.current.get(episode.id); if (playedAt !== undefined) await markDownloadPlayed(owner, episode.id, playedAt);
            if (!controller.signal.aborted) setStatuses(s => ({ ...s, [episode.id]: "saved" }));
          } catch { if (!controller.signal.aborted) setStatuses(s => ({ ...s, [episode.id]: "streaming" })); }
        }
      } catch { /* Storage failures leave normal streaming and Cloud clips untouched. */ }
      finally {
        if (controller.signal.aborted) void purgeAudioDownloads(latestOwner.current).catch(() => {});
        if (session.current === controller) { busy.current = false; if (pending.current) { pending.current = false; setRevision(n => n + 1); } }
      }
    })();
  }, [owner, queue, episodes, currentId, revision, protection.data, protection.isFetching, protection.isError]);
  const pin = useCallback((id: string) => { pinned.current.add(id); setRevision(n => n + 1); }, []);
  const played = useCallback((id: string) => {
    if (!owner) return; const now = Date.now(); completed.current.set(id, now);
    void markDownloadPlayed(owner, id, now).catch(() => {}).finally(() => setRevision(n => n + 1));
  }, [owner]);
  return { statuses, pin, played };
}