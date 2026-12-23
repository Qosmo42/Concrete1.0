/** Words and falling arrows that tell the guest there is more below. With `progress`, a gold line fills as they go. */
export default function ScrollCue({ text, onNext, progress = false }: { text: string; onNext: () => void; progress?: boolean }) {
  return (
    <button type="button" className="scroll-cue" aria-label={text} onClick={onNext}>
      <span className="cue-in" aria-hidden>
        {progress && (
          <span className="cue-progress">
            <i />
          </span>
        )}
        <span className="cue-text">{text}</span>
        <svg className="cue-arrows" viewBox="0 0 32 40">
          <path d="M6 4l10 8 10-8" />
          <path d="M6 15l10 8 10-8" />
          <path d="M6 26l10 8 10-8" />
        </svg>
      </span>
    </button>
  );
}
