import { useEffect, useState } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { AppSettings, GestureClassConfig } from '../types/caregesture';
import { DEFAULT_GESTURE_CLASSES, DEFAULT_SETTINGS } from '../data/defaults';
import { speakMessage } from '../utils/storage';

interface SettingsPageProps {
  gestures: GestureClassConfig[];
  settings: AppSettings;
  onUpdateGestures: (next: GestureClassConfig[]) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onResetAllData: () => void;
}

export function SettingsPage({
  gestures,
  settings,
  onUpdateGestures,
  onUpdateSettings,
  onResetAllData,
}: SettingsPageProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
  }, []);

  const updateGestureField = <K extends keyof GestureClassConfig>(
    id: GestureClassConfig['id'],
    key: K,
    value: GestureClassConfig[K]
  ) => {
    onUpdateGestures(gestures.map((g) => (g.id === id ? { ...g, [key]: value } : g)));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">
              Recognition Reliability Rules
            </h2>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Implements Section 16 confidence, stability window (~1.0s), release, pending deduplication, and cooldown rules.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-slate-700 mb-1">
                Non-Identifiable Session Label
              </label>
              <input
                type="text"
                value={settings.sessionLabel}
                onChange={(e) => onUpdateSettings({ ...settings, sessionLabel: e.target.value })}
                placeholder="Session-01"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] font-mono"
              />
              <p className="text-[11.5px] text-slate-400 mt-0.5">
                Never enter patient names, room numbers, or medical identifiers.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="font-medium text-slate-700">Confidence Threshold</span>
                <span className="font-mono tabular-nums">{Math.round(settings.confidenceThreshold * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.45}
                max={0.95}
                step={0.01}
                value={settings.confidenceThreshold}
                onChange={(e) => onUpdateSettings({ ...settings, confidenceThreshold: Number(e.target.value) })}
                className="w-full accent-[#0D7A75]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="font-medium text-slate-700">Stability Window (Time)</span>
                <span className="font-mono tabular-nums">{(settings.stabilityWindowMs / 1000).toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={300}
                max={2500}
                step={100}
                value={settings.stabilityWindowMs}
                onChange={(e) => onUpdateSettings({ ...settings, stabilityWindowMs: Number(e.target.value) })}
                className="w-full accent-[#0D7A75]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="font-medium text-slate-700">Stability Window (Frames)</span>
                <span className="font-mono tabular-nums">{settings.stabilityFrames} frames</span>
              </div>
              <input
                type="range"
                min={3}
                max={25}
                step={1}
                value={settings.stabilityFrames}
                onChange={(e) => onUpdateSettings({ ...settings, stabilityFrames: Number(e.target.value) })}
                className="w-full accent-[#0D7A75]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="font-medium text-slate-700">Cooldown Duration</span>
                <span className="font-mono tabular-nums">{settings.cooldownSeconds}s</span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                step={1}
                value={settings.cooldownSeconds}
                onChange={(e) => onUpdateSettings({ ...settings, cooldownSeconds: Number(e.target.value) })}
                className="w-full accent-[#0D7A75]"
              />
            </div>

            <label className="flex items-center justify-between pt-2 border-t border-slate-100 cursor-pointer text-[13px]">
              <span className="font-medium text-slate-700">Require Neutral / No-Hand release before repeat</span>
              <input
                type="checkbox"
                checked={settings.requireReleaseBetweenRepeats}
                onChange={(e) => onUpdateSettings({ ...settings, requireReleaseBetweenRepeats: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer text-[13px]">
              <span className="font-medium text-slate-700">Suppress duplicate while request is PENDING</span>
              <input
                type="checkbox"
                checked={settings.suppressDuplicateWhilePending}
                onChange={(e) => onUpdateSettings({ ...settings, suppressDuplicateWhilePending: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer text-[13px]">
              <span className="font-medium text-slate-700">Mirror webcam preview horizontally</span>
              <input
                type="checkbox"
                checked={settings.mirrorCamera}
                onChange={(e) => onUpdateSettings({ ...settings, mirrorCamera: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">
              Offline Audio &amp; Speech Output
            </h2>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Speech errors never interrupt request creation. Uses local browser speech synthesis only.
            </p>
          </div>
          <div className="space-y-4">
            <label className="flex items-center justify-between cursor-pointer text-[13.5px]">
              <span className="font-medium text-slate-700">Enable text-to-speech</span>
              <input
                type="checkbox"
                checked={settings.speechEnabled}
                onChange={(e) => onUpdateSettings({ ...settings, speechEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer text-[13.5px]">
              <span className="font-medium text-slate-700">Enable subtle chime alert</span>
              <input
                type="checkbox"
                checked={settings.chimeEnabled}
                onChange={(e) => onUpdateSettings({ ...settings, chimeEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>
            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="font-medium text-slate-700">Speech Rate</span>
                <span className="font-mono tabular-nums">{settings.speechRate.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.3}
                step={0.05}
                value={settings.speechRate}
                onChange={(e) => onUpdateSettings({ ...settings, speechRate: Number(e.target.value) })}
                className="w-full accent-[#0D7A75]"
              />
            </div>
            {voices.length > 0 && (
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Voice</label>
                <select
                  value={settings.speechVoiceName}
                  onChange={(e) => onUpdateSettings({ ...settings, speechVoiceName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] bg-white"
                >
                  <option value="">Browser Default</option>
                  {voices.map((v) => (
                    <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => speakMessage('CareGesture speech output is ready.', settings.speechRate, settings.speechVoiceName)}
              className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              Test Speech Output
            </button>
          </div>
        </section>
      </div>

      {/* Configurable Gesture Mappings */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">Configurable Gesture Mappings</h2>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Adapt gestures and labels to each participant&apos;s comfort and mobility.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateGestures(DEFAULT_GESTURE_CLASSES);
              onUpdateSettings(DEFAULT_SETTINGS);
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>
        <div className="divide-y divide-slate-100">
          {gestures.map((g) => (
            <div key={g.id} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3">
                <label className="block text-[11.5px] text-slate-500 mb-1">Display Label ({g.id})</label>
                <input
                  value={g.label}
                  onChange={(e) => updateGestureField(g.id, 'label', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-medium"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11.5px] text-slate-500 mb-1">Caregiver Message</label>
                <input
                  value={g.caregiverMessage}
                  onChange={(e) => updateGestureField(g.id, 'caregiverMessage', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px]"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11.5px] text-slate-500 mb-1">Suggested Gesture Cue</label>
                <input
                  value={g.gestureHint}
                  onChange={(e) => updateGestureField(g.id, 'gestureHint', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px]"
                />
              </div>
              <div className="md:col-span-1 flex md:flex-col items-center md:items-end justify-between md:pt-5">
                <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={g.enabled}
                    onChange={(e) => updateGestureField(g.id, 'enabled', e.target.checked)}
                    className="w-4 h-4 accent-[#0D7A75]"
                  />
                  <span>On</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Local Data Reset */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">Reset All Local Data</h3>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Clears dataset samples, trained models, requests, and live trials stored in this browser.
          </p>
        </div>
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-[13px] font-medium cursor-pointer"
          >
            Reset Local Data
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onResetAllData();
                setConfirmReset(false);
              }}
              className="px-4 py-2 rounded-lg bg-red-700 text-white text-[13px] font-medium cursor-pointer"
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-[13px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
