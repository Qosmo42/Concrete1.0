// Procedural Web Audio API sound engine for Strada: Bosco Verde
// Distinct synthesized engine notes for all 3 cars + rain, rushing river, wet tire hiss, drift screech & impacts

export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let engOsc1 = null;
  let engOsc2 = null;
  let engSub = null;
  let engFilter = null;
  let engGain = null;
  let rainGain = null;
  let tireGain = null;
  let driftGain = null;
  let muted = false;
  let initialized = false;
  let currentProfile = 'classicV8';
  let lastGear = 1;
  let lastThrottle = 0;

  function makeNoiseBuffer(duration = 2.0) {
    const length = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish tilt for richer natural rain & water ambience
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  function init() {
    if (initialized) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.45;
      masterGain.connect(ctx.destination);

      // Engine harmonic stack through warm waveshaper + formant lowpass
      engOsc1 = ctx.createOscillator();
      engOsc2 = ctx.createOscillator();
      engSub = ctx.createOscillator();
      engOsc1.type = 'sawtooth';
      engOsc2.type = 'triangle';
      engSub.type = 'square';

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      const gSub = ctx.createGain();
      g1.gain.value = 0.28;
      g2.gain.value = 0.24;
      gSub.gain.value = 0.14;

      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 128) - 1;
        curve[i] = Math.tanh(x * 2.4);
      }
      shaper.curve = curve;

      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 2.6;

      engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      engOsc1.connect(g1).connect(shaper);
      engOsc2.connect(g2).connect(shaper);
      engSub.connect(gSub).connect(shaper);
      shaper.connect(engFilter).connect(engGain).connect(masterGain);

      engOsc1.start();
      engOsc2.start();
      engSub.start();

      // Continuous rain + alpine river ambient bed
      const noiseBuf = makeNoiseBuffer(3.0);
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1150;
      rainFilter.Q.value = 0.48;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0.08;
      rainSrc.connect(rainFilter).connect(rainGain).connect(masterGain);
      rainSrc.start();

      // Wet tire road hiss
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1950;
      tireFilter.Q.value = 0.9;
      tireGain = ctx.createGain();
      tireGain.gain.value = 0.0;
      tireSrc.connect(tireFilter).connect(tireGain).connect(masterGain);
      tireSrc.start();

      // Wet drift / tire slide screech
      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuf;
      driftSrc.loop = true;
      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1480;
      driftFilter.Q.value = 5.5;
      driftGain = ctx.createGain();
      driftGain.gain.value = 0.0;
      driftSrc.connect(driftFilter).connect(driftGain).connect(masterGain);
      driftSrc.start();

      initialized = true;
    } catch (e) {
      // Web Audio blocked or unavailable
    }
  }

  function playExhaustPop() {
    if (!initialized || muted) return;
    const t = ctx.currentTime;
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'triangle';
    popOsc.frequency.setValueAtTime(115 + Math.random() * 45, t);
    popOsc.frequency.exponentialRampToValueAtTime(38, t + 0.085);
    popGain.gain.setValueAtTime(0.18, t);
    popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    popOsc.connect(popGain).connect(masterGain);
    popOsc.start(t);
    popOsc.stop(t + 0.1);
  }

  function playImpact(strength = 0.6) {
    if (!initialized || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    gain.gain.setValueAtTime(Math.min(0.45, strength * 0.4), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain).connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  function playChime(freq = 660, secondFreq = 880) {
    if (!initialized || muted) return;
    const t = ctx.currentTime;
    [freq, secondFreq].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.09);
      g.gain.setValueAtTime(0.14, t + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.32);
      osc.connect(g).connect(masterGain);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.34);
    });
  }

  function setProfile(profile) {
    currentProfile = profile;
  }

  function setMuted(m) {
    muted = m;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, ctx.currentTime, 0.05);
    }
  }

  function update({ rpm, redline, gear, speedMs, throttle, drifting, rainIntensity, paused }) {
    if (!initialized || !ctx) return;
    const t = ctx.currentTime;
    if (paused) {
      engGain.gain.setTargetAtTime(0.04, t, 0.08);
      tireGain.gain.setTargetAtTime(0, t, 0.08);
      driftGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1.05, rpm / redline));
    // Distinct cylinder-order pitch ratios per car!
    let baseHz = 44 + rpmNorm * 145;
    let ratio2 = 1.5;
    let subRatio = 0.5;
    if (currentProfile === 'modernV12') {
      baseHz = 52 + rpmNorm * 185;
      ratio2 = 1.99;
      subRatio = 0.5;
    } else if (currentProfile === 'hyperV10') {
      baseHz = 62 + rpmNorm * 240;
      ratio2 = 1.25;
      subRatio = 0.5;
    }

    engOsc1.frequency.setTargetAtTime(baseHz, t, 0.03);
    engOsc2.frequency.setTargetAtTime(baseHz * ratio2, t, 0.03);
    engSub.frequency.setTargetAtTime(baseHz * subRatio, t, 0.03);

    const cutoff = 280 + rpmNorm * 1850 + throttle * 650;
    engFilter.frequency.setTargetAtTime(cutoff, t, 0.05);

    const vol = 0.14 + rpmNorm * 0.16 + throttle * 0.12;
    engGain.gain.setTargetAtTime(vol, t, 0.05);

    // Shift pop & throttle lift-off crackle
    if (gear !== lastGear && speedMs > 10) {
      playExhaustPop();
      lastGear = gear;
    }
    if (lastThrottle > 0.6 && throttle < 0.15 && rpmNorm > 0.55) {
      playExhaustPop();
    }
    lastThrottle = throttle;

    // Rain & river bed
    rainGain.gain.setTargetAtTime(0.05 + rainIntensity * 0.14, t, 0.15);

    // Wet road tire spray hiss
    const speedNorm = Math.min(1, Math.abs(speedMs) / 55);
    tireGain.gain.setTargetAtTime(speedNorm * (0.08 + rainIntensity * 0.11), t, 0.08);

    // Drift screech
    driftGain.gain.setTargetAtTime(drifting ? Math.min(0.16, speedNorm * 0.18) : 0, t, 0.06);
  }

  return {
    init,
    setProfile,
    setMuted,
    isMuted: () => muted,
    playImpact,
    playChime,
    playRepair: () => playChime(523, 784),
    update
  };
}
