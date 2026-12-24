import React, { useState } from 'react';
import {
  ChevronRight,
  Clock,
  Headphones,
  MessageSquare,
  Phone,
  Share2,
  SlidersHorizontal,
  User,
  Users,
} from 'lucide-react';
import type {
  HistoryItem,
  MatchMode,
  StrangerProfile,
  UserPreferences,
} from '../types/app';
import { HOME_VIBE_ROOMS } from '../data/matchData';
import { BrandLogo } from './BrandLogo';
import { CountryFlag } from './CountryFlag';

interface HomeViewProps {
  onlineCount: number;
  prefs: UserPreferences;
  friends: StrangerProfile[];
  history: HistoryItem[];
  onStartMatch: (mode: MatchMode, interestOverride?: string) => void;
  onOpenMatchSettings: () => void;
  onOpenProfile: () => void;
  onOpenHistory: () => void;
  onCallFriend: (user: StrangerProfile) => void;
  onChatFriend: (user: StrangerProfile) => void;
  onToast: (msg: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onlineCount,
  prefs,
  friends,
  history,
  onStartMatch,
  onOpenMatchSettings,
  onOpenProfile,
  onOpenHistory,
  onCallFriend,
  onChatFriend,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);

  const onlineFriends = friends.filter((f) => f.online);
  const recentItems = history.slice(0, 3);

  const scopeSummary =
    prefs.matchScope === 'local'
      ? `${prefs.detectedCountry}${
          prefs.localDivision && !prefs.localDivision.startsWith('Any')
            ? ` · ${prefs.localDivision}`
            : ''
        }`
      : prefs.priorityCountries.length > 0
        ? `Global · ${prefs.priorityCountries.length} priority`
        : 'Global';

  const handleInvite = async () => {
    const url = typeof window !== 'undefined' ? window.location.origin : 'https://talk2stranger.app';
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Talk2Stranger',
          text: 'Join me on Talk2Stranger for instant voice calls & chat.',
          url,
        });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Silently ignore canceled share dialog
    }
    setCopied(true);
    onToast('Invite link copied');
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div className="home-view" id="home-view">
      {/* Top Bar */}
      <header className="panel-header home-header">
        <div className="home-brand-group">
          <BrandLogo greenWave />
          <span className="status-chip-sm">
            <span className="dot-online" />
            <span>{onlineCount.toLocaleString()}</span>
          </span>
        </div>

        <div className="header-actions-group">
          <button
            type="button"
            id="btn-home-match-settings"
            className="icon-btn-flat"
            aria-label="Match Settings"
            title="Match Settings"
            onClick={onOpenMatchSettings}
          >
            <SlidersHorizontal size={18} />
          </button>
          <button
            type="button"
            id="btn-home-profile"
            className="profile-avatar-trigger"
            aria-label="Account profile"
            title="Profile & Settings"
            onClick={onOpenProfile}
          >
            <User size={16} strokeWidth={2} />
          </button>
        </div>
      </header>

      <div className="panel-scroll home-scroll">
        {/* Quick Match Card */}
        <section className="ui-card home-match-card">
          <div className="home-match-top">
            <div>
              <h2 className="home-card-title">Start a Conversation</h2>
              <p className="home-card-sub">
                Encrypted peer audio and live chat with zero sign-up.
              </p>
            </div>
            <button
              type="button"
              className="filter-summary-btn"
              onClick={onOpenMatchSettings}
            >
              <CountryFlag
                country={prefs.matchScope === 'local' ? prefs.detectedCountry : 'Global'}
                size="sm"
              />
              <span>{scopeSummary}</span>
              <ChevronRight size={13} />
            </button>
          </div>

          <div className="home-cta-grid">
            <button
              type="button"
              id="btn-home-random-call"
              className="btn-primary home-cta-btn"
              onClick={() => onStartMatch('voice')}
            >
              <Phone size={16} />
              <span>Voice Call</span>
            </button>
            <button
              type="button"
              id="btn-home-random-chat"
              className="btn-secondary home-cta-btn"
              onClick={() => onStartMatch('chat')}
            >
              <MessageSquare size={16} />
              <span>Text Chat</span>
            </button>
          </div>
        </section>

        {/* Modular USP Section: Live Vibe Rooms */}
        <section className="home-section">
          <div className="section-head-row">
            <h3 className="section-label">Live Vibe Rooms</h3>
            <span className="section-meta">Topic matching</span>
          </div>

          <div className="vibe-rooms-grid">
            {HOME_VIBE_ROOMS.map((room) => (
              <button
                key={room.id}
                type="button"
                className="vibe-room-card"
                onClick={() => onStartMatch(room.mode, room.interestTag)}
              >
                <div className="vibe-room-top">
                  <span className="vibe-room-icon">
                    {room.mode === 'voice' ? (
                      <Headphones size={15} />
                    ) : (
                      <MessageSquare size={15} />
                    )}
                  </span>
                  <span className="vibe-room-count">
                    <span className="dot-online" />
                    {room.activeCount}
                  </span>
                </div>
                <strong className="vibe-room-title">{room.title}</strong>
                <span className="vibe-room-sub">{room.subtitle}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Online Friends Quick Row */}
        {onlineFriends.length > 0 && (
          <section className="home-section">
            <div className="section-head-row">
              <h3 className="section-label">
                <Users size={14} />
                <span>Online Friends</span>
              </h3>
              <span className="section-meta">{onlineFriends.length} active</span>
            </div>

            <div className="home-friends-strip">
              {onlineFriends.map((friend) => (
                <button
                  key={friend.id}
                  type="button"
                  className="online-friend-tile"
                  onClick={() => onChatFriend(friend)}
                >
                  <span className="avatar-wrap">
                    <img
                      src={friend.avatar}
                      alt={friend.name}
                      className="avatar-img avatar-img--sm"
                    />
                    <span className="avatar-status-dot" />
                  </span>
                  <span className="online-friend-name">{friend.name}</span>
                  <span className="online-friend-country">
                    <CountryFlag country={friend.country} size="sm" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Recent Activity (History Quick Access) */}
        <section className="home-section">
          <div className="section-head-row">
            <h3 className="section-label">
              <Clock size={14} />
              <span>Recent Activity</span>
            </h3>
            <button
              type="button"
              className="section-link-btn"
              onClick={onOpenHistory}
            >
              View all
            </button>
          </div>

          <div className="list-surface-card">
            {recentItems.map((item) => (
              <div key={item.id} className="contact-row">
                <button
                  type="button"
                  className="contact-main"
                  onClick={() =>
                    item.type === 'call'
                      ? onCallFriend(item.user)
                      : onChatFriend(item.user)
                  }
                >
                  <img
                    src={item.user.avatar}
                    alt={item.user.name}
                    className="avatar-img avatar-img--sm"
                  />
                  <div className="contact-meta">
                    <div className="contact-name">{item.user.name}</div>
                    <div className="contact-sub">
                      {item.summary} · {item.duration}
                    </div>
                  </div>
                </button>
                <span className="contact-date">{item.dateLabel}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Clean Production Invite Friends Bar */}
        <button type="button" className="invite-bar-card" onClick={() => void handleInvite()}>
          <div className="invite-bar-left">
            <span className="invite-icon-box">
              <Share2 size={17} />
            </span>
            <div className="invite-copy">
              <strong>Invite Friends</strong>
              <span>Share your link to connect directly</span>
            </div>
          </div>
          <span className="invite-action-text">{copied ? 'Copied' : 'Share'}</span>
        </button>
      </div>
    </div>
  );
};
