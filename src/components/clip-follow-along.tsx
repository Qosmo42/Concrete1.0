import { useRadio } from "./radio-context";
import { clipWindow } from "@/lib/listening-clips";
import { exactClipTime } from "@/lib/clip-follow-along";
import { clipPhraseAt, type ClipPhrase } from "@/lib/clip-timing";
import { type Episode, timeLabel } from "@/lib/radio";

export function ClipFollowAlong({ episode, marker, text, phrases = [] }: { episode: Episode | null; marker: number; text: string; phrases?: ClipPhrase[] }) {
  const radio = useRadio();
  const window = clipWindow(marker, episode?.duration ?? 0);
  const active = !!episode && radio.current?.id === episode.id && radio.position >= window.start && radio.position <= window.end;
  const phrase = active ? clipPhraseAt(phrases, radio.position) : -1;
  const markerPercent = (marker - window.start) / (window.end - window.start) * 100;
  const playbackPercent = Math.max(0, Math.min(100, (radio.position - window.start) / (window.end - window.start) * 100));
  return <section className="clip-follow-along" aria-label="Clip playback and saved moment">
    <div className="clip-reference"><span>Saved moment: <strong>{exactClipTime(marker)}</strong></span><button className="button-secondary" disabled={!episode?.audio} onClick={() => episode && radio.playAt(episode, marker, window.end)}>Jump to saved moment</button></div>
    <div className="clip-timeline" role="img" aria-label={`Clip from ${timeLabel(window.start)} to ${timeLabel(window.end)}; saved moment ${exactClipTime(marker)}`}>
      {active && <span className="clip-timeline-progress" style={{ width: `${playbackPercent}%` }} />}
      <span className="clip-timeline-marker" style={{ left: `${markerPercent}%` }}><span>Saved here</span></span>
      {active && <span className="clip-timeline-playhead" style={{ left: `${playbackPercent}%` }} />}
    </div>
    <div className="clip-timeline-labels"><span>{timeLabel(window.start)}</span><span>{timeLabel(window.end)}</span></div>
    {(phrases.length > 0 || text) && <><blockquote className="clip-context" aria-label="Words around your clip">{phrases.length ? phrases.map((item, index) => <span key={`${item.start}-${index}`}>{index === phrase ? <mark className="clip-word-active" aria-current="true">{item.text}</mark> : item.text}{" "}</span>) : text}</blockquote><small className="clip-alignment-note">{phrases.length ? "Audio-timed phrases in five-second sections; not word-by-word timing." : "Prepare text timing to follow along. Untimed text is not highlighted."}</small></>}
  </section>;
}