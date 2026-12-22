const cues = ["confirm", "up", "down", "option", "adjust", "tab", "back"];
const cueUrls = Object.fromEntries(
  cues.map((cue) => [
    cue,
    "https://grandtheftgta.com/assets/ui/" + cue + ".wav",
  ]),
);
const cueDeadlineMs = 220;

export function createMenuAudio({ getVolume, enabled }) {
  const requests = new Map();
  const decoded = new Map();
  const elements = new Map();
  let context;
  let output;
  let resuming;

  function volume() {
    return enabled() ? Math.min(1, Math.max(0, Number(getVolume()) || 0)) : 0;
  }

  function syncVolume() {
    const gain = volume();
    if (output) output.gain.value = gain;
    for (const element of elements.values()) element.volume = gain;
  }

  function nativeElement(cue) {
    if (!elements.has(cue)) {
      const element = new Audio(cueUrls[cue]);
      element.preload = "auto";
      elements.set(cue, element);
    }
    return elements.get(cue);
  }

  function prepare() {
    if (requests.size || elements.size) return;
    for (const cue of cues) {
      if (window.AudioContext) {
        const request = fetch(cueUrls[cue])
          .then((response) => (response.ok ? response.arrayBuffer() : null))
          .catch(() => null);
        requests.set(cue, request);
      } else {
        nativeElement(cue).load();
      }
    }
  }

  function connect() {
    if (!window.AudioContext) return;
    try {
      context = new AudioContext();
    } catch {
      return;
    }
    output = context.createGain();
    output.connect(context.destination);
    syncVolume();
    for (const [cue, request] of requests) {
      const buffer = request
        .then((bytes) => bytes && context.decodeAudioData(bytes))
        .catch(() => null);
      decoded.set(cue, buffer);
    }
  }

  function unlock() {
    prepare();
    if (!context) connect();
    if (!context || context.state === "running") return undefined;
    if (!resuming) {
      resuming = context
        .resume()
        .catch(() => {})
        .finally(() => {
          resuming = undefined;
        });
    }
    return resuming;
  }

  function playNative(cue) {
    const element = nativeElement(cue);
    element.volume = volume();
    element.currentTime = 0;
    void element.play().catch(() => {});
  }

  function play(cue) {
    if (!Object.hasOwn(cueUrls, cue) || !volume()) return;
    const ready = unlock();
    if (!context) {
      playNative(cue);
      return;
    }
    const requestedAt = performance.now();
    void Promise.all([decoded.get(cue), ready]).then(([buffer]) => {
      // A cue arriving after the transition would play over the next screen.
      if (!volume() || performance.now() - requestedAt > cueDeadlineMs) return;
      if (!buffer) {
        playNative(cue);
        return;
      }
      if (context.state !== "running") return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.start();
    });
  }

  return { prepare, unlock, play, syncVolume };
}
