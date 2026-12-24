import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Paperclip,
  Phone,
  Send,
  SkipForward,
  Smile,
  UserPlus,
} from 'lucide-react';
import type { ChatMessage, StrangerProfile, ThemeMode } from '../types/app';
import { APP_IMAGES } from '../assets/images';
import { CountryFlag } from './CountryFlag';

interface ChatScreenProps {
  partner: StrangerProfile;
  isFriend: boolean;
  theme: ThemeMode;
  messages: ChatMessage[];
  isPartnerTyping: boolean;
  isOnCallInBackground: boolean;
  callSeconds: number;
  friendRequested: boolean;
  onBack: () => void;
  onSendMessage: (text: string) => void;
  onTypingChange?: (typing: boolean) => void;
  onSendDemoPhoto: () => void;
  onStartVoiceCall: () => void;
  onReturnToCall: () => void;
  onNextStranger: () => void;
  onOpenReport: () => void;
  onAddFriend: () => void;
}

const QUICK_EMOJIS = ['👋', '😊', '😂', '❤️', '👍', '🎧', '✨', '🌍'];

function formatMiniTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({
  partner,
  isFriend,
  theme,
  messages,
  isPartnerTyping,
  isOnCallInBackground,
  callSeconds,
  friendRequested,
  onBack,
  onSendMessage,
  onTypingChange,
  onSendDemoPhoto,
  onStartVoiceCall,
  onReturnToCall,
  onNextStranger,
  onOpenReport,
  onAddFriend,
}) => {
  const [draft, setDraft] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isPartnerTyping]);

  const handleInputChange = (val: string) => {
    setDraft(val);
    if (!onTypingChange) return;
    onTypingChange(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onTypingChange?.(false);
    onSendMessage(cleaned);
    setDraft('');
    setShowEmoji(false);
  };

  return (
    <div
      className={`chat-screen ${isFriend ? 'is-friend' : 'is-stranger'} ${
        theme === 'dark' ? 'is-dark' : 'is-light'
      }`}
      id="chat-screen"
    >
      {/* Stranger Chat gets calm horizon backdrop wash (pasted_6.png); Friend Chat stays crisp minimal (pasted_2.png) */}
      {!isFriend && (
        <div className="chat-stranger-bg" aria-hidden="true">
          <img
            src={theme === 'dark' ? APP_IMAGES.lakeDark : APP_IMAGES.lakeLight}
            alt=""
            className="chat-stranger-img"
          />
          <div className="chat-stranger-fade" />
        </div>
      )}

      {/* Clean Messaging Header */}
      <header className="chat-header">
        <div className="chat-header-left">
          <button
            type="button"
            className="icon-btn-flat"
            aria-label="Back"
            onClick={onBack}
          >
            <ChevronLeft size={20} />
          </button>

          <div className="avatar-wrap">
            <img
              src={partner.avatar}
              alt={partner.name}
              className="avatar-img avatar-img--sm"
            />
            {partner.online && <span className="avatar-status-dot" />}
          </div>

          <div className="chat-peer-meta">
            <div className="chat-peer-name">
              <span>{partner.name}</span>
              <CountryFlag country={partner.country} size="sm" />
            </div>
            <div className="chat-peer-status">
              <span className="dot-online" style={{ width: 6, height: 6 }} />
              <span>{isOnCallInBackground ? 'On call' : 'Online'}</span>
            </div>
          </div>
        </div>

        <div className="chat-header-actions">
          <button
            type="button"
            id="btn-chat-start-call"
            className="icon-btn-flat"
            aria-label="Voice Call"
            title={isOnCallInBackground ? 'Return to Voice Call' : 'Voice Call'}
            onClick={isOnCallInBackground ? onReturnToCall : onStartVoiceCall}
          >
            <Phone size={18} />
          </button>

          {!isFriend && (
            <button
              type="button"
              id="btn-chat-next"
              className="icon-btn-flat"
              aria-label="Next Stranger"
              title="Next Stranger"
              onClick={onNextStranger}
            >
              <SkipForward size={18} />
            </button>
          )}

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="icon-btn-flat"
              aria-label="Chat options"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <MoreVertical size={18} />
            </button>

            {menuOpen && (
              <div className="dropdown-card">
                {!isFriend && (
                  <button
                    type="button"
                    className="dropdown-row"
                    onClick={() => {
                      onAddFriend();
                      setMenuOpen(false);
                    }}
                  >
                    <span className="sheet-row-left">
                      <UserPlus size={16} />
                      <span>{friendRequested ? 'Request Sent' : 'Add Friend'}</span>
                    </span>
                    <ChevronRight size={14} className="muted-icon" />
                  </button>
                )}
                {isFriend && (
                  <button
                    type="button"
                    className="dropdown-row"
                    onClick={() => {
                      onStartVoiceCall();
                      setMenuOpen(false);
                    }}
                  >
                    <span className="sheet-row-left">
                      <Phone size={16} />
                      <span>Start Voice Call</span>
                    </span>
                    <ChevronRight size={14} className="muted-icon" />
                  </button>
                )}
                <button
                  type="button"
                  className="dropdown-row is-danger"
                  onClick={() => {
                    onOpenReport();
                    setMenuOpen(false);
                  }}
                >
                  <span className="sheet-row-left">
                    <AlertCircle size={16} />
                    <span>Report User</span>
                  </span>
                  <ChevronRight size={14} className="muted-icon" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Active Background Call Bar */}
      {isOnCallInBackground && (
        <button
          type="button"
          className="call-active-bar"
          id="banner-return-to-call"
          onClick={onReturnToCall}
        >
          <span className="call-active-left">
            <span className="dot-online" />
            <span>On call · {formatMiniTimer(callSeconds)}</span>
          </span>
          <span className="call-active-return">Return</span>
        </button>
      )}

      {/* Messages Stream */}
      <div className="chat-messages">
        {messages.map((msg) => {
          if (msg.sender === 'system') {
            return (
              <div key={msg.id} className="chat-system-note">
                {msg.text}
              </div>
            );
          }

          const isMe = msg.sender === 'me';
          return (
            <div key={msg.id} className={`msg-row ${isMe ? 'is-me' : 'is-peer'}`}>
              <div className="msg-bubble">
                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Shared photo"
                    className="msg-photo-frame"
                  />
                )}
                <div className="msg-line">
                  {msg.text && <span className="msg-text">{msg.text}</span>}
                  <span className="msg-meta">
                    <span>{msg.time}</span>
                    {isMe && (
                      <CheckCheck
                        size={13}
                        strokeWidth={2}
                        className="msg-read-tick"
                        aria-label="Read"
                      />
                    )}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {isPartnerTyping && (
          <div className="typing-indicator">
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>{partner.name} is typing</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Fixed Clean Composer */}
      <div className="chat-composer-bar">
        {showEmoji && (
          <div className="emoji-picker-strip">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                className="emoji-item"
                onClick={() => setDraft((prev) => `${prev}${em}`)}
              >
                {em}
              </button>
            ))}
          </div>
        )}

        <form className="chat-composer-form" onSubmit={handleSubmit}>
          <button
            type="button"
            className="composer-btn"
            aria-label="Emoji"
            onClick={() => setShowEmoji((v) => !v)}
          >
            <Smile size={19} />
          </button>

          <input
            type="text"
            className="composer-input"
            placeholder="Type a message..."
            value={draft}
            onChange={(e) => handleInputChange(e.target.value)}
          />

          <button
            type="button"
            className="composer-btn"
            aria-label="Attach photo"
            title="Share photo"
            onClick={onSendDemoPhoto}
          >
            <Paperclip size={18} />
          </button>

          <button
            type="submit"
            className="composer-send-btn"
            aria-label="Send message"
            disabled={!draft.trim()}
          >
            <Send size={16} strokeWidth={2.2} />
          </button>
        </form>
      </div>
    </div>
  );
};
