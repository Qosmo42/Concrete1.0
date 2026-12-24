import React, { useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Mic,
  MicOff,
  MoreVertical,
  PhoneOff,
  SkipForward,
  User,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import type { StrangerProfile, ThemeMode } from '../types/app';
import { BrandLogo } from './BrandLogo';
import { CountryFlag } from './CountryFlag';
import { SmoothVoiceWave } from './SmoothVoiceWave';

interface VoiceCallScreenProps {
  partner: StrangerProfile;
  theme: ThemeMode;
  callSeconds: number;
  muted: boolean;
  speakerOn: boolean;
  anonymousAvatarMode: boolean;
  friendRequested: boolean;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onEndCall: () => void;
  onNextStranger: () => void;
  onOpenReport: () => void;
  onSwitchToChat: () => void;
  onAddFriend: () => void;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export const VoiceCallScreen: React.FC<VoiceCallScreenProps> = ({
  partner,
  theme,
  callSeconds,
  muted,
  speakerOn,
  anonymousAvatarMode,
  friendRequested,
  onToggleMute,
  onToggleSpeaker,
  onEndCall,
  onNextStranger,
  onOpenReport,
  onSwitchToChat,
  onAddFriend,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div
      className={`call-screen ${theme === 'dark' ? 'is-dark' : 'is-light'}`}
      id="voice-call-screen"
    >
      {/* Top Bar */}
      <header className="call-header">
        <button
          type="button"
          className="icon-btn-flat"
          aria-label="Open Text Chat while On call"
          title="Open Text Chat"
          onClick={onSwitchToChat}
        >
          <ChevronLeft size={20} />
        </button>

        <BrandLogo greenWave />

        <button
          type="button"
          id="btn-call-options"
          className="icon-btn-flat"
          aria-label="Call options"
          onClick={() => setSheetOpen(true)}
        >
          <MoreVertical size={19} />
        </button>
      </header>

      {/* Center Caller Portrait (exact pasted_2.png right + clean country flag) */}
      <section className="call-body">
        <div className={`call-avatar-frame ${muted ? 'is-muted' : ''}`}>
          {anonymousAvatarMode ? (
            <div className="call-avatar-anon">
              <User size={54} strokeWidth={1.6} />
            </div>
          ) : (
            <img
              src={partner.avatar}
              alt={partner.name}
              className="call-avatar-photo"
            />
          )}
        </div>

        <h2 className="call-name">
          {anonymousAvatarMode ? partner.anonymousLabel : partner.name}
        </h2>

        <div className="call-country-tag">
          <CountryFlag country={partner.country} size="sm" />
          <span>{partner.country}</span>
        </div>

        <div className="call-status-line" id="on-call-status-badge">
          <span className="dot-online" />
          <span>On call</span>
        </div>

        <div className="call-timer" id="call-duration-timer">
          {formatDuration(callSeconds)}
        </div>
      </section>

      {/* Footer: Subtle Live Waveform + Speaker Chip + Harmonized 4 Controls (pasted_5.png) */}
      <footer className="call-footer">
        <div className="call-wave-wrap">
          <SmoothVoiceWave muted={muted} />
        </div>

        <button
          type="button"
          id="btn-call-speaker-quick"
          className={`call-speaker-chip ${speakerOn ? 'is-active' : ''}`}
          onClick={onToggleSpeaker}
        >
          <Volume2 size={15} />
          <span>{speakerOn ? 'Speaker On' : 'Speaker Off'}</span>
        </button>

        <div className="call-controls-row">
          <div className="call-ctrl">
            <button
              type="button"
              id="btn-call-mute"
              className={`call-ctrl-btn ${muted ? 'is-active' : ''}`}
              aria-label={muted ? 'Unmute' : 'Mute'}
              onClick={onToggleMute}
            >
              {muted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <span>{muted ? 'Muted' : 'Mute'}</span>
          </div>

          <div className="call-ctrl">
            <button
              type="button"
              id="btn-call-end"
              className="call-ctrl-btn is-end"
              aria-label="End Call"
              onClick={onEndCall}
            >
              <PhoneOff size={20} />
            </button>
            <span>End</span>
          </div>

          <div className="call-ctrl">
            <button
              type="button"
              id="btn-call-next"
              className="call-ctrl-btn"
              aria-label="Next Stranger"
              onClick={onNextStranger}
            >
              <SkipForward size={20} />
            </button>
            <span>Next</span>
          </div>

          <div className="call-ctrl">
            <button
              type="button"
              id="btn-call-report"
              className="call-ctrl-btn"
              aria-label="Report User"
              onClick={onOpenReport}
            >
              <AlertCircle size={20} />
            </button>
            <span>Report</span>
          </div>
        </div>
      </footer>

      {/* More Options Bottom Sheet (exact pasted_6.png) */}
      {sheetOpen && (
        <div
          className="sheet-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Call options"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="sheet-panel call-options-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-head">
              <h3 className="sheet-title">Call Options</h3>
              <button
                type="button"
                className="icon-btn-flat"
                aria-label="Close call options"
                onClick={() => setSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="sheet-list-group">
              <button type="button" className="sheet-list-row" onClick={onToggleMute}>
                <span className="sheet-row-left">
                  {muted ? <MicOff size={18} /> : <Mic size={18} />}
                  <span>Mute / Unmute</span>
                </span>
                <span className={`toggle-switch ${!muted ? 'is-on' : ''}`} />
              </button>

              <button type="button" className="sheet-list-row" onClick={onToggleSpeaker}>
                <span className="sheet-row-left">
                  <Volume2 size={18} />
                  <span>Speaker On / Off</span>
                </span>
                <span className={`toggle-switch ${speakerOn ? 'is-on' : ''}`} />
              </button>

              <button
                type="button"
                id="btn-call-to-chat"
                className="sheet-list-row"
                onClick={() => {
                  setSheetOpen(false);
                  onSwitchToChat();
                }}
              >
                <span className="sheet-row-left">
                  <MessageSquare size={18} />
                  <span>Open Text Chat</span>
                </span>
                <ChevronRight size={16} className="muted-icon" />
              </button>

              <button
                type="button"
                className="sheet-list-row"
                onClick={() => {
                  onAddFriend();
                  setSheetOpen(false);
                }}
              >
                <span className="sheet-row-left">
                  <UserPlus size={18} />
                  <span>{friendRequested ? 'Friend Request Sent' : 'Add Friend'}</span>
                </span>
                <ChevronRight size={16} className="muted-icon" />
              </button>

              <button
                type="button"
                className="sheet-list-row is-danger"
                onClick={() => {
                  setSheetOpen(false);
                  onOpenReport();
                }}
              >
                <span className="sheet-row-left">
                  <AlertCircle size={18} />
                  <span>Report User</span>
                </span>
                <ChevronRight size={16} className="muted-icon" />
              </button>

              <button
                type="button"
                className="sheet-list-row is-danger"
                onClick={() => {
                  setSheetOpen(false);
                  onEndCall();
                }}
              >
                <span className="sheet-row-left">
                  <PhoneOff size={18} />
                  <span>End Call</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
