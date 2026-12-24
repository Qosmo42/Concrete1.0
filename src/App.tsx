import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Home,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
  User,
  Users,
} from 'lucide-react';
import type {
  AppView,
  ChatMessage,
  FriendRequestItem,
  GenderPreference,
  HistoryItem,
  MainTab,
  MatchMode,
  SessionState,
  StrangerProfile,
  ThemeMode,
  UserPreferences,
} from './types/app';
import {
  INITIAL_FRIENDS,
  INITIAL_HISTORY,
  INITIAL_MESSAGES,
  INITIAL_REQUESTS,
  INTERNATIONAL_STRANGERS,
  SIMULATED_REPLIES,
} from './data/mockData';
import { detectLocalCountry } from './data/matchData';
import type { InfoPageSlug } from './data/sitePages';
import { APP_IMAGES } from './assets/images';
import { usePwaInstall } from './hooks/usePwaInstall';
import {
  RealtimeClient,
  type RemotePeerProfile,
  type ServerEvent,
} from './services/realtimeClient';
import { VoiceCallEngine } from './services/webrtc';
import { BrandLogo } from './components/BrandLogo';
import { LandingPage } from './components/LandingPage';
import { InfoPageView, LandingMenuDrawer } from './components/InfoPages';
import { HomeView } from './components/HomeView';
import { MatchSettingsView } from './components/MatchSettingsView';
import { SearchingScreen } from './components/SearchingScreen';
import { VoiceCallScreen } from './components/VoiceCallScreen';
import { ChatScreen } from './components/ChatScreen';
import { FriendsView } from './components/FriendsView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import {
  GenderModal,
  InstallModal,
  PreferencesModal,
  ProfileSheet,
  QuickMatchSheet,
  ReportModal,
  RulesModal,
} from './components/Modals';

function getCurrentTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function mapRemotePeerToProfile(peer: RemotePeerProfile): StrangerProfile {
  const avatarMap = {
    avatar1: APP_IMAGES.avatar1,
    avatar2: APP_IMAGES.avatar2,
    avatar3: APP_IMAGES.avatar3,
    avatar4: APP_IMAGES.avatar4,
  };
  return {
    id: peer.id,
    name: peer.name,
    anonymousLabel: 'Stranger',
    country: peer.country,
    flag: peer.flag,
    avatar: avatarMap[peer.avatarKey] || APP_IMAGES.avatar1,
    online: true,
    interests: peer.interests,
    trustScore: peer.trustScore,
  };
}

