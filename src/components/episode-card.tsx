import { Play, Bookmark, Plus, Headphones } from "lucide-react";
import { useRadio } from "./radio-context";
import { stationFor, timeLabel, type Episode } from "@/lib/radio";
import { ContentFeedback } from "./content-feedback";
import { EpisodeAudioStatus } from "./episode-audio-status";
export function EpisodeCard({ episode, compact = false }: { episode: Episode; compact?: boolean }) {
  const r = useRadio();
  const station = stationFor(episode.stationId);
  return (
    <article className={compact ? "episode-row" : "episode-card"}>
      <div className="episode-art">
        <img src={episode.artwork ?? station.art} width={512} height={512} alt="" loading="lazy" />
        <span className={`art-label tone-${station.accent}`}>
          {episode.publisher ?? station.name}
        </span>
        <button
          className="cover-play"
          aria-label={`Play ${episode.title}`}
          onClick={() => r.play(episode)}
        >
          <Play size={20} fill="currentColor" />
        </button>
        {!compact && (
          <span className="duration-badge">
            <Headphones size={12} />
            {timeLabel(episode.duration)}
          </span>
        )}
      </div>
      <div className="episode-copy">
        <div className={`eyebrow tone-${station.accent}`}>{episode.publisher ?? station.name}</div>
        <h3>{episode.title}</h3>
        <p>{episode.description}</p>
        <EpisodeAudioStatus episode={episode} />
        {!episode.sample && !episode.publisher && episode.scriptFinal && <div className="worker-actions episode-worker-actions">
          {!episode.audio && <button className="button-primary" onClick={() => r.play(episode)} disabled={r.waitingForAudio === episode.id}>Play now</button>}
          <button className="button-secondary" aria-label={`Remake audio for ${episode.title}`} onClick={() => r.remakeAudio(episode)}>Remake audio</button>
        </div>}
        {!episode.sample && !episode.publisher && ["brain", "spanish", "curiosity", "people", "technology"].includes(episode.stationId) && <ContentFeedback episode={episode} />}
        <div className="episode-footer">
          <span>
            {episode.sample
              ? "Sample edition"
              : episode.publisher
                ? "Publisher audio"
                : "Original audio"}{" "}
            <span className="dot-separator">·</span> {timeLabel(episode.duration)}
          </span>
          <div>
            <button
              aria-label={`Add ${episode.title} to queue`}
              onClick={() => {
                r.addToQueue(episode);
              }}
            >
              <Plus size={16} />
            </button>
            <button
              aria-label={`Save ${episode.title}`}
              onClick={() => r.save(episode.id)}
              className={r.saved.includes(episode.id) ? "is-saved" : ""}
            >
              <Bookmark size={16} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
