import type { FunctionReturnType } from "convex/server";
import type { api } from "@bakaraoke/backend/api";

export type VoiceRoom = FunctionReturnType<typeof api.workshop.current>;
export type Singer = VoiceRoom["singers"][number]["id"];
export type Knobs = VoiceRoom["singers"][number]["defaults"];

// Match effects() in workers/audio/render.py. Only the dry performance needs
// another trip to VOICEVOX. Tone and room can change during the audition.
export function playSample(
  context: AudioContext,
  buffer: AudioBuffer,
  knobs: Knobs,
  ended: () => void,
) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  function peak(hz: number) {
    const filter = context.createBiquadFilter();
    filter.type = "peaking";
    filter.frequency.value = hz;
    filter.Q.value = 0.75;
    return filter;
  }
  const body = peak(350);
  const brilliance = peak(3300);
  const room = context.createConvolver();
  const impulse = context.createBuffer(
    1,
    context.sampleRate,
    context.sampleRate,
  );
  const data = impulse.getChannelData(0);
  let energy = 0;
  for (let i = Math.ceil(0.02 * data.length); i < data.length; i++) {
    data[i] = (Math.random() - 0.5) * Math.exp((-6 * i) / data.length);
    energy += data[i] ** 2;
  }
  const level = Math.sqrt(energy);
  for (let i = 0; i < data.length; i++) data[i] /= level;
  room.normalize = false;
  room.buffer = impulse;
  const wet = context.createGain();
  const output = context.createGain();
  source.connect(body).connect(brilliance).connect(output);
  brilliance.connect(room).connect(wet).connect(output);
  output.connect(context.destination);

  function update(values: Knobs) {
    const low = (values.body - 50) / 10;
    const high = (values.brightness - 50) / 10;
    const mix = values.reverb * 0.0035;
    const boost = Math.max(0, low) + Math.max(0, high);
    const now = context.currentTime;
    body.gain.setTargetAtTime(low, now, 0.015);
    brilliance.gain.setTargetAtTime(high, now, 0.015);
    wet.gain.setTargetAtTime(mix, now, 0.015);
    output.gain.setTargetAtTime(
      10 ** (-boost / 50) / (1 + 0.3 * mix),
      now,
      0.015,
    );
  }
  update(knobs);
  source.onended = ended;
  source.start();
  return {
    update,
    stop() {
      source.onended = null;
      source.stop();
      output.disconnect();
    },
  };
}