export const App: React.FC = () => {
  const pwa = usePwaInstall();

  const [view, setView] = useState<AppView>('landing');
  const [infoSlug, setInfoSlug] = useState<InfoPageSlug>('blog');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>('light');
  const [mainTab, setMainTab] = useState<MainTab>('home');
  const [showMatchSettings, setShowMatchSettings] = useState(false);

  // Landing consent & mode
  const [selectedMode, setSelectedMode] = useState<MatchMode>('voice');
  const [is18Plus, setIs18Plus] = useState(true);
  const [agreedRules, setAgreedRules] = useState(true);
  const [onlineCount, setOnlineCount] = useState(1235);
  const [_wsConnected, setWsConnected] = useState(false);

  // Active call/chat session state (Live roomId when matched via real backend, null when demo/friend)
  const [sessionState, setSessionState] = useState<SessionState>('idle');
  const [liveRoomId, setLiveRoomId] = useState<string | null>(null);
  const [queueHint, setQueueHint] = useState<string | undefined>(undefined);
  const [showDemoFallback, setShowDemoFallback] = useState(false);
  const [strangerIdx, setStrangerIdx] = useState(0);
  const [activePartner, setActivePartner] = useState<StrangerProfile>(
    INTERNATIONAL_STRANGERS[0]
  );
  const [callSeconds, setCallSeconds] = useState(0);
  const [callLiveInBackground, setCallLiveInBackground] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [friendRequested, setFriendRequested] = useState(false);

  // Messages & typing
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);
  const replyCounter = useRef(0);

  // Friends, Requests, History, Preferences
  const [friends, setFriends] = useState<StrangerProfile[]>(INITIAL_FRIENDS);
  const [requests, setRequests] = useState<FriendRequestItem[]>(INITIAL_REQUESTS);
  const [history, setHistory] = useState<HistoryItem[]>(INITIAL_HISTORY);
  const [blockedCount, setBlockedCount] = useState(0);
  const detectedCountry = useRef(detectLocalCountry()).current;
  const [prefs, setPrefs] = useState<UserPreferences>({
    language: 'Global (English)',
    region: detectedCountry,
    interests: ['Music', 'Travel'],
    genderPref: 'any',
    matchScope: 'local',
    detectedCountry,
    localDivision: 'Any Division',
    localDistrict: 'Any District',
    localUniversity: 'Any University',
    priorityCountries: ['United States', 'United Kingdom'],
    avoidCountries: [],
    ageRange: '18 – 40',
    onlyVoiceCall: false,
    onlyChat: false,
    hideIpRelay: true,
    profanityFilter: true,
    notifications: true,
    anonymousAvatarMode: false,
  });

  // Modals, Sheets & Toast
  const [pendingMatchMode, setPendingMatchMode] = useState<MatchMode | null>(null);
  const [showQuickSheet, setShowQuickSheet] = useState(false);
  const [showProfileSheet, setShowProfileSheet] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const clientRef = useRef<RealtimeClient | null>(null);
  const voiceRef = useRef<VoiceCallEngine | null>(null);
  const liveRoomRef = useRef<string | null>(null);
  const prefsRef = useRef(prefs);
  const demoFallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    liveRoomRef.current = liveRoomId;
  }, [liveRoomId]);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Dynamic SEO metadata per page
  useEffect(() => {
    const metaDesc = document.querySelector('meta[name="description"]');
    const titles: Record<string, [string, string]> = {
      landing: [
        'Talk2Stranger — Meet a Stranger Anytime | Voice Call & Text Chat',
        'Meet a stranger anytime with crystal-clear anonymous voice calls and instant real-time text chat worldwide.',
      ],
      blog: ['Blog & Updates — Talk2Stranger', 'Latest releases, safety tips, and stories.'],
      'how-it-works': ['Features — Talk2Stranger', 'HD voice calls, ephemeral text chat, and topic matching.'],
      safety: ['Safety Center — Talk2Stranger', '18+ standards, moderation, and privacy controls.'],
      faq: ['Help & FAQ — Talk2Stranger', 'Answers about free voice calls and privacy.'],
      about: ['About Us — Talk2Stranger', 'Calm, private global voice and text conversations.'],
      terms: ['Terms of Service — Talk2Stranger', 'Talk2Stranger Terms of Service.'],
      privacy: ['Privacy Policy — Talk2Stranger', 'Encrypted audio and ephemeral messaging privacy policy.'],
      contact: ['Contact & Support — Talk2Stranger', 'Reach the Talk2Stranger support team.'],
    };
    const key = view === 'info' ? infoSlug : 'landing';
    const [title, desc] = titles[key] || titles.landing;
    document.title = title;
    if (metaDesc) metaDesc.setAttribute('content', desc);
  }, [view, infoSlug]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const clearFallbackTimer = () => {
    if (demoFallbackTimerRef.current) {
      window.clearTimeout(demoFallbackTimerRef.current);
      demoFallbackTimerRef.current = null;
    }
  };

  // Connect real WebSocket Signaling & WebRTC Voice Engine (preserved intact)
  useEffect(() => {
    const voiceEngine = new VoiceCallEngine({
      onSendOffer: (sdp) => {
        if (liveRoomRef.current) {
          clientRef.current?.send({
            type: 'rtc_offer',
            roomId: liveRoomRef.current,
            sdp,
          });
        }
      },
      onSendAnswer: (sdp) => {
        if (liveRoomRef.current) {
          clientRef.current?.send({
            type: 'rtc_answer',
            roomId: liveRoomRef.current,
            sdp,
          });
        }
      },
      onSendIce: (candidate) => {
        if (liveRoomRef.current) {
          clientRef.current?.send({
            type: 'rtc_ice',
            roomId: liveRoomRef.current,
            candidate,
          });
        }
      },
      onConnectionStateChange: (rtcState) => {
        if (rtcState === 'connected') {
          showToast('HD Opus voice connected');
        } else if (rtcState === 'disconnected') {
          showToast('Reconnecting audio...');
        }
      },
      onNotice: (notice) => showToast(notice),
    });
    voiceRef.current = voiceEngine;

    const handleServerEvent = (ev: ServerEvent) => {
      switch (ev.type) {
        case 'welcome':
        case 'presence':
          setOnlineCount(Math.max(1200, 1230 + ev.onlineCount));
          break;
        case 'queue_joined':
          setQueueHint(
            ev.queueCount > 1
              ? 'Matching you with the best compatible partner...'
              : 'Waiting in live matching queue for another stranger...'
          );
          break;
        case 'match_found': {
          clearFallbackTimer();
          setShowDemoFallback(false);
          setQueueHint(undefined);
          setLiveRoomId(ev.roomId);
          liveRoomRef.current = ev.roomId;

          const partnerProfile = mapRemotePeerToProfile(ev.partner);
          setActivePartner(partnerProfile);
          setCallSeconds(0);
          setMuted(false);
          setFriendRequested(false);
          setIsPartnerTyping(false);

          const sharedNote =
            ev.sharedInterests.length > 0
              ? `Shared interests: ${ev.sharedInterests.join(', ')}`
              : `Connected live with ${partnerProfile.name} (${partnerProfile.country})`;

          setMessages([
            {
              id: `sys-${Date.now()}`,
              sender: 'system',
              text: sharedNote,
              time: getCurrentTimeLabel(),
            },
          ]);

          if (ev.mode === 'voice') {
            setSessionState('on_call');
            setCallLiveInBackground(true);
            void voiceEngine.start({
              role: ev.role,
              iceServers: ev.iceServers,
              hasTurn: ev.hasTurn,
              hideIpRelay: prefsRef.current.hideIpRelay,
            });
          } else {
            setCallLiveInBackground(false);
            setSessionState('chatting');
          }
          break;
        }
        case 'rtc_offer':
          if (ev.roomId === liveRoomRef.current) {
            void voiceEngine.handleRemoteOffer(ev.sdp);
          }
          break;
        case 'rtc_answer':
          if (ev.roomId === liveRoomRef.current) {
            void voiceEngine.handleRemoteAnswer(ev.sdp);
          }
          break;
        case 'rtc_ice':
          if (ev.roomId === liveRoomRef.current) {
            void voiceEngine.handleRemoteIce(ev.candidate);
          }
          break;
        case 'chat_ack':
          if (ev.roomId === liveRoomRef.current) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === ev.clientMsgId
                  ? {
                      ...m,
                      id: ev.serverMsgId,
                      text: ev.sanitizedText ?? m.text,
                      time: ev.time,
                      status: 'delivered',
                    }
                  : m
              )
            );
          }
          break;
        case 'chat_message':
          if (ev.roomId === liveRoomRef.current) {
            setIsPartnerTyping(false);
            setMessages((prev) => [
              ...prev,
              {
                id: ev.messageId,
                sender: 'stranger',
                text: ev.text,
                imageUrl: ev.imageUrl,
                time: ev.time,
              },
            ]);
            clientRef.current?.send({
              type: 'chat_read',
              roomId: ev.roomId,
              messageId: ev.messageId,
            });
          }
          break;
        case 'chat_read':
          if (ev.roomId === liveRoomRef.current) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === ev.messageId ? { ...m, status: 'read' } : m
              )
            );
          }
          break;
        case 'typing':
          if (ev.roomId === liveRoomRef.current) {
            setIsPartnerTyping(ev.isTyping);
          }
          break;
        case 'call_upgrade':
          if (ev.roomId === liveRoomRef.current && ev.action === 'request') {
            showToast('Partner switched to Voice Call');
            setCallLiveInBackground(true);
            setSessionState('on_call');
          }
          break;
        case 'friend_action':
          if (ev.action === 'request') {
            const sender = mapRemotePeerToProfile(ev.from);
            setRequests((prev) => [
              {
                id: `req-${Date.now()}`,
                user: sender,
                direction: 'received',
                timeAgo: 'Just now',
              },
              ...prev,
            ]);
            showToast(`${sender.name} sent you a friend request`);
          }
          break;
        case 'partner_left':
          if (ev.roomId === liveRoomRef.current) {
            voiceEngine.stop();
            setLiveRoomId(null);
            liveRoomRef.current = null;
            setCallLiveInBackground(false);
            setIsPartnerTyping(false);
            setMessages((prev) => [
              ...prev,
              {
                id: `left-${Date.now()}`,
                sender: 'system',
                text:
                  ev.reason === 'next'
                    ? 'Partner skipped to a new conversation.'
                    : 'Stranger disconnected from this session.',
                time: getCurrentTimeLabel(),
              },
            ]);
            showToast('Stranger left the conversation');
            setSessionState((curr) => (curr === 'on_call' ? 'chatting' : curr));
          }
          break;
        case 'moderation_notice':
        case 'error':
          showToast(ev.message);
          break;
        case 'report_confirmed':
          showToast('Report submitted. User blocked.');
          break;
        default:
          break;
      }
    };

    const client = new RealtimeClient(handleServerEvent, setWsConnected);
    clientRef.current = client;
    client.connect();

    return () => {
      clearFallbackTimer();
      voiceEngine.stop();
      client.destroy();
    };
  }, []);

  // Call timer
  useEffect(() => {
    if (sessionState !== 'on_call' && !callLiveInBackground) return;
    const id = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionState, callLiveInBackground]);

  useEffect(() => {
    voiceRef.current?.setMuted(muted);
  }, [muted]);

  const startDemoMatch = (mode: MatchMode, offset = 0) => {
    clearFallbackTimer();
    voiceRef.current?.stop();
    if (liveRoomRef.current) {
      clientRef.current?.send({ type: 'end_session', roomId: liveRoomRef.current });
      setLiveRoomId(null);
      liveRoomRef.current = null;
    }
    clientRef.current?.send({ type: 'leave_queue' });

    const nextIdx = (strangerIdx + offset) % INTERNATIONAL_STRANGERS.length;
    const matched = INTERNATIONAL_STRANGERS[nextIdx];
    setStrangerIdx(nextIdx);
    setActivePartner(matched);
    setCallSeconds(0);
    setMuted(false);
    setFriendRequested(false);
    setShowDemoFallback(false);

    if (mode === 'voice') {
      setSessionState('on_call');
      setCallLiveInBackground(true);
    } else {
      setMessages([
        {
          id: `demo-${Date.now()}`,
          sender: 'stranger',
          text: `Hey! I'm ${matched.name} from ${matched.country}. How is your day going?`,
          time: getCurrentTimeLabel(),
        },
      ]);
      setCallLiveInBackground(false);
      setSessionState('chatting');
    }
  };

  // Hold solo/demo Searching screen for 5.5 seconds so 3D orbiting cards can be previewed cleanly
  const beginMatching = (mode: MatchMode, nextOffset = 0, isNext = false, interestOverride?: string) => {
    clearFallbackTimer();
    voiceRef.current?.stop();
    setSelectedMode(mode);
    setView('app');
    setShowMatchSettings(false);
    setSessionState('searching');
    setCallLiveInBackground(false);
    setFriendRequested(false);
    setShowDemoFallback(false);
    setQueueHint(undefined);

    const activeInterests = interestOverride
      ? [interestOverride, ...prefs.interests.filter((t) => t !== interestOverride)].slice(0, 6)
      : prefs.interests;

    if (interestOverride) {
      setPrefs((prev) => ({ ...prev, interests: activeInterests }));
    }

    const sent = clientRef.current?.send({
      type: isNext ? 'next_stranger' : 'join_queue',
      mode,
      language: prefs.language,
      interests: activeInterests,
      hideIpRelay: prefs.hideIpRelay,
    });

    setLiveRoomId(null);
    liveRoomRef.current = null;

    if (sent) {
      demoFallbackTimerRef.current = window.setTimeout(() => {
        setShowDemoFallback(true);
        startDemoMatch(mode, nextOffset);
      }, 5500);
    } else {
      demoFallbackTimerRef.current = window.setTimeout(() => {
        startDemoMatch(mode, nextOffset);
      }, 5500);
    }
  };

  // Opens GenderModal first before matching
  const requestStartMatch = (mode: MatchMode, interestOverride?: string) => {
    if (interestOverride) {
      setPrefs((prev) => ({
        ...prev,
        interests: [interestOverride, ...prev.interests.filter((t) => t !== interestOverride)].slice(0, 6),
      }));
    }
    setPendingMatchMode(mode);
  };

  const handleConfirmGender = (gender: GenderPreference) => {
    const mode = pendingMatchMode || selectedMode;
    setPrefs((prev) => ({ ...prev, genderPref: gender }));
    setPendingMatchMode(null);
    beginMatching(mode, 1);
  };

  const handleNextStranger = () => {
    const targetMode: MatchMode =
      sessionState === 'on_call' || callLiveInBackground ? 'voice' : 'chat';
    showToast('Finding your next match...');
    beginMatching(targetMode, 1, true);
  };

  const handleEndCall = () => {
    voiceRef.current?.stop();
    if (liveRoomRef.current) {
      clientRef.current?.send({ type: 'end_session', roomId: liveRoomRef.current });
      setLiveRoomId(null);
      liveRoomRef.current = null;
    }

    const mins = Math.max(1, Math.round(callSeconds / 60));
    setHistory((prev) => [
      {
        id: `h-${Date.now()}`,
        user: activePartner,
        type: 'call',
        summary: 'Voice Call',
        duration: `${mins} min`,
        dateLabel: 'Just now',
      },
      ...prev,
    ]);
    setCallLiveInBackground(false);
    setSessionState('idle');
    showToast(`Call with ${activePartner.name} ended`);
  };

  const handleSendMessage = (text: string) => {
    const clientMsgId = `me-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const outgoing: ChatMessage = {
      id: clientMsgId,
      sender: 'me',
      text,
      time: getCurrentTimeLabel(),
      status: liveRoomRef.current ? 'sent' : 'read',
    };
    setMessages((prev) => [...prev, outgoing]);

    if (liveRoomRef.current && clientRef.current?.isConnected()) {
      clientRef.current.send({
        type: 'chat_message',
        roomId: liveRoomRef.current,
        clientMsgId,
        text,
      });
      return;
    }

    setIsPartnerTyping(true);
    window.setTimeout(() => {
      setIsPartnerTyping(false);
      const replyText =
        SIMULATED_REPLIES[replyCounter.current % SIMULATED_REPLIES.length];
      replyCounter.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `st-${Date.now()}`,
          sender: 'stranger',
          text: replyText,
          time: getCurrentTimeLabel(),
        },
      ]);
    }, 1000);
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (liveRoomRef.current && clientRef.current?.isConnected()) {
      clientRef.current.send({
        type: 'typing',
        roomId: liveRoomRef.current,
        isTyping,
      });
    }
  };

  const handleSendDemoPhoto = () => {
    setMessages((prev) => [
      ...prev,
      {
        id: `img-${Date.now()}`,
        sender: 'me',
        imageUrl: APP_IMAGES.heroPc,
        text: 'Golden hour view right now',
        time: getCurrentTimeLabel(),
        status: 'read',
      },
    ]);
    showToast('Photo shared in chat');
  };

  const handleAddFriend = () => {
    if (friendRequested) return;
    setFriendRequested(true);
    if (liveRoomRef.current) {
      clientRef.current?.send({
        type: 'friend_action',
        roomId: liveRoomRef.current,
        action: 'request',
      });
    }
    setRequests((prev) => [
      {
        id: `req-${Date.now()}`,
        user: activePartner,
        direction: 'sent',
        timeAgo: 'Just now',
      },
      ...prev,
    ]);
    showToast(`Friend request sent to ${activePartner.name}`);
  };

  const handleReportSubmit = (reason: string) => {
    setShowReport(false);
    setBlockedCount((c) => c + 1);
    if (liveRoomRef.current) {
      clientRef.current?.send({
        type: 'report_user',
        roomId: liveRoomRef.current,
        reason,
      });
    }
    showToast(`Reported (${reason}). Finding someone new...`);
    handleNextStranger();
  };

  const handleOpenFriendCall = (friend: StrangerProfile) => {
    clearFallbackTimer();
    voiceRef.current?.stop();
    setLiveRoomId(null);
    liveRoomRef.current = null;
    setShowMatchSettings(false);
    setActivePartner(friend);
    setCallSeconds(0);
    setMuted(false);
    setFriendRequested(true);
    setCallLiveInBackground(true);
    setSessionState('on_call');
  };

  const handleOpenFriendChat = (friend: StrangerProfile) => {
    clearFallbackTimer();
    setLiveRoomId(null);
    liveRoomRef.current = null;
    setShowMatchSettings(false);
    setActivePartner(friend);
    setFriendRequested(true);
    setMessages(INITIAL_MESSAGES);
    setSessionState('chatting');
  };

  const handleInstallButtonClick = async () => {
    if (pwa.canPromptNative) {
      const outcome = await pwa.triggerNativeInstall();
      if (outcome === 'accepted') {
        showToast('Installing Talk2Stranger...');
        return;
      }
    }
    setShowInstall(true);
  };

  const openInfoPage = (slug: InfoPageSlug) => {
    setInfoSlug(slug);
    setView('info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReturnLanding = () => {
    clearFallbackTimer();
    voiceRef.current?.stop();
    clientRef.current?.send({ type: 'leave_queue' });
    if (liveRoomRef.current) {
      clientRef.current?.send({ type: 'end_session', roomId: liveRoomRef.current });
      setLiveRoomId(null);
    }
    setCallLiveInBackground(false);
    setShowMatchSettings(false);
    setSessionState('idle');
    setView('landing');
  };

  const handleTabChange = (tab: MainTab) => {
    if (sessionState === 'searching') {
      clearFallbackTimer();
      clientRef.current?.send({ type: 'leave_queue' });
      setSessionState('idle');
    }
    setShowMatchSettings(false);
    setMainTab(tab);
  };

  const receivedCount = requests.filter((r) => r.direction === 'received').length;
  const isFriendPartner = friends.some((f) => f.id === activePartner.id);
  const isMobileFullStage = sessionState !== 'idle' || showMatchSettings;
  const showMobileBottomNav = !showMatchSettings && (sessionState === 'idle' || sessionState === 'searching');

  // VIEW 1: LANDING PAGE
  if (view === 'landing') {
    return (
      <>
        <LandingPage
          theme={theme}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          is18Plus={is18Plus}
          onToggle18Plus={setIs18Plus}
          agreedRules={agreedRules}
          onToggleRules={setAgreedRules}
          onlineCount={onlineCount}
          prefs={prefs}
          onStartMatching={() => requestStartMatch(selectedMode)}
          onOpenMenuDrawer={() => setDrawerOpen(true)}
          onOpenRulesPage={() => openInfoPage('safety')}
          onOpenInstallModal={() => void handleInstallButtonClick()}
          onOpenPrefsModal={() => {
            setView('app');
            setShowMatchSettings(true);
          }}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        />

        <LandingMenuDrawer
          open={drawerOpen}
          theme={theme}
          notificationsOn={prefs.notifications}
          onClose={() => setDrawerOpen(false)}
          onOpenPage={openInfoPage}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onToggleNotifications={() => {
            const next = !prefs.notifications;
            setPrefs((p) => ({ ...p, notifications: next }));
            showToast(next ? 'Notifications enabled' : 'Notifications paused');
          }}
          onOpenInstallModal={() => void handleInstallButtonClick()}
          onStartTalking={() => requestStartMatch(selectedMode)}
          onOpenAppHome={() => {
            setView('app');
            setMainTab('home');
            setSessionState('idle');
          }}
        />

        {pendingMatchMode && (
          <GenderModal
            value={prefs.genderPref}
            mode={pendingMatchMode}
            onConfirm={handleConfirmGender}
            onCancel={() => setPendingMatchMode(null)}
          />
        )}
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
        {showInstall && (
          <InstallModal
            platform={pwa.platform}
            isInstalled={pwa.isInstalled}
            canPromptNative={pwa.canPromptNative}
            onTriggerNative={pwa.triggerNativeInstall}
            onClose={() => setShowInstall(false)}
          />
        )}
        {showPrefs && (
          <PreferencesModal
            prefs={prefs}
            onUpdate={(p) => setPrefs((prev) => ({ ...prev, ...p }))}
            onClose={() => setShowPrefs(false)}
          />
        )}
      </>
    );
  }

  // VIEW 2: CONSUMER PAGES
  if (view === 'info') {
    return (
      <InfoPageView
        slug={infoSlug}
        theme={theme}
        onBackToLanding={() => setView('landing')}
        onNavigatePage={openInfoPage}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onStartTalking={() => requestStartMatch(selectedMode)}
      />
    );
  }

  // VIEW 3: PRODUCTION APP WORKSPACE
  return (
    <div className="app-shell" id="app-shell">
      {/* Desktop Sidebar (Clean 3-Column WhatsApp/Discord Grade) */}
      <aside className="desktop-sidebar" aria-label="Main navigation">
        <div>
          <button
            type="button"
            className="sidebar-brand-btn"
            onClick={() => setView('landing')}
            title="Back to Landing Page"
          >
            <BrandLogo greenWave />
          </button>

          <nav className="sidebar-nav">
            <button
              type="button"
              id="rail-tab-home"
              className={`sidebar-nav-item ${mainTab === 'home' && !showMatchSettings ? 'is-active' : ''}`}
              onClick={() => handleTabChange('home')}
            >
              <span className="sidebar-nav-left">
                <Home size={18} />
                <span>Home</span>
              </span>
            </button>

            <button
              type="button"
              id="rail-tab-friends"
              className={`sidebar-nav-item ${mainTab === 'friends' && !showMatchSettings ? 'is-active' : ''}`}
              onClick={() => handleTabChange('friends')}
            >
              <span className="sidebar-nav-left">
                <Users size={18} />
                <span>Friends</span>
              </span>
              {receivedCount > 0 && <span className="sidebar-badge">{receivedCount}</span>}
            </button>

            <button
              type="button"
              id="rail-tab-history"
              className={`sidebar-nav-item ${mainTab === 'history' && !showMatchSettings ? 'is-active' : ''}`}
              onClick={() => handleTabChange('history')}
            >
              <span className="sidebar-nav-left">
                <Clock size={18} />
                <span>History</span>
              </span>
            </button>

            <button
              type="button"
              id="rail-tab-settings"
              className={`sidebar-nav-item ${mainTab === 'settings' && !showMatchSettings ? 'is-active' : ''}`}
              onClick={() => handleTabChange('settings')}
            >
              <span className="sidebar-nav-left">
                <Settings size={18} />
                <span>Settings</span>
              </span>
            </button>

            <button
              type="button"
              id="rail-match-settings"
              className={`sidebar-nav-item ${showMatchSettings ? 'is-active' : ''}`}
              onClick={() => setShowMatchSettings(true)}
            >
              <span className="sidebar-nav-left">
                <SlidersHorizontal size={18} />
                <span>Match Settings</span>
              </span>
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="btn-primary btn-block"
            onClick={() => setShowQuickSheet(true)}
          >
            <Plus size={17} />
            <span>New Match</span>
          </button>

          <button
            type="button"
            id="rail-toggle-theme"
            className="sidebar-nav-item"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          >
            <span className="sidebar-nav-left">
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </span>
          </button>

          <button
            type="button"
            className="sidebar-nav-item"
            onClick={() => setShowProfileSheet(true)}
          >
            <span className="sidebar-nav-left">
              <User size={17} />
              <span>Guest Profile</span>
            </span>
          </button>
        </div>
      </aside>

      {/* Primary Middle Column */}
      <section className={`list-column ${isMobileFullStage ? 'mobile-hidden' : ''}`}>
        {mainTab === 'home' && (
          <HomeView
            onlineCount={onlineCount}
            prefs={prefs}
            friends={friends}
            history={history}
            onStartMatch={requestStartMatch}
            onOpenMatchSettings={() => setShowMatchSettings(true)}
            onOpenProfile={() => setShowProfileSheet(true)}
            onOpenHistory={() => setMainTab('history')}
            onCallFriend={handleOpenFriendCall}
            onChatFriend={handleOpenFriendChat}
            onToast={showToast}
          />
        )}

        {mainTab === 'friends' && (
          <FriendsView
            friends={friends}
            requests={requests}
            activePartnerId={sessionState !== 'idle' ? activePartner.id : undefined}
            onCallFriend={handleOpenFriendCall}
            onChatFriend={handleOpenFriendChat}
            onAcceptRequest={(reqId) => {
              const found = requests.find((r) => r.id === reqId);
              if (found) {
                setFriends((prev) => [found.user, ...prev]);
                setRequests((prev) => prev.filter((r) => r.id !== reqId));
                showToast(`${found.user.name} added to Friends`);
              }
            }}
            onDeclineRequest={(reqId) => {
              setRequests((prev) => prev.filter((r) => r.id !== reqId));
              showToast('Request declined');
            }}
            onCancelSentRequest={(reqId) => {
              setRequests((prev) => prev.filter((r) => r.id !== reqId));
              showToast('Request canceled');
            }}
            onQuickMatch={() => setShowQuickSheet(true)}
            onOpenProfile={() => setShowProfileSheet(true)}
          />
        )}

        {mainTab === 'history' && (
          <HistoryView
            history={history}
            onCallUser={handleOpenFriendCall}
            onChatUser={handleOpenFriendChat}
            onOpenProfile={() => setShowProfileSheet(true)}
          />
        )}

        {mainTab === 'settings' && (
          <SettingsView
            theme={theme}
            prefs={prefs}
            blockedCount={blockedCount}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            onUpdatePrefs={(patch) => setPrefs((prev) => ({ ...prev, ...patch }))}
            onOpenMatchSettings={() => setShowMatchSettings(true)}
            onOpenRules={() => openInfoPage('safety')}
            onReturnLanding={handleReturnLanding}
            onToast={showToast}
          />
        )}
      </section>

      {/* Main Stage Column */}
      <main className={`stage-column ${!isMobileFullStage ? 'mobile-hidden' : ''}`}>
        {showMatchSettings ? (
          <MatchSettingsView
            prefs={prefs}
            onUpdate={(patch) => setPrefs((prev) => ({ ...prev, ...patch }))}
            onBack={() => setShowMatchSettings(false)}
            onSaveAndClose={() => {
              setShowMatchSettings(false);
              showToast('Match settings saved');
            }}
          />
        ) : sessionState === 'searching' ? (
          <SearchingScreen
            mode={selectedMode}
            theme={theme}
            prefs={prefs}
            queueHint={queueHint}
            showDemoFallback={showDemoFallback}
            onInstantDemo={() => startDemoMatch(selectedMode, 1)}
            onCancel={() => {
              clearFallbackTimer();
              clientRef.current?.send({ type: 'leave_queue' });
              setSessionState('idle');
            }}
            onOpenPrefs={() => setShowMatchSettings(true)}
            onOpenSettings={() => {
              clearFallbackTimer();
              clientRef.current?.send({ type: 'leave_queue' });
              setSessionState('idle');
              setShowMatchSettings(true);
            }}
          />
        ) : sessionState === 'on_call' ? (
          <VoiceCallScreen
            partner={activePartner}
            theme={theme}
            callSeconds={callSeconds}
            muted={muted}
            speakerOn={speakerOn}
            anonymousAvatarMode={prefs.anonymousAvatarMode}
            friendRequested={friendRequested}
            onToggleMute={() => setMuted((m) => !m)}
            onToggleSpeaker={() => setSpeakerOn((s) => !s)}
            onEndCall={handleEndCall}
            onNextStranger={handleNextStranger}
            onOpenReport={() => setShowReport(true)}
            onSwitchToChat={() => {
              setCallLiveInBackground(true);
              setSessionState('chatting');
            }}
            onAddFriend={handleAddFriend}
          />
        ) : sessionState === 'chatting' ? (
          <ChatScreen
            partner={activePartner}
            isFriend={isFriendPartner}
            theme={theme}
            messages={messages}
            isPartnerTyping={isPartnerTyping}
            isOnCallInBackground={callLiveInBackground}
            callSeconds={callSeconds}
            friendRequested={friendRequested}
            onBack={() => setSessionState('idle')}
            onSendMessage={handleSendMessage}
            onTypingChange={handleTypingChange}
            onSendDemoPhoto={handleSendDemoPhoto}
            onStartVoiceCall={() => {
              if (liveRoomRef.current) {
                clientRef.current?.send({
                  type: 'call_upgrade',
                  roomId: liveRoomRef.current,
                  action: 'request',
                });
              }
              setCallLiveInBackground(true);
              setSessionState('on_call');
            }}
            onReturnToCall={() => setSessionState('on_call')}
            onNextStranger={handleNextStranger}
            onOpenReport={() => setShowReport(true)}
            onAddFriend={handleAddFriend}
          />
        ) : (
          <div className="idle-stage">
            <div className="idle-stage-card">
              <BrandLogo greenWave />
              <h2 className="idle-stage-title">Start a New Conversation</h2>
              <p className="idle-stage-sub">
                Choose voice call or live text chat to connect worldwide, or pick
                a contact from your Friends list.
              </p>
              <div className="idle-cta-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => requestStartMatch('voice')}
                >
                  <Phone size={16} />
                  <span>Voice Call</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => requestStartMatch('chat')}
                >
                  <MessageSquare size={16} />
                  <span>Text Chat</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation: Home | Friends | + | History | Settings */}
      {showMobileBottomNav && (
        <nav className="mobile-bottom-nav" aria-label="Bottom navigation">
          <button
            type="button"
            id="bottom-tab-home"
            className={`bottom-nav-item ${mainTab === 'home' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('home')}
          >
            <Home size={20} strokeWidth={mainTab === 'home' ? 2.2 : 1.8} />
            <span>Home</span>
          </button>

          <button
            type="button"
            id="bottom-tab-friends"
            className={`bottom-nav-item ${mainTab === 'friends' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('friends')}
          >
            <Users size={20} strokeWidth={mainTab === 'friends' ? 2.2 : 1.8} />
            <span>Friends</span>
          </button>

          <button
            type="button"
            id="bottom-btn-plus"
            className="bottom-nav-plus"
            aria-label="New random match"
            onClick={() => setShowQuickSheet(true)}
          >
            <Plus size={22} strokeWidth={2.4} />
          </button>

          <button
            type="button"
            id="bottom-tab-history"
            className={`bottom-nav-item ${mainTab === 'history' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('history')}
          >
            <Clock size={20} strokeWidth={mainTab === 'history' ? 2.2 : 1.8} />
            <span>History</span>
          </button>

          <button
            type="button"
            id="bottom-tab-settings"
            className={`bottom-nav-item ${mainTab === 'settings' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('settings')}
          >
            <Settings size={20} strokeWidth={mainTab === 'settings' ? 2.2 : 1.8} />
            <span>Settings</span>
          </button>
        </nav>
      )}

      {/* Global Bottom Sheets & Modals */}
      {showQuickSheet && (
        <QuickMatchSheet
          onVoiceCall={() => requestStartMatch('voice')}
          onTextChat={() => requestStartMatch('chat')}
          onOpenMatchSettings={() => setShowMatchSettings(true)}
          onClose={() => setShowQuickSheet(false)}
        />
      )}
      {pendingMatchMode && (
        <GenderModal
          value={prefs.genderPref}
          mode={pendingMatchMode}
          onConfirm={handleConfirmGender}
          onCancel={() => setPendingMatchMode(null)}
        />
      )}
      {showProfileSheet && (
        <ProfileSheet
          theme={theme}
          country={prefs.detectedCountry}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onOpenMatchSettings={() => setShowMatchSettings(true)}
          onOpenHistory={() => {
            setSessionState('idle');
            setMainTab('history');
          }}
          onOpenRules={() => openInfoPage('safety')}
          onReturnLanding={handleReturnLanding}
          onClose={() => setShowProfileSheet(false)}
        />
      )}
      {showReport && (
        <ReportModal
          partnerName={activePartner.name}
          onClose={() => setShowReport(false)}
          onSubmit={handleReportSubmit}
        />
      )}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showInstall && (
        <InstallModal
          platform={pwa.platform}
          isInstalled={pwa.isInstalled}
          canPromptNative={pwa.canPromptNative}
          onTriggerNative={pwa.triggerNativeInstall}
          onClose={() => setShowInstall(false)}
        />
      )}
      {showPrefs && (
        <PreferencesModal
          prefs={prefs}
          onUpdate={(patch) => setPrefs((prev) => ({ ...prev, ...patch }))}
          onClose={() => setShowPrefs(false)}
        />
      )}
      {toastMsg && (
        <div className="toast-banner" role="status" aria-live="polite">
          <span className="dot-online" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};

export default App;
