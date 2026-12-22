import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  Mic,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import { createImpulseResponse, renderEditedWav, type AudioEditParams } from '../lib/wavEncoder';

const DEFAULT_PARAMS: AudioEditParams = {
  trimStart: 0,
  trimEnd: 10,
  speed: 1,
  bassDb: 0,
  trebleDb: 0,
  reverb: 0,
  fadeIn: 0,
  fadeOut: 0,
  volume: 1,
  bgVolume: 0.35,
};

export const MusicView: React.FC = () => {
  const [fileName, setFileName] = useState('');
  const [mainBuffer, setMainBuffer] = useState<AudioBuffer | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [params, setParams] = useState<AudioEditParams>(DEFAULT_PARAMS);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [editorError, setEditorError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);

  const stopPreview = () => {
    try {
      sourceNodeRef.current?.stop();
    } catch {
      // ignore
    }
    sourceNodeRef.current = null;
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopPreview();
      void audioCtxRef.current?.close();
    };
  }, []);

  const computeWaveform = (buffer: AudioBuffer) => {
    const data = buffer.getChannelData(0);
    const bars = 72;
    const step = Math.max(1, Math.floor(data.length / bars));
    const arr: number[] = [];
    for (let i = 0; i < bars; i++) {
      let max = 0;
      const start = i * step;
      for (let j = 0; j < step && start + j < data.length; j++) {
        const v = Math.abs(data[start + j]);
        if (v > max) max = v;
      }
      arr.push(max);
    }
    setWaveform(arr);
  };

  const loadAudioBlob = async (blob: Blob, label: string) => {
    setEditorError('');
    stopPreview();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioCtxRef.current || new AudioCtx();
    audioCtxRef.current = ctx;
    const arrayBuf = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    setMainBuffer(decoded);
    setFileName(label);
    computeWaveform(decoded);
    setParams({
      ...DEFAULT_PARAMS,
      trimStart: 0,
      trimEnd: Number(decoded.duration.toFixed(2)),
    });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await loadAudioBlob(file, file.name);
    } catch {
      setEditorError('Could not decode this audio file in your browser.');
    }
  };

  const toggleVoiceRecord = async () => {
    setEditorError('');
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        try {
          await loadAudioBlob(blob, 'Voice recording');
        } catch {
          setEditorError('Recorded audio could not be decoded in this browser.');
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setEditorError('Microphone permission denied or unavailable.');
    }
  };

  const handlePreview = async () => {
    if (!mainBuffer) return;
    if (isPlaying) {
      stopPreview();
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioCtxRef.current || new AudioCtx();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') await ctx.resume();

    const start = Math.max(0, Math.min(params.trimStart, mainBuffer.duration - 0.1));
    const end = Math.max(start + 0.1, Math.min(params.trimEnd, mainBuffer.duration));
    const segDur = end - start;
    const outDur = segDur / Math.max(0.25, params.speed);

    const src = ctx.createBufferSource();
    src.buffer = mainBuffer;
    src.playbackRate.value = params.speed;

    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 180;
    bass.gain.value = params.bassDb;

    const treble = ctx.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.value = 3500;
    treble.gain.value = params.trebleDb;

    const dry = ctx.createGain();
    dry.gain.value = 1 - params.reverb * 0.4;
    const wet = ctx.createGain();
    wet.gain.value = params.reverb * 0.65;
    const conv = ctx.createConvolver();
    conv.buffer = createImpulseResponse(ctx, 1.6, 2.3);

    const master = ctx.createGain();
    const now = ctx.currentTime;
    const safeFadeIn = Math.min(params.fadeIn, outDur * 0.45);
    const safeFadeOut = Math.min(params.fadeOut, outDur * 0.45);
    const vol = Math.max(0.001, params.volume);

    if (safeFadeIn > 0.02) {
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(vol, now + safeFadeIn);
    } else {
      master.gain.setValueAtTime(vol, now);
    }
    if (safeFadeOut > 0.02) {
      master.gain.setValueAtTime(vol, now + Math.max(safeFadeIn, outDur - safeFadeOut));
      master.gain.linearRampToValueAtTime(0.0001, now + outDur);
    }

    src.connect(bass);
    bass.connect(treble);
    treble.connect(dry);
    treble.connect(conv);
    conv.connect(wet);
    dry.connect(master);
    wet.connect(master);
    master.connect(ctx.destination);

    src.onended = () => stopPreview();
    sourceNodeRef.current = src;

    src.start(0, start, segDur);
    setIsPlaying(true);
  };

  const handleExportWav = async () => {
    if (!mainBuffer || exporting) return;
    setExporting(true);
    setEditorError('');
    try {
      const wavBlob = await renderEditedWav(mainBuffer, null, params);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `drft-edited-${Date.now()}.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'WAV export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 pt-6 pb-24 md:pb-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">Music</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Edit raw audio or voice recordings locally with Web Audio API and export as WAV.
          </p>
        </div>

        {/* Local Audio Editor */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-zinc-100">Browser Audio Editor</h2>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => void handleUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] border border-white/10 text-xs font-medium text-zinc-100 hover:bg-white/[0.14] flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Audio</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleVoiceRecord()}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                  recording
                    ? 'bg-red-500/20 border-red-500/50 text-red-300'
                    : 'bg-white/[0.08] border-white/10 text-zinc-100 hover:bg-white/[0.14]'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>{recording ? 'Stop Recording' : 'Record Voice'}</span>
              </button>
            </div>
          </div>

          {editorError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{editorError}</span>
            </div>
          )}

          {!mainBuffer ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-black/25 p-8 text-center text-sm text-zinc-400">
              Upload an audio file or record your voice to trim, adjust speed, bass, treble, reverb, fade, and export as WAV.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="truncate font-medium text-zinc-200">{fileName}</span>
                <span className="tabular-nums shrink-0">{mainBuffer.duration.toFixed(2)}s · {mainBuffer.sampleRate} Hz</span>
              </div>

              {/* Waveform visual */}
              <div className="relative h-20 rounded-xl bg-black/40 border border-white/[0.06] px-2 py-2 flex items-end gap-[2px] overflow-hidden">
                {waveform.map((amp, i) => {
                  const pct = (i / Math.max(1, waveform.length - 1)) * mainBuffer.duration;
                  const active = pct >= params.trimStart && pct <= params.trimEnd;
                  return (
                    <div
                      key={i}
                      className={`flex-1 rounded-t-sm transition-colors ${active ? 'bg-amber-400/85' : 'bg-zinc-700/60'}`}
                      style={{ height: `${Math.max(8, Math.round(amp * 100))}%` }}
                    />
                  );
                })}
              </div>

              {/* Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <SliderControl
                  label="Trim Start"
                  valueLabel={`${params.trimStart.toFixed(1)}s`}
                  min={0}
                  max={Math.max(0.1, mainBuffer.duration - 0.1)}
                  step={0.1}
                  value={params.trimStart}
                  onChange={(v) => setParams((p) => ({ ...p, trimStart: Math.min(v, p.trimEnd - 0.1) }))}
                />
                <SliderControl
                  label="Trim End"
                  valueLabel={`${params.trimEnd.toFixed(1)}s`}
                  min={0.1}
                  max={mainBuffer.duration}
                  step={0.1}
                  value={params.trimEnd}
                  onChange={(v) => setParams((p) => ({ ...p, trimEnd: Math.max(v, p.trimStart + 0.1) }))}
                />
                <SliderControl
                  label="Speed"
                  valueLabel={`${params.speed.toFixed(2)}x`}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={params.speed}
                  onChange={(v) => setParams((p) => ({ ...p, speed: v }))}
                />
                <SliderControl
                  label="Volume"
                  valueLabel={`${Math.round(params.volume * 100)}%`}
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  value={params.volume}
                  onChange={(v) => setParams((p) => ({ ...p, volume: v }))}
                />
                <SliderControl
                  label="Bass"
                  valueLabel={`${params.bassDb > 0 ? '+' : ''}${params.bassDb} dB`}
                  min={-12}
                  max={12}
                  step={1}
                  value={params.bassDb}
                  onChange={(v) => setParams((p) => ({ ...p, bassDb: v }))}
                />
                <SliderControl
                  label="Treble"
                  valueLabel={`${params.trebleDb > 0 ? '+' : ''}${params.trebleDb} dB`}
                  min={-12}
                  max={12}
                  step={1}
                  value={params.trebleDb}
                  onChange={(v) => setParams((p) => ({ ...p, trebleDb: v }))}
                />
                <SliderControl
                  label="Reverb"
                  valueLabel={`${Math.round(params.reverb * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={params.reverb}
                  onChange={(v) => setParams((p) => ({ ...p, reverb: v }))}
                />
                <SliderControl
                  label="Fade In / Out"
                  valueLabel={`${params.fadeIn.toFixed(1)}s`}
                  min={0}
                  max={5}
                  step={0.1}
                  value={params.fadeIn}
                  onChange={(v) => setParams((p) => ({ ...p, fadeIn: v, fadeOut: v }))}
                />
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  className="min-h-[44px] px-5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 flex items-center gap-2 cursor-pointer"
                >
                  {isPlaying ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Stop Preview' : 'Preview Mix'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportWav()}
                  disabled={exporting}
                  className="min-h-[44px] px-5 rounded-xl bg-white/[0.08] border border-white/10 text-zinc-100 font-medium text-sm hover:bg-white/[0.14] disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>{exporting ? 'Exporting WAV...' : 'Export WAV'}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

const SliderControl: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <label className="space-y-1.5 block">
    <div className="flex items-center justify-between">
      <span className="text-zinc-400">{label}</span>
      <span className="font-mono text-zinc-200 tabular-nums">{valueLabel}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full drft-slider"
    />
  </label>
);
