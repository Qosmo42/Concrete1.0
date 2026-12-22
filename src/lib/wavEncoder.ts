export interface AudioEditParams {
  trimStart: number; // seconds
  trimEnd: number; // seconds
  speed: number; // 0.5 - 2.0
  bassDb: number; // -12 to +12
  trebleDb: number; // -12 to +12
  reverb: number; // 0 to 1
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  volume: number; // 0 to 1.5
  bgVolume: number; // 0 to 1
}

export function createImpulseResponse(ctx: BaseAudioContext, seconds = 2.0, decay = 2.5): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

export function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const out = new ArrayBuffer(length);
  const view = new DataView(out);
  const channels: Float32Array[] = [];
  let offset = 0;

  const writeString = (s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    offset += s.length;
  };

  writeString('RIFF');
  view.setUint32(offset, length - 8, true);
  offset += 4;
  writeString('WAVE');
  writeString('fmt ');
  view.setUint32(offset, 16, true);
  offset += 4;
  view.setUint16(offset, 1, true); // PCM
  offset += 2;
  view.setUint16(offset, numOfChan, true);
  offset += 2;
  view.setUint32(offset, buffer.sampleRate, true);
  offset += 4;
  view.setUint32(offset, buffer.sampleRate * 2 * numOfChan, true);
  offset += 4;
  view.setUint16(offset, numOfChan * 2, true);
  offset += 2;
  view.setUint16(offset, 16, true);
  offset += 2;
  writeString('data');
  view.setUint32(offset, length - offset - 4, true);
  offset += 4;

  for (let i = 0; i < numOfChan; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let sampleIdx = 0;
  while (sampleIdx < buffer.length) {
    for (let i = 0; i < numOfChan; i++) {
      const sample = Math.max(-1, Math.min(1, channels[i][sampleIdx]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
    sampleIdx++;
  }

  return new Blob([out], { type: 'audio/wav' });
}

export async function renderEditedWav(
  mainBuffer: AudioBuffer,
  bgBuffer: AudioBuffer | null,
  params: AudioEditParams
): Promise<Blob> {
  const start = Math.max(0, Math.min(params.trimStart, mainBuffer.duration - 0.1));
  const end = Math.max(start + 0.1, Math.min(params.trimEnd, mainBuffer.duration));
  const segmentDuration = end - start;
  const outputDuration = Math.max(0.2, segmentDuration / Math.max(0.25, params.speed));
  const sampleRate = mainBuffer.sampleRate;
  const frameCount = Math.ceil(outputDuration * sampleRate);

  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  // Main source
  const source = offline.createBufferSource();
  source.buffer = mainBuffer;
  source.playbackRate.value = params.speed;

  // Bass & treble filters
  const bass = offline.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 180;
  bass.gain.value = params.bassDb;

  const treble = offline.createBiquadFilter();
  treble.type = 'highshelf';
  treble.frequency.value = 3500;
  treble.gain.value = params.trebleDb;

  // Dry / Wet reverb
  const dryGain = offline.createGain();
  dryGain.gain.value = 1 - params.reverb * 0.4;

  const wetGain = offline.createGain();
  wetGain.gain.value = params.reverb * 0.65;

  const convolver = offline.createConvolver();
  convolver.buffer = createImpulseResponse(offline, 1.8, 2.4);

  // Master envelope (fade in/out + volume)
  const master = offline.createGain();
  const safeFadeIn = Math.min(params.fadeIn, outputDuration * 0.45);
  const safeFadeOut = Math.min(params.fadeOut, outputDuration * 0.45);
  const vol = Math.max(0.001, params.volume);

  if (safeFadeIn > 0.02) {
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(vol, safeFadeIn);
  } else {
    master.gain.setValueAtTime(vol, 0);
  }
  if (safeFadeOut > 0.02) {
    master.gain.setValueAtTime(vol, Math.max(safeFadeIn, outputDuration - safeFadeOut));
    master.gain.linearRampToValueAtTime(0.0001, outputDuration);
  }

  source.connect(bass);
  bass.connect(treble);
  treble.connect(dryGain);
  treble.connect(convolver);
  convolver.connect(wetGain);
  dryGain.connect(master);
  wetGain.connect(master);
  master.connect(offline.destination);

  source.start(0, start, segmentDuration);

  // Optional background audio mix
  if (bgBuffer && params.bgVolume > 0.01) {
    const bgSource = offline.createBufferSource();
    bgSource.buffer = bgBuffer;
    bgSource.loop = true;
    const bgGain = offline.createGain();
    bgGain.gain.setValueAtTime(params.bgVolume * 0.6, 0);
    if (safeFadeOut > 0.02) {
      bgGain.gain.setValueAtTime(params.bgVolume * 0.6, Math.max(0, outputDuration - safeFadeOut));
      bgGain.gain.linearRampToValueAtTime(0.0001, outputDuration);
    }
    bgSource.connect(bgGain);
    bgGain.connect(offline.destination);
    bgSource.start(0);
    bgSource.stop(outputDuration);
  }

  const rendered = await offline.startRendering();
  return audioBufferToWav(rendered);
}
