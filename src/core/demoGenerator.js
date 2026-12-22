/**
 * Generates a synthetic 16-second, 128 BPM electronic synthwave demo track
 * (`.dawproject` archive + stereo master WAV + vocal-lead stem WAV) completely in memory
 * so visitors can try DAWproject Studio instantly with zero file uploads.
 */

import { createZip } from '@monquixote/music-viz/signals';

function encodeWav16(left, right, sampleRate) {
  const numChannels = right ? 2 : 1;
  const totalFrames = left.length;
  const dataSize = totalFrames * numChannels * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) bytes[off + i] = s.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let pos = 44;
  for (let i = 0; i < totalFrames; i++) {
    const sl = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(pos, Math.round(sl * 32767), true);
    pos += 2;
    if (right) {
      const sr = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(pos, Math.round(sr * 32767), true);
      pos += 2;
    }
  }
  return new Uint8Array(buf);
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function generateDemoProject() {
  const bpm = 128;
  const beatsPerBar = 4;
  const secPerBeat = 60 / bpm;
  const bars = 8.5;
  const durationSec = bars * beatsPerBar * secPerBeat; // ~15.94s
  const sampleRate = 22050;
  const totalSamples = Math.floor(durationSec * sampleRate);

  const masterL = new Float32Array(totalSamples);
  const masterR = new Float32Array(totalSamples);
  const gtrL = new Float32Array(totalSamples);
  const gtrR = new Float32Array(totalSamples);
  const vocal = new Float32Array(totalSamples);

  const leadSeq = [60, 64, 67, 72, 71, 67, 64, 67, 57, 60, 64, 69, 67, 64, 60, 64];
  const chordRoots = [48, 48, 45, 45, 41, 41, 43, 43]; // C - Am - F - G
  const bassNotes = [36, 36, 33, 33, 29, 29, 31, 31];

  // Pseudo-random deterministic noise for snare/hats
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beat = t / secPerBeat;
    const barIdx = Math.floor(beat / beatsPerBar);
    const beatFrac = beat % 1;
    const sixteenth = Math.floor(beat * 4);
    const sixteenthFrac = (beat * 4) % 1;
    const inDrop = barIdx >= 4 && barIdx < 7;
    const inBuild = barIdx >= 2 && barIdx < 4;

    // 1) Kick on every beat (stronger in drop)
    let kick = 0;
    if (barIdx < 8 && (inDrop || beat % 2 < 1 || barIdx >= 1)) {
      const kEnv = Math.exp(-beatFrac * 9.5) * (inDrop ? 0.65 : 0.42);
      const kFreq = 48 + 110 * Math.exp(-beatFrac * 24);
      kick = Math.sin(2 * Math.PI * kFreq * beatFrac * secPerBeat) * kEnv;
    }

    // 2) Snare on beats 2 & 4
    let snare = 0;
    if ((inDrop || inBuild) && Math.floor(beat) % 2 === 1) {
      snare = rand() * Math.exp(-beatFrac * 14) * (inDrop ? 0.36 : 0.2);
    }

    // 3) Hi-hat on off-beat eighths
    const eighthFrac = (beat * 2) % 1;
    const hat = rand() * Math.exp(-eighthFrac * 26) * (inDrop ? 0.14 : 0.06);

    // 4) Driving synth bass (8th-note pulse)
    const bassMidi = bassNotes[Math.min(bassNotes.length - 1, barIdx)];
    const bFreq = midiToHz(bassMidi);
    const bEnv = Math.exp(-eighthFrac * 5.2) * (inDrop ? 0.36 : 0.22);
    const sawB = 2 * ((t * bFreq) % 1) - 1;
    const bass = (Math.sin(2 * Math.PI * bFreq * t) * 0.7 + sawB * 0.3) * bEnv;

    // 5) Stereo chug rhythm guitars (L/R slightly offset patterns!)
    const gtrEnvL = barIdx >= 2 && sixteenth % 2 === 0 ? Math.exp(-sixteenthFrac * 6.5) : 0;
    const gtrEnvR = barIdx >= 2 && (sixteenth % 2 === 1 || inDrop) ? Math.exp(-sixteenthFrac * 5.8) : 0;
    const gFreq = midiToHz(bassMidi + 12);
    const gRaw = Math.tanh((2 * ((t * gFreq) % 1) - 1) * 2.4) * 0.26;
    gtrL[i] = gRaw * gtrEnvL * (inDrop ? 1.0 : 0.65);
    gtrR[i] = Math.tanh((2 * ((t * gFreq * 1.003) % 1) - 1) * 2.4) * 0.26 * gtrEnvR * (inDrop ? 1.0 : 0.65);

    // 6) Melodic lead / vocal-style synth stem (great oscilloscope wave!)
    const leadMidi = leadSeq[sixteenth % leadSeq.length];
    const lFreq = midiToHz(leadMidi);
    const lEnv = (barIdx >= 1 ? 1 : 0.35) * Math.exp(-sixteenthFrac * 3.8);
    const vWave =
      (Math.sin(2 * Math.PI * lFreq * t) * 0.6 +
        Math.sin(2 * Math.PI * lFreq * 2 * t) * 0.28 +
        Math.sin(2 * Math.PI * lFreq * 3 * t) * 0.12) *
      lEnv *
      0.34;
    vocal[i] = vWave;

    // 7) Lush warm chord pad
    const rootMidi = chordRoots[Math.min(chordRoots.length - 1, barIdx)];
    const pad =
      (Math.sin(2 * Math.PI * midiToHz(rootMidi) * t) +
        Math.sin(2 * Math.PI * midiToHz(rootMidi + 7) * t) +
        Math.sin(2 * Math.PI * midiToHz(rootMidi + 12) * t)) *
      0.065;

    const fadeOut = t > durationSec - 0.8 ? Math.max(0, (durationSec - t) / 0.8) : 1;
    masterL[i] = (kick + snare + hat * 0.8 + bass + gtrL[i] + vocal[i] * 0.85 + pad) * fadeOut * 0.8;
    masterR[i] = (kick + snare + hat * 1.1 + bass + gtrR[i] + vocal[i] * 0.95 + pad) * fadeOut * 0.8;
  }

  // Build matching MIDI XML notes
  const drumNotes = [];
  for (let b = 0; b < 32; b++) {
    drumNotes.push(`<Note time="${b}.0" duration="0.25" key="36" vel="0.92"/>`);
    if (b % 2 === 1 && b >= 8) {
      drumNotes.push(`<Note time="${b}.0" duration="0.25" key="38" vel="0.86"/>`);
    }
    drumNotes.push(`<Note time="${b}.5" duration="0.15" key="42" vel="0.62"/>`);
  }

  const leadNotesXml = [];
  for (let s = 0; s < 128; s++) {
    const key = leadSeq[s % leadSeq.length];
    leadNotesXml.push(`<Note time="${(s * 0.25).toFixed(2)}" duration="0.2" key="${key}" vel="0.85"/>`);
  }

  const chordNotesXml = [];
  for (let bar = 0; bar < 8; bar++) {
    const root = chordRoots[bar];
    const t = bar * 4;
    for (const semi of [0, 3, 7, 12]) {
      chordNotesXml.push(`<Note time="${t}.0" duration="3.8" key="${root + semi}" vel="0.72"/>`);
    }
  }

  const projectXml = `<?xml version="1.0" encoding="UTF-8"?>
<Project version="1.0">
  <Application name="DAWproject Studio Demo" version="1.0"/>
  <Transport>
    <Tempo value="${bpm}.0" unit="bpm"/>
    <TimeSignature numerator="4" denominator="4"/>
  </Transport>
  <Structure>
    <Track id="d_drums" name="Synthwave Drums" contentType="notes" color="#ff5500">
      <Channel audioChannels="2"><Pan value="0.5"/><Mute value="false"/></Channel>
    </Track>
    <Track id="d_synths" name="Synths" contentType="tracks" color="#00f5ff">
      <Track id="d_lead" name="Neon Lead Synth" contentType="notes" color="#00f5ff">
        <Channel audioChannels="2">
          <Pan value="0.5"/><Mute value="false"/>
          <Devices>
            <Vst3Plugin deviceName="Analog Lead">
              <Parameters>
                <RealParameter id="p_filter" name="Filter Cutoff" min="0" max="1" value="0.5"/>
              </Parameters>
            </Vst3Plugin>
          </Devices>
        </Channel>
      </Track>
      <Track id="d_chords" name="Warm Pad Chords" contentType="notes" color="#a855f7">
        <Channel audioChannels="2"><Pan value="0.5"/><Mute value="false"/></Channel>
      </Track>
    </Track>
    <Track id="d_gtrL" name="Guitar Chug L" contentType="audio" color="#22c55e">
      <Channel audioChannels="2"><Pan value="0.0"/><Mute value="false"/></Channel>
    </Track>
    <Track id="d_gtrR" name="Guitar Chug R" contentType="audio" color="#22c55e">
      <Channel audioChannels="2"><Pan value="1.0"/><Mute value="false"/></Channel>
    </Track>
  </Structure>
  <Arrangement>
    <Lanes timeUnit="beats">
      <Lanes track="d_drums">
        <Clips>
          <Clip time="0.0" duration="32.0" playStart="0.0" enable="true">
            <Notes>${drumNotes.join('')}</Notes>
          </Clip>
        </Clips>
      </Lanes>
      <Lanes track="d_lead">
        <Clips>
          <Clip time="0.0" duration="32.0" playStart="0.0" enable="true">
            <Notes>${leadNotesXml.join('')}</Notes>
          </Clip>
        </Clips>
        <Points>
          <Target parameter="p_filter"/>
          <RealPoint time="0.0" value="0.15"/>
          <RealPoint time="8.0" value="0.35"/>
          <RealPoint time="16.0" value="0.98"/>
          <RealPoint time="28.0" value="0.72"/>
          <RealPoint time="32.0" value="0.22"/>
        </Points>
        <Points>
          <Target expression="channelController" channel="0" controller="1"/>
          <RealPoint time="0.0" value="0.0"/>
          <RealPoint time="16.0" value="0.9"/>
          <RealPoint time="24.0" value="0.55"/>
          <RealPoint time="32.0" value="0.1"/>
        </Points>
      </Lanes>
      <Lanes track="d_chords">
        <Clips>
          <Clip time="0.0" duration="32.0" playStart="0.0" enable="true">
            <Notes>${chordNotesXml.join('')}</Notes>
          </Clip>
        </Clips>
      </Lanes>
      <Lanes track="d_gtrL">
        <Clips>
          <Clip time="0.0" duration="32.0" playStart="0.0" enable="true">
            <Warps><Audio><File path="audio/gtr-l.wav"/></Audio></Warps>
          </Clip>
        </Clips>
      </Lanes>
      <Lanes track="d_gtrR">
        <Clips>
          <Clip time="0.0" duration="32.0" playStart="0.0" enable="true">
            <Warps><Audio><File path="audio/gtr-r.wav"/></Audio></Warps>
          </Clip>
        </Clips>
      </Lanes>
    </Lanes>
    <Markers>
      <Marker time="0.0" name="Intro" color="#38bdf8"/>
      <Marker time="8.0" name="Build" color="#f59e0b"/>
      <Marker time="16.0" name="Drop" color="#ff2a5f"/>
      <Marker time="28.0" name="Outro" color="#a855f7"/>
    </Markers>
  </Arrangement>
</Project>`;

  const gtrLBytes = encodeWav16(gtrL, null, sampleRate);
  const gtrRBytes = encodeWav16(gtrR, null, sampleRate);
  const dawBytes = createZip([
    { name: 'project.xml', data: projectXml },
    { name: 'audio/gtr-l.wav', data: gtrLBytes },
    { name: 'audio/gtr-r.wav', data: gtrRBytes },
  ]);

  const masterBytes = encodeWav16(masterL, masterR, sampleRate);
  const vocalBytes = encodeWav16(vocal, null, sampleRate);

  return {
    title: 'Neon Signal Demo',
    artist: 'Monquixote',
    bpm,
    dawprojectBytes: dawBytes,
    masterWavBytes: masterBytes,
    vocalWavBytes: vocalBytes,
  };
}
