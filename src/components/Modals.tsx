import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  Download,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  GenderPreference,
  MatchMode,
  ThemeMode,
  UserPreferences,
} from '../types/app';
import { INTEREST_OPTIONS, LANGUAGE_OPTIONS } from '../data/mockData';
import { CountryFlag } from './CountryFlag';

const REPORT_REASONS = [
  'Harassment or abusive language',
  'Inappropriate audio or messages',
  'Spam, scam, or suspicious links',
  'Underage user (under 18)',
  'Automated bot or recording',
];

/* Crisp vector gender symbols (no raw emojis) */
const MaleSymbol: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="10" cy="14" r="5.5" />
    <path d="M14 10l6-6" />
    <path d="M15 4h5v5" />
  </svg>
);

const FemaleSymbol: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="9" r="5.5" />
    <path d="M12 14.5V21" />
    <path d="M9 18h6" />
  </svg>
);

/* 1. Select Gender Modal (matches pasted_7.png) */
export const GenderModal: React.FC<{
  value: GenderPreference;
  mode: MatchMode;
  onConfirm: (gender: GenderPreference) => void;
  onCancel: () => void;
}> = ({ value, mode, onConfirm, onCancel }) => {
  const [selected, setSelected] = useState<GenderPreference>(value);

  const options: {
    id: GenderPreference;
    label: string;
    desc: string;
    icon: React.ReactNode;
    accentClass: string;
  }[] = [
    {
      id: 'any',
      label: 'Any',
      desc: 'Fastest global matching',
      icon: <Users size={18} strokeWidth={1.9} />,
      accentClass: 'is-any',
    },
    {
      id: 'male',
      label: 'Male',
      desc: 'Prioritize male partners',
      icon: <MaleSymbol size={18} />,
      accentClass: 'is-male',
    },
    {
      id: 'female',
      label: 'Female',
      desc: 'Prioritize female partners',
      icon: <FemaleSymbol size={18} />,
      accentClass: 'is-female',
    },
  ];

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label="Select Gender" onClick={onCancel}>
      <div className="sheet-panel sheet-panel--gender" id="gender-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />

        <div className="gender-header-icons" aria-hidden="true">
          <span className="gender-badge-icon is-male"><MaleSymbol size={20} /></span>
          <span className="gender-badge-icon is-female"><FemaleSymbol size={20} /></span>
        </div>

        <h3 className="sheet-title sheet-title--center">Select Gender</h3>
        <p className="sheet-sub sheet-sub--center">
          Choose who you want to {mode === 'voice' ? 'voice call' : 'chat'} with
        </p>

        <div className="gender-options-list">
          {options.map((opt) => {
            const active = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                id={`gender-opt-${opt.id}`}
                className={`gender-option-row ${active ? 'is-selected' : ''}`}
                onClick={() => setSelected(opt.id)}
              >
                <span className="gender-opt-left">
                  <span className={`gender-opt-icon ${opt.accentClass}`}>{opt.icon}</span>
                  <span className="gender-opt-text">
                    <strong>{opt.label}</strong>
                    <small>{opt.desc}</small>
                  </span>
                </span>
                <span className={`radio-dot ${active ? 'is-selected' : ''}`}>
                  {active && <span className="radio-dot-core" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="sheet-stack-actions">
          <button
            type="button"
            id="btn-gender-confirm"
            className="btn-primary btn-block"
            onClick={() => onConfirm(selected)}
          >
            Confirm
          </button>
          <button
            type="button"
            id="btn-gender-cancel"
            className="btn-secondary btn-block"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Quick Match (+) Bottom Sheet — Two Clear Options */
export const QuickMatchSheet: React.FC<{
  onVoiceCall: () => void;
  onTextChat: () => void;
  onOpenMatchSettings: () => void;
  onClose: () => void;
}> = ({ onVoiceCall, onTextChat, onOpenMatchSettings, onClose }) => (
  <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label="Start new conversation" onClick={onClose}>
    <div className="sheet-panel" id="quick-match-sheet" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true" />
      <div className="sheet-head">
        <div>
          <h3 className="sheet-title">New Match</h3>
          <p className="sheet-sub">Connect instantly with someone new</p>
        </div>
        <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="quick-sheet-list">
        <button
          type="button"
          id="sheet-opt-voice"
          className="quick-sheet-option"
          onClick={() => {
            onClose();
            onVoiceCall();
          }}
        >
          <span className="quick-sheet-icon is-emerald">
            <Phone size={19} strokeWidth={2} />
          </span>
          <span className="quick-sheet-meta">
            <strong>Random Voice Call</strong>
            <small>Private encrypted audio call in seconds</small>
          </span>
          <ChevronRight size={17} className="muted-icon" />
        </button>

        <button
          type="button"
          id="sheet-opt-chat"
          className="quick-sheet-option"
          onClick={() => {
            onClose();
            onTextChat();
          }}
        >
          <span className="quick-sheet-icon">
            <MessageSquare size={19} strokeWidth={2} />
          </span>
          <span className="quick-sheet-meta">
            <strong>Random Text Chat</strong>
            <small>Live real-time messaging with zero sign-up</small>
          </span>
          <ChevronRight size={17} className="muted-icon" />
        </button>
      </div>

      <button
        type="button"
        className="sheet-inline-link"
        onClick={() => {
          onClose();
          onOpenMatchSettings();
        }}
      >
        <SlidersHorizontal size={14} />
        <span>Customize match filters</span>
      </button>
    </div>
  </div>
);

/* 3. Profile Quick-Options Sheet */
export const ProfileSheet: React.FC<{
  theme: ThemeMode;
  country: string;
  onToggleTheme: () => void;
  onOpenMatchSettings: () => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onReturnLanding: () => void;
  onClose: () => void;
}> = ({
  theme,
  country,
  onToggleTheme,
  onOpenMatchSettings,
  onOpenHistory,
  onOpenRules,
  onReturnLanding,
  onClose,
}) => (
  <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label="Account profile" onClick={onClose}>
    <div className="sheet-panel" id="profile-sheet" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true" />
      <div className="sheet-head">
        <div className="profile-sheet-id">
          <div className="profile-sheet-avatar">
            <User size={22} strokeWidth={1.9} />
          </div>
          <div>
            <h3 className="sheet-title" style={{ marginBottom: 2 }}>Guest Profile</h3>
            <div className="profile-sheet-sub">
              <CountryFlag country={country} size="sm" />
              <span>{country}</span>
              <span className="meta-dot">·</span>
              <span className="text-emerald">Trust 98/100</span>
            </div>
          </div>
        </div>
        <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-list-group">
        <button
          type="button"
          className="sheet-list-row"
          onClick={() => {
            onClose();
            onOpenMatchSettings();
          }}
        >
          <span className="sheet-row-left">
            <SlidersHorizontal size={17} />
            <span>Match Settings</span>
          </span>
          <ChevronRight size={16} className="muted-icon" />
        </button>

        <button
          type="button"
          className="sheet-list-row"
          onClick={() => {
            onClose();
            onOpenHistory();
          }}
        >
          <span className="sheet-row-left">
            <Clock size={17} />
            <span>Call &amp; Chat History</span>
          </span>
          <ChevronRight size={16} className="muted-icon" />
        </button>

        <button
          type="button"
          className="sheet-list-row"
          onClick={onToggleTheme}
        >
          <span className="sheet-row-left">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </span>
          <span className={`toggle-switch ${theme === 'dark' ? 'is-on' : ''}`} />
        </button>

        <button
          type="button"
          className="sheet-list-row"
          onClick={() => {
            onClose();
            onOpenRules();
          }}
        >
          <span className="sheet-row-left">
            <ShieldCheck size={17} />
            <span>Safety &amp; Guidelines</span>
          </span>
          <ChevronRight size={16} className="muted-icon" />
        </button>

        <button
          type="button"
          className="sheet-list-row is-danger"
          onClick={() => {
            onClose();
            onReturnLanding();
          }}
        >
          <span className="sheet-row-left">
            <LogOut size={17} />
            <span>Return to Landing Page</span>
          </span>
        </button>
      </div>
    </div>
  </div>
);

/* 4. Report Modal */
export const ReportModal: React.FC<{
  partnerName: string;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}> = ({ partnerName, onClose, onSubmit }) => {
  const [selected, setSelected] = useState(REPORT_REASONS[0]);

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet-panel" id="report-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <div>
            <h3 className="sheet-title sheet-title--danger">
              <AlertTriangle size={18} />
              <span>Report {partnerName}</span>
            </h3>
            <p className="sheet-sub">
              Disconnected immediately and blocked from future matches.
            </p>
          </div>
          <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="sheet-list-group">
          {REPORT_REASONS.map((reason) => {
            const active = selected === reason;
            return (
              <button
                key={reason}
                type="button"
                className={`sheet-list-row ${active ? 'is-selected' : ''}`}
                onClick={() => setSelected(reason)}
              >
                <span>{reason}</span>
                <span className={`radio-dot is-danger ${active ? 'is-selected' : ''}`}>
                  {active && <Check size={11} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="sheet-dual-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={() => onSubmit(selected)}
          >
            Report &amp; Skip
          </button>
        </div>
      </div>
    </div>
  );
};

/* 5. Rules Modal */
export const RulesModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true" />
      <div className="sheet-head">
        <h3 className="sheet-title">
          <ShieldCheck size={18} className="text-emerald" />
          <span>Rules &amp; Safety</span>
        </h3>
        <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="sheet-list-group">
        <div className="sheet-info-row">
          <strong>18+ Only</strong>
          <span>You must be 18 or older to join voice calls or text chats.</span>
        </div>
        <div className="sheet-info-row">
          <strong>Respectful Conversations</strong>
          <span>Harassment, hate speech, or abuse triggers automatic isolation.</span>
        </div>
        <div className="sheet-info-row">
          <strong>Private &amp; Ephemeral</strong>
          <span>Voice audio is encrypted and stranger chats vanish on disconnect.</span>
        </div>
      </div>

      <button type="button" className="btn-primary btn-block" style={{ marginTop: 14 }} onClick={onClose}>
        I Understand
      </button>
    </div>
  </div>
);

/* 6. Device-Aware Install Modal */
export const InstallModal: React.FC<{
  platform: string;
  isInstalled: boolean;
  canPromptNative: boolean;
  onTriggerNative: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onClose: () => void;
}> = ({ platform, isInstalled, canPromptNative, onTriggerNative, onClose }) => {
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const isIos = platform === 'ios-safari' || platform === 'ios-other';
  const isAndroid = platform === 'android-chrome';
  const isMacSafari = platform === 'desktop-safari';

  const steps = isIos
    ? [
        'Open Talk2Stranger in Safari',
        'Tap the Share icon in the bottom bar',
        'Tap "Add to Home Screen" then Add',
      ]
    : isAndroid
      ? [
          'Tap the Menu icon in Chrome (top right)',
          'Tap "Install app" or "Add to Home screen"',
          'Confirm Install to add it to your apps',
        ]
      : isMacSafari
        ? [
            'Click File in the top Safari menu bar',
            'Select "Add to Dock..."',
            'Click Add to run as a standalone app',
          ]
        : [
            'Click the Install icon in your browser address bar',
            'Or open Menu -> Save & Share -> Install Talk2Stranger',
            'Launches in its own window from your Desktop or Taskbar',
          ];

  const handleInstallClick = async () => {
    const res = await onTriggerNative();
    if (res === 'accepted') {
      setStatusNote('Installing Talk2Stranger on your device...');
    } else if (res === 'dismissed') {
      setStatusNote('You can install anytime from the top bar.');
    }
  };

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet-panel" id="install-app-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <div>
            <h3 className="sheet-title">
              <Download size={18} className="text-emerald" />
              <span>Install Talk2Stranger</span>
            </h3>
            <p className="sheet-sub">
              {isInstalled
                ? 'Talk2Stranger is already installed on this device.'
                : 'Add Talk2Stranger for a fast, full-screen app experience.'}
            </p>
          </div>
          <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!isInstalled && (
          <div className="sheet-list-group">
            {steps.map((step, idx) => (
              <div key={step} className="sheet-step-row">
                <span className="sheet-step-index">{idx + 1}</span>
                <span>{step}</span>
              </div>
            ))}
          </div>
        )}

        {statusNote && (
          <p className="text-emerald" style={{ fontSize: 12.5, fontWeight: 500, marginTop: 10 }}>
            {statusNote}
          </p>
        )}

        <div className={canPromptNative && !isInstalled ? 'sheet-dual-actions' : 'sheet-stack-actions'}>
          {canPromptNative && !isInstalled && (
            <button
              type="button"
              id="btn-native-install-trigger"
              className="btn-primary"
              onClick={() => void handleInstallClick()}
            >
              Install Now
            </button>
          )}
          <button
            type="button"
            className={canPromptNative && !isInstalled ? 'btn-secondary' : 'btn-primary btn-block'}
            onClick={onClose}
          >
            {isInstalled ? 'Close' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* 7. Legacy Quick Preferences Modal (still wired where needed) */
export const PreferencesModal: React.FC<{
  prefs: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onClose: () => void;
}> = ({ prefs, onUpdate, onClose }) => {
  const toggleInterest = (tag: string) => {
    const exists = prefs.interests.includes(tag);
    const next = exists
      ? prefs.interests.filter((t) => t !== tag)
      : [...prefs.interests, tag].slice(0, 6);
    onUpdate({ interests: next });
  };

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <h3 className="sheet-title">Quick Filters</h3>
          <button type="button" className="icon-btn-flat" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="field-row-card">
          <span>Language</span>
          <select
            value={prefs.language}
            onChange={(e) => onUpdate({ language: e.target.value })}
            className="inline-select"
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        <div style={{ marginTop: 14 }}>
          <div className="field-label">Interests (up to 6)</div>
          <div className="chip-wrap">
            {INTEREST_OPTIONS.map((tag) => {
              const active = prefs.interests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  className={`chip-btn ${active ? 'is-active' : ''}`}
                  onClick={() => toggleInterest(tag)}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <button type="button" className="btn-primary btn-block" style={{ marginTop: 16 }} onClick={onClose}>
          Save Preferences
        </button>
      </div>
    </div>
  );
};
