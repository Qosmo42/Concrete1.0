import { create } from 'zustand';
import {
  EQ_BANDS,
  EQ_PRESETS,
  EqualizerPresetName,
  PersistedPlaybackState,
  RepeatMode,
  Track,
} from '../types';
import { audioEngine } from '../lib/audioEngine';
import {
  buildShuffledOrder,
  getNextTrackId,
  getPreviousTrackId,
} from '../lib/formatters';
import { loadPlaybackStateFromDB, savePlaybackStateToDB } from '../lib/storage';
import { useLibraryStore } from './useLibraryStore';
import { useUIStore } from './useUIStore';

interface PlayerState {
  currentTrackId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  queue: string[];
  shuffledQueue: string[];
  eqEnabled: boolean;
  eqPreset: EqualizerPresetName;
  eqGains: number[];
  sleepTimerEndsAt: number | null;
  sleepTimerMinutes: number | null;
  isInitialized: boolean;

  initPlayer: (tracks: Track[]) => Promise<void>;
  playTrack: (trackId: string, queueTrackIds?: string[]) => Promise<void>;
  playQueue: (trackIds: string[], shuffleStart?: boolean) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  seek: (seconds: number) => void;
  seekBy: (deltaSeconds: number) => void;
  nextTrack: (isAutoAdvance?: boolean) => Promise<void>;
  previousTrack: () => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (volume: number) => void;
  adjustVolume: (delta: number) => void;
  toggleMute: () => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqPreset: (preset: Exclude<EqualizerPresetName, 'Custom'>) => void;
  setEqBandGain: (index: number, gain: number) => void;
  setSleepTimer: (minutes: number | null) => void;
  handleTrackDeleted: (trackId: string) => void;
  resetPlaybackOnClear: () => void;
}

let lastPersistedAt = 0;
let consecutiveErrors = 0;
let sleepTimerInterval: number | null = null;

function persistState(state: PlayerState, force = false): void {
  const now = Date.now();
  if (!force && now - lastPersistedAt < 2000) return;
  lastPersistedAt = now;

  const payload: PersistedPlaybackState = {
    lastTrackId: state.currentTrackId,
    lastPosition: state.currentTime,
    volume: state.volume,
    isMuted: state.isMuted,
    shuffle: state.shuffle,
    repeat: state.repeat,
    eqEnabled: state.eqEnabled,
    eqPreset: state.eqPreset,
    eqGains: state.eqGains,
  };
  savePlaybackStateToDB(payload).catch(() => {
    // Non-fatal persistence failure
  });
}

