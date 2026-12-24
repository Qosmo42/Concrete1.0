import React, { useState } from 'react';
import {
  MessageSquare,
  Phone,
  Plus,
  Search,
  User,
} from 'lucide-react';
import type { FriendRequestItem, StrangerProfile } from '../types/app';
import { CountryFlag } from './CountryFlag';

interface FriendsViewProps {
  friends: StrangerProfile[];
  requests: FriendRequestItem[];
  activePartnerId?: string;
  onCallFriend: (friend: StrangerProfile) => void;
  onChatFriend: (friend: StrangerProfile) => void;
  onAcceptRequest: (reqId: string) => void;
  onDeclineRequest: (reqId: string) => void;
  onCancelSentRequest: (reqId: string) => void;
  onQuickMatch: () => void;
  onOpenProfile?: () => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  friends,
  requests,
  activePartnerId,
  onCallFriend,
  onChatFriend,
  onAcceptRequest,
  onDeclineRequest,
  onCancelSentRequest,
  onQuickMatch,
  onOpenProfile,
}) => {
  const [section, setSection] = useState<'friends' | 'requests'>('friends');
  const [reqSubTab, setReqSubTab] = useState<'received' | 'sent'>('received');
  const [query, setQuery] = useState('');

  const received = requests.filter((r) => r.direction === 'received');
  const sent = requests.filter((r) => r.direction === 'sent');

  const filteredFriends = friends.filter(
    (f) =>
      f.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      f.country.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <header className="panel-header">
        <h2 className="panel-title">
          {section === 'friends' ? 'Friends' : 'Friend Requests'}
        </h2>
        <div className="header-actions-group">
          <button
            type="button"
            className="icon-btn-flat"
            aria-label="New Match"
            title="New Match"
            onClick={onQuickMatch}
          >
            <Plus size={19} />
          </button>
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
        </div>
      </header>

      <div className="underline-tabs">
        <button
          type="button"
          className={`underline-tab ${section === 'friends' ? 'is-active' : ''}`}
          onClick={() => setSection('friends')}
        >
          Friends ({friends.length})
        </button>
        <button
          type="button"
          id="tab-friend-requests"
          className={`underline-tab ${section === 'requests' ? 'is-active' : ''}`}
          onClick={() => setSection('requests')}
        >
          Requests ({received.length + sent.length})
        </button>
      </div>

      {section === 'friends' ? (
        <>
          <div className="search-field-wrap">
            <div className="search-field">
              <Search size={15} className="muted-icon" />
              <input
                type="text"
                placeholder="Search by name or country..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="panel-scroll panel-scroll--flush">
            {filteredFriends.length === 0 ? (
              <div className="empty-state-note">No friends match your search.</div>
            ) : (
              filteredFriends.map((friend) => (
                <div
                  key={friend.id}
                  className={`contact-row ${
                    activePartnerId === friend.id ? 'is-selected' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="contact-main"
                    onClick={() => onChatFriend(friend)}
                  >
                    <div className="avatar-wrap">
                      <img
                        src={friend.avatar}
                        alt={friend.name}
                        className="avatar-img"
                      />
                      {friend.online && <span className="avatar-status-dot" />}
                    </div>
                    <div className="contact-meta">
                      <div className="contact-name-row">
                        <span className="contact-name">{friend.name}</span>
                        <span className="contact-country-tag">
                          <CountryFlag country={friend.country} size="sm" />
                          <span>{friend.country}</span>
                        </span>
                      </div>
                      <div
                        className={`contact-sub ${friend.online ? 'is-online' : ''}`}
                      >
                        {friend.online ? 'Online' : friend.lastSeen || 'Offline'}
                      </div>
                    </div>
                  </button>

                  <div className="contact-actions">
                    <button
                      type="button"
                      className="action-icon-btn"
                      aria-label={`Voice call ${friend.name}`}
                      title="Voice Call"
                      onClick={() => onCallFriend(friend)}
                    >
                      <Phone size={16} />
                    </button>
                    <button
                      type="button"
                      className="action-icon-btn is-primary"
                      aria-label={`Message ${friend.name}`}
                      title="Message"
                      onClick={() => onChatFriend(friend)}
                    >
                      <MessageSquare size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <>
          <div className="subtab-bar">
            <button
              type="button"
              className={`subtab-btn ${reqSubTab === 'received' ? 'is-active' : ''}`}
              onClick={() => setReqSubTab('received')}
            >
              Received ({received.length})
            </button>
            <button
              type="button"
              className={`subtab-btn ${reqSubTab === 'sent' ? 'is-active' : ''}`}
              onClick={() => setReqSubTab('sent')}
            >
              Sent ({sent.length})
            </button>
          </div>

          <div className="panel-scroll panel-scroll--flush">
            {reqSubTab === 'received' ? (
              received.length === 0 ? (
                <div className="empty-state-note">No pending friend requests.</div>
              ) : (
                received.map((req) => (
                  <div key={req.id} className="request-row">
                    <div className="contact-main">
                      <img
                        src={req.user.avatar}
                        alt={req.user.name}
                        className="avatar-img"
                      />
                      <div className="contact-meta">
                        <div className="contact-name-row">
                          <span className="contact-name">{req.user.name}</span>
                          <span className="contact-country-tag">
                            <CountryFlag country={req.user.country} size="sm" />
                            <span>{req.user.country}</span>
                          </span>
                        </div>
                        <div className="contact-sub">
                          Sent a request · {req.timeAgo}
                        </div>
                      </div>
                    </div>
                    <div className="request-btn-pair">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => onAcceptRequest(req.id)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onDeclineRequest(req.id)}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : sent.length === 0 ? (
              <div className="empty-state-note">No sent requests.</div>
            ) : (
              sent.map((req) => (
                <div key={req.id} className="request-row">
                  <div className="contact-main">
                    <img
                      src={req.user.avatar}
                      alt={req.user.name}
                      className="avatar-img"
                    />
                    <div className="contact-meta">
                      <div className="contact-name-row">
                        <span className="contact-name">{req.user.name}</span>
                        <span className="contact-country-tag">
                          <CountryFlag country={req.user.country} size="sm" />
                          <span>{req.user.country}</span>
                        </span>
                      </div>
                      <div className="contact-sub">
                        Request sent · {req.timeAgo}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => onCancelSentRequest(req.id)}
                  >
                    Cancel
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </>
  );
};
