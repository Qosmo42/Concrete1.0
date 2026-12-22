import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  MessageSquare,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api, getServerUrl, resolveAssetUrl, setServerUrl } from '../api';
import type { AppSettings } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
  onSyncCompleted?: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSettingsUpdated,
  onSyncCompleted,
}) => {
  const [agencyName, setAgencyName] = useState(settings.agencyName);
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState(
    settings.googleMapsApiKey
  );
  const [helplineNumber, setHelplineNumber] = useState(
    settings.helplineNumber || '+91 9477436206'
  );
  const [googleClientId, setGoogleClientId] = useState(
    settings.googleClientId || ''
  );
  const [whatsappTemplate, setWhatsappTemplate] = useState(
    settings.whatsappTemplate
  );
  const [defaultCountryCode, setDefaultCountryCode] = useState(
    settings.defaultCountryCode
  );
  const [googleSheetId, setGoogleSheetId] = useState(
    settings.googleSheetId || ''
  );
  const [googleSheetAutoSync, setGoogleSheetAutoSync] = useState(
    settings.googleSheetAutoSync !== 'false'
  );
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverUrl, setServerUrlInput] = useState(() => getServerUrl());

  useEffect(() => {
    setAgencyName(settings.agencyName);
    setGoogleMapsApiKey(settings.googleMapsApiKey);
    setHelplineNumber(settings.helplineNumber || '+91 9477436206');
    setGoogleClientId(settings.googleClientId || '');
    setWhatsappTemplate(settings.whatsappTemplate);
    setDefaultCountryCode(settings.defaultCountryCode);
    setGoogleSheetId(settings.googleSheetId || '');
    setGoogleSheetAutoSync(settings.googleSheetAutoSync !== 'false');
  }, [settings]);

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const { logoUrl } = await api.uploadLogo(file);
      onSettingsUpdated({ ...settings, logoUrl });
      setSavedMsg('App logo updated!');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload logo');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      setServerUrl(serverUrl);
      const res = await api.updateSettings({
        agencyName,
        googleMapsApiKey,
        helplineNumber,
        googleClientId,
        whatsappTemplate,
        defaultCountryCode,
        googleSheetId,
        googleSheetAutoSync: googleSheetAutoSync ? 'true' : 'false',
      });
      onSettingsUpdated(res.settings);
      setSavedMsg('Settings saved successfully!');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const res = await api.syncGoogleSheet(googleSheetId);
      if (res.ok) {
        setSavedMsg(
          `2-Way Sync complete! Pushed: ${res.pushed}, Pulled: ${res.pulled}, New from Sheet: ${res.createdFromSheet}`
        );
        if (onSyncCompleted) await onSyncCompleted();
      } else {
        setErrorMsg(res.error || 'Sync failed');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google Sheet sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4" />
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* App Logo Upload */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">App Logo & Branding</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Your uploaded Big Boss Digital Marketing logo is active across the app. You can replace it anytime.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="h-20 w-20 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
            <img
              src={resolveAssetUrl(settings.logoUrl || '/logo.jpg')}
              alt="App Logo"
              onError={(e) => {
                e.currentTarget.src = '/logo.jpg';
              }}
              className="h-full w-full object-contain"
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#133866]">
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {uploading ? 'Uploading...' : 'Upload New Logo'}
            <input
              type="file"
              accept="image/*"
              onChange={handleLogoChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Google Sheets 2-Way Sync */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Google Sheets 2-Way Sync
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Full bidirectional sync between this app and your Google Sheet (runs automatically every 20s and on every lead edit).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {googleSheetId && (
              <a
                href={`https://docs.google.com/spreadsheets/d/${googleSheetId}/edit`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Sheet
              </a>
            )}
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing || !googleSheetId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Connected Google Sheet ID
            </label>
            <input
              type="text"
              value={googleSheetId}
              onChange={(e) => setGoogleSheetId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-xs outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={googleSheetAutoSync}
                onChange={(e) => setGoogleSheetAutoSync(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Always Auto-Sync (20s)
            </label>
          </div>
        </div>
        {settings.lastSheetSyncAt && (
          <p className="text-[11px] text-slate-500">
            Last synced: {new Date(settings.lastSheetSyncAt).toLocaleString()}
          </p>
        )}
      </div>

      {/* Google Maps & WhatsApp Config */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Backend Server URL (for Mobile APK)
          </label>
          <input
            type="url"
            value={serverUrl}
            onChange={(e) => setServerUrlInput(e.target.value)}
            placeholder="http://192.168.31.210:4000"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Used by the Android APK to sync leads, attendance, and uploads. Leave blank on desktop web.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Agency / App Name
          </label>
          <input
            type="text"
            value={agencyName}
            onChange={(e) => setAgencyName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Helpline Number (Call &amp; WhatsApp)
          </label>
          <input
            type="tel"
            value={helplineNumber}
            onChange={(e) => setHelplineNumber(e.target.value)}
            placeholder="+91 9477436206"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <KeyRound className="h-3.5 w-3.5 text-blue-600" />
            Google Maps JavaScript API Key
          </label>
          <input
            type="text"
            value={googleMapsApiKey}
            onChange={(e) => setGoogleMapsApiKey(e.target.value)}
            placeholder="AIzaSy... (leave blank to use interactive OpenStreetMap fallback)"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            When configured, the Map tab automatically switches to live Google Maps with custom status pins.
          </p>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
            Google OAuth Client ID (for Automatic Gmail Login)
          </label>
          <input
            type="text"
            value={googleClientId}
            onChange={(e) => setGoogleClientId(e.target.value)}
            placeholder="1234567890-xxxx.apps.googleusercontent.com"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Enables Google One-Tap &amp; Sign in with Google across the app.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Default Country Code
            </label>
            <input
              type="text"
              value={defaultCountryCode}
              onChange={(e) => setDefaultCountryCode(e.target.value)}
              placeholder="91"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
              WhatsApp Message Template
            </label>
            <textarea
              rows={3}
              value={whatsappTemplate}
              onChange={(e) => setWhatsappTemplate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-blue-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Placeholders: <code>{'{{name}}'}</code>,{' '}
              <code>{'{{company}}'}</code>, <code>{'{{service}}'}</code>
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Configuration
          </button>
        </div>
      </form>
    </div>
  );
};