function getActiveOrder(state: Pick<PlayerState, 'shuffle' | 'queue' | 'shuffledQueue'>): string[] {
  return state.shuffle ? state.shuffledQueue : state.queue;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrackId: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.85,
  isMuted: false,
  shuffle: false,
  repeat: 'off',
  queue: [],
  shuffledQueue: [],
  eqEnabled: true,
  eqPreset: 'Flat',
  eqGains: [0, 0, 0, 0, 0],
  sleepTimerEndsAt: null,
  sleepTimerMinutes: null,
  isInitialized: false,

  initPlayer: async (tracks) => {
    if (get().isInitialized) return;

    audioEngine.setCallbacks({
      onTimeUpdate: (time) => {
        set({ currentTime: time });
        persistState(get(), false);
      },
      onLoadedMetadata: (dur) => {
        const currentId = get().currentTrackId;
        set({ duration: dur });
        if (currentId) {
          useLibraryStore.getState().updateTrackDuration(currentId, dur);
        }
      },
      onEnded: () => {
        consecutiveErrors = 0;
        get().nextTrack(true);
      },
      onPlayStateChange: (playing) => {
        set({ isPlaying: playing });
        if (playing) {
          consecutiveErrors = 0;
        }
        persistState(get(), true);
      },
      onError: (reason) => {
        const state = get();
        const libTracks = useLibraryStore.getState().tracks;
        const failedTrack = libTracks.find((t) => t.id === state.currentTrackId);
        const label = failedTrack ? `"${failedTrack.title}"` : 'Track';
        useUIStore.getState().addToast(`${label}: ${reason}`, 'error');

        consecutiveErrors += 1;
        const activeOrder = getActiveOrder(state);
        if (consecutiveErrors < Math.min(activeOrder.length, 3)) {
          get().nextTrack(false);
        } else {
          set({ isPlaying: false });
          consecutiveErrors = 0;
        }
      },
    });

    const saved = await loadPlaybackStateFromDB();
    const allIds = tracks.map((t) => t.id);

    const volume = saved?.volume ?? 0.85;
    const isMuted = saved?.isMuted ?? false;
    const shuffle = saved?.shuffle ?? false;
    const repeat = saved?.repeat ?? 'off';
    const eqEnabled = saved?.eqEnabled ?? true;
    const eqPreset = saved?.eqPreset ?? 'Flat';
    const eqGains =
      saved?.eqGains && saved.eqGains.length === EQ_BANDS.length
        ? saved.eqGains
        : [0, 0, 0, 0, 0];

    audioEngine.setVolume(volume, isMuted);
    audioEngine.setEqualizerEnabled(eqEnabled);
    audioEngine.setEqualizerGains(eqGains);

    const lastTrack = saved?.lastTrackId
      ? tracks.find((t) => t.id === saved.lastTrackId) ?? null
      : null;

    const shuffledQueue = shuffle ? buildShuffledOrder(allIds, lastTrack?.id ?? null) : allIds;

    if (lastTrack) {
      const startPos =
        saved && Number.isFinite(saved.lastPosition) && saved.lastPosition > 0
          ? Math.min(saved.lastPosition, Math.max(0, lastTrack.duration - 1))
          : 0;
      audioEngine.loadBlob(lastTrack.fileBlob, startPos);
      set({
        currentTrackId: lastTrack.id,
        currentTime: startPos,
        duration: lastTrack.duration,
        volume,
        isMuted,
        shuffle,
        repeat,
        queue: allIds,
        shuffledQueue,
        eqEnabled,
        eqPreset,
        eqGains,
        isInitialized: true,
      });
    } else {
      set({
        volume,
        isMuted,
        shuffle,
        repeat,
        queue: allIds,
        shuffledQueue,
        eqEnabled,
        eqPreset,
        eqGains,
        isInitialized: true,
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        persistState(get(), true);
      });
    }
  },

  playTrack: async (trackId, queueTrackIds) => {
    const library = useLibraryStore.getState();
    const track = library.tracks.find((t) => t.id === trackId);
    if (!track) {
      useUIStore.getState().addToast('Track not found in library.', 'error');
      return;
    }

    const state = get();
    const nextQueue =
      queueTrackIds && queueTrackIds.length > 0
        ? queueTrackIds
        : state.queue.includes(trackId)
          ? state.queue
          : library.tracks.map((t) => t.id);

    const nextShuffled = state.shuffle
      ? state.shuffledQueue.includes(trackId) && !queueTrackIds
        ? state.shuffledQueue
        : buildShuffledOrder(nextQueue, trackId)
      : nextQueue;

    set({
      currentTrackId: track.id,
      currentTime: 0,
      duration: track.duration,
      queue: nextQueue,
      shuffledQueue: nextShuffled,
    });

    try {
      audioEngine.loadBlob(track.fileBlob, 0);
      audioEngine.setVolume(get().volume, get().isMuted);
      audioEngine.setEqualizerEnabled(get().eqEnabled);
      audioEngine.setEqualizerGains(get().eqGains);
      const started = await audioEngine.play();
      if (started) {
        await library.recordRecentlyPlayed(track.id);
      }
      persistState(get(), true);
    } catch {
      useUIStore.getState().addToast(`Could not play "${track.title}".`, 'error');
    }
  },

  playQueue: async (trackIds, shuffleStart = false) => {
    if (trackIds.length === 0) {
      useUIStore.getState().addToast('No tracks available to play.', 'info');
      return;
    }
    if (shuffleStart) {
      const shuffled = buildShuffledOrder(trackIds);
      set({ shuffle: true, queue: trackIds, shuffledQueue: shuffled });
      await get().playTrack(shuffled[0], trackIds);
    } else {
      await get().playTrack(trackIds[0], trackIds);
    }
  },

  togglePlayPause: async () => {
    const state = get();
    if (!state.currentTrackId) {
      const libraryTracks = useLibraryStore.getState().tracks;
      if (libraryTracks.length > 0) {
        await get().playTrack(
          libraryTracks[0].id,
          libraryTracks.map((t) => t.id)
        );
      } else {
        useUIStore.getState().addToast('Add audio files to start listening.', 'info');
      }
      return;
    }

    if (state.isPlaying) {
      audioEngine.pause();
      set({ isPlaying: false });
      persistState(get(), true);
    } else {
      await audioEngine.play();
    }
  },

  pause: () => {
    audioEngine.pause();
    set({ isPlaying: false });
    persistState(get(), true);
  },

  stop: () => {
    audioEngine.stop();
    set({ isPlaying: false, currentTime: 0 });
    persistState(get(), true);
  },

  seek: (seconds) => {
    const dur = get().duration || audioEngine.getDuration();
    const clamped = Math.max(0, Math.min(seconds, dur || seconds));
    audioEngine.seek(clamped);
    set({ currentTime: clamped });
    persistState(get(), true);
  },

  seekBy: (deltaSeconds) => {
    const { currentTrackId, currentTime, duration } = get();
    if (!currentTrackId) return;
    const nextTime = Math.max(0, Math.min(currentTime + deltaSeconds, duration || currentTime + deltaSeconds));
    get().seek(nextTime);
  },

  nextTrack: async (isAutoAdvance = false) => {
    const state = get();
    const libraryTracks = useLibraryStore.getState().tracks;
    if (libraryTracks.length === 0) return;

    const order = getActiveOrder(state);
    const effectiveOrder = order.length > 0 ? order : libraryTracks.map((t) => t.id);

    if (isAutoAdvance && state.repeat === 'one' && state.currentTrackId) {
      audioEngine.seek(0);
      await audioEngine.play();
      return;
    }

    const nextId = getNextTrackId(effectiveOrder, state.currentTrackId, state.repeat, isAutoAdvance);
    if (!nextId) {
      // Manual next when at end and repeat is off wraps to start for smoother UX, auto-advance stops
      if (!isAutoAdvance && effectiveOrder.length > 0) {
        await get().playTrack(effectiveOrder[0]);
      } else {
        audioEngine.stop();
        set({ isPlaying: false, currentTime: 0 });
      }
      return;
    }

    await get().playTrack(nextId);
  },

  previousTrack: async () => {
    const state = get();
    const libraryTracks = useLibraryStore.getState().tracks;
    if (libraryTracks.length === 0) return;

    // If more than 3 seconds into the track, restart current track
    if (state.currentTime > 3 && state.currentTrackId) {
      get().seek(0);
      return;
    }

    const order = getActiveOrder(state);
    const effectiveOrder = order.length > 0 ? order : libraryTracks.map((t) => t.id);
    const prevId = getPreviousTrackId(effectiveOrder, state.currentTrackId, state.repeat);
    if (prevId) {
      await get().playTrack(prevId);
    }
  },

  toggleShuffle: () => {
    const state = get();
    const nextShuffle = !state.shuffle;
    const baseQueue =
      state.queue.length > 0
        ? state.queue
        : useLibraryStore.getState().tracks.map((t) => t.id);

    const nextShuffled = nextShuffle
      ? buildShuffledOrder(baseQueue, state.currentTrackId)
      : baseQueue;

    set({
      shuffle: nextShuffle,
      queue: baseQueue,
      shuffledQueue: nextShuffled,
    });
    persistState(get(), true);
    useUIStore
      .getState()
      .addToast(nextShuffle ? 'Shuffle enabled.' : 'Shuffle turned off.', 'info');
  },

  cycleRepeat: () => {
    const current = get().repeat;
    const next: RepeatMode = current === 'off' ? 'all' : current === 'all' ? 'one' : 'off';
    set({ repeat: next });
    persistState(get(), true);
    const label =
      next === 'all'
        ? 'Repeat all tracks.'
        : next === 'one'
          ? 'Repeat current track.'
          : 'Repeat turned off.';
    useUIStore.getState().addToast(label, 'info');
  },

  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    const isMuted = clamped === 0;
    audioEngine.setVolume(clamped, isMuted);
    set({ volume: clamped, isMuted });
    persistState(get(), true);
  },

  adjustVolume: (delta) => {
    const current = get().isMuted ? 0 : get().volume;
    get().setVolume(Math.round((current + delta) * 100) / 100);
  },

  toggleMute: () => {
    const state = get();
    const nextMuted = !state.isMuted;
    const nextVol = !nextMuted && state.volume === 0 ? 0.5 : state.volume;
    audioEngine.setVolume(nextVol, nextMuted);
    set({ isMuted: nextMuted, volume: nextVol });
    persistState(get(), true);
  },

  setEqEnabled: (enabled) => {
    audioEngine.setEqualizerEnabled(enabled);
    set({ eqEnabled: enabled });
    persistState(get(), true);
  },

  setEqPreset: (preset) => {
    const gains = [...EQ_PRESETS[preset]];
    audioEngine.setEqualizerGains(gains);
    audioEngine.setEqualizerEnabled(true);
    set({ eqPreset: preset, eqGains: gains, eqEnabled: true });
    persistState(get(), true);
  },

  setEqBandGain: (index, gain) => {
    const clamped = Math.max(-12, Math.min(12, gain));
    const nextGains = [...get().eqGains];
    nextGains[index] = clamped;
    audioEngine.setEqualizerGains(nextGains);
    audioEngine.setEqualizerEnabled(true);
    set({ eqGains: nextGains, eqPreset: 'Custom', eqEnabled: true });
    persistState(get(), false);
  },

  setSleepTimer: (minutes) => {
    if (sleepTimerInterval !== null) {
      window.clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }

    if (!minutes || minutes <= 0) {
      set({ sleepTimerEndsAt: null, sleepTimerMinutes: null });
      useUIStore.getState().addToast('Sleep timer cancelled.', 'info');
      return;
    }

    const endsAt = Date.now() + minutes * 60 * 1000;
    set({ sleepTimerEndsAt: endsAt, sleepTimerMinutes: minutes });
    useUIStore.getState().addToast(`Sleep timer set for ${minutes} minutes.`, 'success');

    sleepTimerInterval = window.setInterval(() => {
      const target = get().sleepTimerEndsAt;
      if (!target) {
        if (sleepTimerInterval !== null) {
          window.clearInterval(sleepTimerInterval);
          sleepTimerInterval = null;
        }
        return;
      }
      if (Date.now() >= target) {
        audioEngine.pause();
        set({ isPlaying: false, sleepTimerEndsAt: null, sleepTimerMinutes: null });
        if (sleepTimerInterval !== null) {
          window.clearInterval(sleepTimerInterval);
          sleepTimerInterval = null;
        }
        useUIStore.getState().addToast('Sleep timer finished — playback paused.', 'info');
      }
    }, 1000);
  },

  handleTrackDeleted: (trackId) => {
    const state = get();
    const nextQueue = state.queue.filter((id) => id !== trackId);
    const nextShuffled = state.shuffledQueue.filter((id) => id !== trackId);

    if (state.currentTrackId === trackId) {
      audioEngine.clearSource();
      set({
        currentTrackId: null,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        queue: nextQueue,
        shuffledQueue: nextShuffled,
      });
    } else {
      set({ queue: nextQueue, shuffledQueue: nextShuffled });
    }
    persistState(get(), true);
  },

  resetPlaybackOnClear: () => {
    audioEngine.clearSource();
    set({
      currentTrackId: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      queue: [],
      shuffledQueue: [],
    });
  },
}));
