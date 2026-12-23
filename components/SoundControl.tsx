import type { SoundState } from "@/lib/score";

export default function SoundControl({ state, onToggle }: { state: SoundState; onToggle: () => void }) {
  const on = state === "on";
  return (
    <button type="button" className="sound" data-on={on} onClick={onToggle} aria-pressed={on} aria-label="Background music">
      <span /><span /><span /><span />
    </button>
  );
}
