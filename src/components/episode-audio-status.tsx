import type { Episode } from "@/lib/radio";
import { audioStatusLabel } from "@/lib/worker";
export function EpisodeAudioStatus({ episode }: { episode: Episode }) {
  if (episode.sample || episode.publisher) return null;
  return <div className={`episode-audio-status audio-${episode.audioStatus ?? "ready"}`}>
    <span role="status">{audioStatusLabel(episode)}</span>
    {episode.audioError && episode.audioStatus === "failed" && <p>{episode.audioError}</p>}
  </div>;
}