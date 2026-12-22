import { extractSignals } from '@monquixote/music-viz/signals';

self.onmessage = async (event) => {
  const {
    id,
    dawprojectBuffer,
    masterWavBuffer,
    masterPcm,
    extraStems,
    includeWaves = true,
    bpm,
    beatsPerBar,
  } = event.data || {};

  try {
    self.postMessage({ id, type: 'progress', value: 15, label: 'Unzipping & parsing DAWproject…' });

    const masterInput = masterWavBuffer || (masterPcm ? { samples: masterPcm.samples, sampleRate: masterPcm.sampleRate } : undefined);

    const stemMap = {};
    if (extraStems && typeof extraStems === 'object') {
      for (const [name, s] of Object.entries(extraStems)) {
        if (s instanceof ArrayBuffer || s instanceof Uint8Array) {
          stemMap[name] = s;
        } else if (s && s.samples) {
          stemMap[name] = { samples: s.samples, sampleRate: s.sampleRate };
        }
      }
    }

    self.postMessage({ id, type: 'progress', value: 45, label: 'Analyzing master FFT & stem envelopes…' });

    const { bundle, analysis, pack } = await extractSignals({
      dawproject: dawprojectBuffer || undefined,
      masterWav: masterInput,
      extraStems: stemMap,
      includeWaves,
      stemWaves: true,
      bpm,
      beatsPerBar,
    });

    self.postMessage({ id, type: 'progress', value: 85, label: 'Packing deterministic signal bundle…' });

    const { manifest, binary } = pack();
    self.postMessage(
      {
        id,
        type: 'done',
        manifest,
        binary: binary.buffer,
        analysis,
        stats: {
          signals: bundle.catalog.length,
          markers: bundle.markers.length,
          tracks: bundle.tracks.length,
          duration: bundle.duration,
          fps: bundle.fps,
        },
      },
      [binary.buffer]
    );
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      error: err?.message || String(err),
    });
  }
};
