import React, { useRef, useState } from 'react';
import {
  Check,
  Lock,
  Palette,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DRFT_MODELS,
  GRADIENT_PRESETS,
  type AppSettings,
  type LanguageCode,
} from '../types';
import { LANGUAGES } from '../lib/languages';
import { hashPin } from '../lib/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSetBackgroundImage: (dataUrl: string | null) => Promise<void>;
  onClearChats: () => Promise<void>;
  onLockNow: () => void;
}

export const SettingsView: React.FC<Props> = ({
  settings,
  onUpdateSettings,
  onSetBackgroundImage,
  onClearChats,
  onLockNow,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [clearConfirm, setClearConfirm] = useState(false);
  const bgFileRef = useRef<HTMLInputElement>(null);

  const handleSavePin = async () => {
    const clean = pinInput.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 6) {
      setPinMsg('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    const hashed = await hashPin(clean);
    onUpdateSettings({ pinEnabled: true, pinHash: hashed });
    setPinInput('');
    setPinMsg('PIN saved locally. After 7 wrong tries, app locks for 5 minutes.');
  };

  const handleDisablePin = () => {
    onUpdateSettings({ pinEnabled: false, pinHash: '' });
    setPinMsg('PIN lock disabled.');
  };

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setPinMsg('Please choose a background image under 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      await onSetBackgroundImage(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="h-full overflow-y-auto px-4 pt-6 pb-24 md:pb-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">Settings</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Free and unlimited. Chats and settings stay inside your browser.
          </p>
        </div>

        {/* PWA Install */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Install App</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Works offline for opening DRFT AI and reading saved chats.
            </p>
          </div>
          <div className="sm:w-48">
            <PWAInstallButton />
          </div>
        </section>

        {/* Chat Engine Info */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-zinc-100">Models</h2>
          </div>
          <p className="text-xs text-zinc-400">
            Chat runs through the DRFT AI server using the Gemini API key stored in Settings &gt; Secrets. No API key is needed or saved in your browser.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-400">
            {DRFT_MODELS.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-white/[0.08] bg-black/30 p-3 space-y-1"
              >
                <div className="font-semibold text-zinc-100">{m.name}</div>
                <div className="text-zinc-400">{m.subtitle}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Language & Voice */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-semibold text-zinc-100">Language &amp; Voice</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <label className="space-y-1.5">
              <span className="text-xs text-zinc-400">Reply Language</span>
              <select
                value={settings.language}
                onChange={(e) => onUpdateSettings({ language: e.target.value as LanguageCode })}
                className="w-full min-h-[44px] px-3 rounded-xl bg-black/40 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#12151B]">
                    {l.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center justify-between gap-3 pt-4 cursor-pointer min-h-[44px]">
              <span className="text-sm text-zinc-200">Auto-read replies aloud</span>
              <input
                type="checkbox"
                checked={settings.autoSpeak}
                onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                className="w-5 h-5 accent-amber-500"
              />
            </label>
          </div>
        </section>

        {/* Background Customization */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-zinc-100">Custom Background</h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['gradient', 'color', 'image'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ background: { ...settings.background, mode } })}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-medium capitalize transition cursor-pointer ${
                  settings.background.mode === mode
                    ? 'bg-amber-500 text-zinc-950 border-amber-500'
                    : 'bg-black/30 border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {settings.background.mode === 'gradient' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {GRADIENT_PRESETS.map((g) => {
                const active = settings.background.gradientId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        background: { ...settings.background, mode: 'gradient', gradientId: g.id },
                      })
                    }
                    className={`h-16 rounded-xl border p-3 text-left flex flex-col justify-end transition cursor-pointer ${
                      active ? 'border-amber-400 ring-1 ring-amber-400' : 'border-white/10 hover:border-white/25'
                    }`}
                    style={{ background: g.css }}
                  >
                    <span className="text-xs font-medium text-zinc-100 flex items-center justify-between">
                      <span>{g.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-amber-400" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {settings.background.mode === 'color' && (
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.background.color}
                onChange={(e) =>
                  onUpdateSettings({
                    background: { ...settings.background, mode: 'color', color: e.target.value },
                  })
                }
                className="w-12 h-12 rounded-xl border border-white/15 bg-transparent cursor-pointer"
              />
              <span className="font-mono text-sm text-zinc-300">{settings.background.color}</span>
            </div>
          )}

          {settings.background.mode === 'image' && (
            <div className="space-y-3">
              <input ref={bgFileRef} type="file" accept="image/*" onChange={handleBgUpload} className="hidden" />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => bgFileRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Image</span>
                </button>
                {settings.background.hasCustomImage && (
                  <button
                    type="button"
                    onClick={() => void onSetBackgroundImage(null)}
                    className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-zinc-300 hover:bg-white/[0.1] cursor-pointer"
                  >
                    Remove Image
                  </button>
                )}
              </div>
              <label className="block max-w-xs space-y-1">
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Dark overlay for readability</span>
                  <span className="tabular-nums">{Math.round(settings.background.imageOverlay * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.85}
                  step={0.05}
                  value={settings.background.imageOverlay}
                  onChange={(e) =>
                    onUpdateSettings({
                      background: { ...settings.background, imageOverlay: Number(e.target.value) },
                    })
                  }
                  className="w-full drft-slider"
                />
              </label>
            </div>
          )}
        </section>

        {/* PIN Lock */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-semibold text-zinc-100">PIN Lock</h2>
            </div>
            {settings.pinEnabled && (
              <button
                type="button"
                onClick={onLockNow}
                className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] text-xs font-medium text-zinc-100 hover:bg-white/[0.14] cursor-pointer"
              >
                Lock Now
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            After 7 wrong tries, the app locks for 5 minutes and shows a manual Emergency button to share your live location via WhatsApp (wa.me link).
          </p>

          <div className="flex flex-wrap gap-2 items-center">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder={settings.pinEnabled ? 'New 4-6 digit PIN' : 'Set 4-6 digit PIN'}
              className="min-h-[44px] w-48 px-3.5 rounded-xl bg-black/40 border border-white/10 text-sm text-zinc-100 font-mono tracking-widest focus:outline-none focus:border-amber-500/60"
            />
            <button
              type="button"
              onClick={() => void handleSavePin()}
              className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer"
            >
              {settings.pinEnabled ? 'Update PIN' : 'Enable PIN'}
            </button>
            {settings.pinEnabled && (
              <button
                type="button"
                onClick={handleDisablePin}
                className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-zinc-300 hover:bg-white/[0.1] cursor-pointer"
              >
                Disable PIN
              </button>
            )}
          </div>
          {pinMsg && <p className="text-xs text-emerald-400">{pinMsg}</p>}
        </section>

        {/* Privacy & Data Management */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#12161C]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Browser-Only Privacy</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Clear all saved chats stored in IndexedDB on this device.
              </p>
            </div>
          </div>
          {!clearConfirm ? (
            <button
              type="button"
              onClick={() => setClearConfirm(true)}
              className="min-h-[44px] px-4 rounded-xl border border-red-500/30 bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500/20 flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear All Chats</span>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onClearChats();
                  setClearConfirm(false);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-500 cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setClearConfirm(false)}
                className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
