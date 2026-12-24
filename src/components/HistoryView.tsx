import React, { useState } from 'react';
import { MessageSquare, Phone, User } from 'lucide-react';
import type { HistoryItem, StrangerProfile } from '../types/app';
import { CountryFlag } from './CountryFlag';

interface HistoryViewProps {
  history: HistoryItem[];
  onCallUser: (user: StrangerProfile) => void;
  onChatUser: (user: StrangerProfile) => void;
  onOpenProfile?: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onCallUser,
  onChatUser,
  onOpenProfile,
}) => {
  const [filter, setFilter] = useState<'all' | 'call' | 'chat'>('all');

  const items =
    filter === 'all' ? history : history.filter((item) => item.type === filter);

  return (
    <>
      <header className="panel-header">
        <h2 className="panel-title">History</h2>
        {onOpenProfile && (
          <button
            type="button"
            className="profile-avatar-trigger"
            aria-label="Account profile"
            onClick={onOpenProfile}
          >
            <User size={16} strokeWidth={2} />
          </button>
        )}
      </header>

      <div className="underline-tabs underline-tabs--3">
        <button
          type="button"
          className={`underline-tab ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All
        </button>
        <button
          type="button"
          className={`underline-tab ${filter === 'call' ? 'is-active' : ''}`}
          onClick={() => setFilter('call')}
        >
          Calls
        </button>
        <button
          type="button"
          className={`underline-tab ${filter === 'chat' ? 'is-active' : ''}`}
          onClick={() => setFilter('chat')}
        >
          Chats
        </button>
      </div>

      <div className="panel-scroll panel-scroll--flush">
        {items.length === 0 ? (
          <div className="empty-state-note">No records in this tab yet.</div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="contact-row">
              <button
                type="button"
                className="contact-main"
                onClick={() =>
                  item.type === 'call'
                    ? onCallUser(item.user)
                    : onChatUser(item.user)
                }
              >
                <img
                  src={item.user.avatar}
                  alt={item.user.name}
                  className="avatar-img"
                />
                <div className="contact-meta">
                  <div className="contact-name-row">
                    <span className="contact-name">{item.user.name}</span>
                    <CountryFlag country={item.user.country} size="sm" />
                  </div>
                  <div className="contact-sub">
                    {item.summary} · {item.duration}
                  </div>
                </div>
              </button>

              <div className="contact-actions">
                <span className="contact-date">{item.dateLabel}</span>
                {item.type === 'call' ? (
                  <button
                    type="button"
                    className="action-icon-btn"
                    aria-label={`Call ${item.user.name}`}
                    onClick={() => onCallUser(item.user)}
                  >
                    <Phone size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="action-icon-btn is-primary"
                    aria-label={`Message ${item.user.name}`}
                    onClick={() => onChatUser(item.user)}
                  >
                    <MessageSquare size={15} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
};
