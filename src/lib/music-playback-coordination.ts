// Registered only by mounted browser effects. No server or account state is stored here.
let stopMusic: (() => Promise<void> | null) | null = null;
export function registerMusicStop(stop: () => Promise<void> | null) {
  stopMusic = stop;
  return () => {
    if (stopMusic === stop) stopMusic = null;
  };
}
export function beforeSpokenPlayback() {
  return stopMusic?.() ?? null;
}

let resumeMusic: (() => Promise<unknown>) | null = null;
export function registerMusicResume(resume: () => Promise<unknown>) {
  resumeMusic = resume;
  return () => { if (resumeMusic === resume) resumeMusic = null; };
}
export function resumeLastListening(source: string | null, episodes: () => void) {
  if (source === "music") {
    if (!resumeMusic) return Promise.reject(new Error("Music player is not ready."));
    return resumeMusic();
  }
  episodes();
  return Promise.resolve();
}
