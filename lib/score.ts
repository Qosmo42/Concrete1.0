export type SoundState = "idle" | "on" | "off";

/** Length of the song loop (19 bars) in seconds. The file carries a little extra so the seam is inaudible. */
const LOOP = 41.457;
const LEAD = 0.08;

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** One second of silence as a WAV file. */
function silence() {
  const rate = 8000;
  const v = new DataView(new ArrayBuffer(44 + rate * 2));
  const text = (at: number, t: string) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + rate * 2, true); text(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, rate * 2, true);
  return URL.createObjectURL(new Blob([v.buffer], { type: "audio/wav" }));
}

/** Background score on Web Audio: sample-accurate looping and smooth fades. */
export class Score {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private data: Promise<ArrayBuffer | null>;
  private wanted = false;
  private dead = false;
  private hidden = false;
  private keeper: HTMLAudioElement | null = null;

  constructor(url: string, private notify: (s: SoundState) => void) {
    this.data = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }

  /** Must be called from the guest's tap so browsers allow playback. */
  async start() {
    if (this.ctx) return;
    this.unmute();
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.wanted = true;
    this.wake();
    // iPhones can leave the sound suspended after a call, a lock or a refused start; the next touch revives it.
    addEventListener("touchend", this.wake, { passive: true });
    addEventListener("click", this.wake);
    const raw = await this.data;
    if (!raw || this.dead) return;
    const buffer = await ctx.decodeAudioData(raw).catch(() => null);
    if (!buffer || this.dead) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = LEAD;
    src.loopEnd = LEAD + LOOP;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    src.connect(this.gain).connect(ctx.destination);
    src.start();
    this.fade(0.55, 4);
    this.notify("on");
  }

  toggle() {
    this.wanted = !this.wanted;
    if (this.wanted) this.wake();
    else this.keeper?.pause();
    this.fade(this.wanted ? 0.55 : 0, 0.9);
    this.notify(this.wanted ? "on" : "off");
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) {
      this.keeper?.pause();
      void this.ctx?.suspend();
    } else this.wake();
  }

  private wake = () => {
    if (!this.ctx || !this.wanted || this.hidden || this.dead) return;
    if (this.keeper?.paused) void this.keeper.play().catch(() => {});
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  };

  /**
   * With the ring switch on silent, iPhones mute Web Audio but not media playback.
   * Declaring the page as playback (iOS 17+), or holding a silent media element open (older), lets the music be heard.
   */
  private unmute() {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = "playback";
      } catch {}
    }
    if (!isIOS()) return;
    const el = new Audio(silence());
    el.loop = true;
    el.setAttribute("playsinline", "");
    this.keeper = el;
  }

  dispose() {
    this.dead = true;
    removeEventListener("touchend", this.wake);
    removeEventListener("click", this.wake);
    if (this.keeper) {
      this.keeper.pause();
      URL.revokeObjectURL(this.keeper.src);
    }
    void this.ctx?.close();
  }

  private fade(to: number, seconds: number) {
    if (!this.ctx || !this.gain) return;
    const g = this.gain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + seconds);
  }
}
