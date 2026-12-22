import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  History,
  Lock,
  MessageSquare,
  Music2,
  Plus,
  Settings,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  GRADIENT_PRESETS,
  type AppSettings,
  type ChatSession,
  type TabId,
} from './types';
import {
  clearAllChats,
  deleteChat,
  loadBackgroundImage,
  loadChats,
  loadSettings,
  saveBackgroundImage,
  saveChat,
  saveSettings,
} from './lib/storage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PinLockScreen } from './components/PinLockScreen';
import { ChatView } from './components/ChatView';
import { MusicView } from './components/MusicView';
import { ThreeDView } from './components/ThreeDView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'music', label: 'Music', icon: Music2 },
  { id: '3d', label: '3D', icon: Box },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<TabId>('chat');
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [bgImageUrl, setBgImageUrl] = useState<string | null>(null);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const s = loadSettings();
    return s.pinEnabled && Boolean(s.pinHash);
  });

  useEffect(() => {
    void loadChats().then((list) => {
      setChats(list);
      if (list.length > 0) setActiveChatId(list[0].id);
    });
    void loadBackgroundImage().then((url) => {
      if (url) setBgImageUrl(url);
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        background: patch.background ? { ...prev.background, ...patch.background } : prev.background,
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleSetBackgroundImage = useCallback(
    async (dataUrl: string | null) => {
      await saveBackgroundImage(dataUrl);
      setBgImageUrl(dataUrl);
      handleUpdateSettings({
        background: {
          ...settings.background,
          mode: dataUrl ? 'image' : 'gradient',
          hasCustomImage: Boolean(dataUrl),
        },
      });
    },
    [handleUpdateSettings, settings.background]
  );

  const handleSaveChat = useCallback((updated: ChatSession) => {
    setChats((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      const next = exists ? prev.map((c) => (c.id === updated.id ? updated : c)) : [updated, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setActiveChatId(updated.id);
    void saveChat(updated);
  }, []);

  const handleNewChat = useCallback(() => {
    setActiveChatId(null);
    setActiveTab('chat');
    setHistoryDrawerOpen(false);
  }, []);

  const handleDeleteChat = useCallback(
    async (id: string) => {
      await deleteChat(id);
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeChatId === id) {
          setActiveChatId(next[0]?.id || null);
        }
        return next;
      });
    },
    [activeChatId]
  );

  const handleClearChats = useCallback(async () => {
    await clearAllChats();
    setChats([]);
    setActiveChatId(null);
  }, []);

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  const bgPreset = GRADIENT_PRESETS.find((g) => g.id === settings.background.gradientId) || GRADIENT_PRESETS[0];
  const bgStyle: React.CSSProperties =
    settings.background.mode === 'color'
      ? { backgroundColor: settings.background.color }
      : settings.background.mode === 'image' && bgImageUrl
        ? {
            backgroundImage: `linear-gradient(rgba(9,11,14,${settings.background.imageOverlay}), rgba(9,11,14,${settings.background.imageOverlay})), url("${bgImageUrl}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }
        : { background: bgPreset.css };

  return (
    <div className="h-[100dvh] w-full flex text-zinc-100 overflow-hidden" style={bgStyle}>
      {/* PIN Lock Screen */}
      {settings.pinEnabled && settings.pinHash && isLocked && (
        <PinLockScreen pinHash={settings.pinHash} onUnlock={() => setIsLocked(false)} />
      )}

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex flex-col w-[240px] shrink-0 border-r border-white/[0.08] bg-black/40">
        <div className="px-5 h-14 flex items-center justify-between border-b border-white/[0.07]">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="text-lg font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            DRFT AI
          </button>
          {settings.pinEnabled && (
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              title="Lock app"
              aria-label="Lock app"
              className="min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="p-2.5 space-y-1 border-b border-white/[0.07]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                    : 'text-zinc-300 hover:bg-white/[0.06] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Chat History */}
        <div className="flex-1 flex flex-col min-h-0 p-2.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full min-h-[44px] px-3 mb-2 rounded-xl border border-white/10 bg-white/[0.05] text-xs font-medium text-zinc-100 hover:bg-white/[0.1] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>

          <p className="px-2 py-1 text-[11px] font-medium text-zinc-500">History</p>
          <div className="flex-1 overflow-y-auto space-y-1">
            {chats.length === 0 ? (
              <p className="px-2 py-3 text-xs text-zinc-500">No chats yet.</p>
            ) : (
              chats.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center rounded-lg px-2 py-1 transition ${
                    activeTab === 'chat' && activeChatId === c.id
                      ? 'bg-white/[0.09] text-zinc-100'
                      : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChatId(c.id);
                      setActiveTab('chat');
                    }}
                    className="flex-1 text-left text-xs truncate pr-1 cursor-pointer min-h-[36px]"
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteChat(c.id)}
                    aria-label="Delete chat"
                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-zinc-500 hover:text-red-400 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-2.5 border-t border-white/[0.07]">
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Mobile Top Bar */}
        <header className="md:hidden h-[52px] shrink-0 px-3 flex items-center justify-between border-b border-white/[0.08] bg-[#0B0D10]/95">
          <button
            type="button"
            onClick={() => setHistoryDrawerOpen(true)}
            aria-label="Open chat history"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-zinc-300 hover:bg-white/[0.08]"
          >
            <History className="w-5 h-5" />
          </button>

          <span className="text-base font-bold tracking-tight text-zinc-50 whitespace-nowrap shrink-0">
            DRFT AI
          </span>

          <div className="flex items-center gap-1">
            {settings.pinEnabled && (
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                aria-label="Lock app"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-zinc-300 hover:bg-white/[0.08]"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="px-4 py-1.5 bg-amber-500/20 border-b border-amber-500/30 text-amber-200 text-xs flex items-center justify-center gap-2 shrink-0">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline mode — you can open the app and read saved chats.</span>
          </div>
        )}

        {/* Active View — on mobile, leave exact 64px space above fixed bottom nav */}
        <main className={`flex-1 min-h-0 overflow-hidden ${activeTab === 'chat' ? 'pb-[64px] md:pb-0' : ''}`}>
          {activeTab === 'chat' && (
            <ChatView
              chat={activeChat}
              settings={settings}
              isOnline={isOnline}
              onUpdateSettings={handleUpdateSettings}
              onSaveChat={handleSaveChat}
              onNewChat={handleNewChat}
            />
          )}
          {activeTab === 'music' && <MusicView />}
          {activeTab === '3d' && <ThreeDView />}
          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onSetBackgroundImage={handleSetBackgroundImage}
              onClearChats={handleClearChats}
              onLockNow={() => setIsLocked(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[64px] pb-safe bg-[#0D1015] border-t border-white/[0.1] grid grid-cols-4 items-center">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[48px] transition cursor-pointer ${
                active ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-[19px] h-[19px]" />
              <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Chat History Drawer */}
      {historyDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/70" onClick={() => setHistoryDrawerOpen(false)} />
          <div className="relative w-72 max-w-[82vw] h-full bg-[#11141A] border-r border-white/10 flex flex-col p-4">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-semibold text-zinc-100">History</span>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                aria-label="Close drawer"
                className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full min-h-[44px] rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-2 mb-3"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>
            <div className="flex-1 overflow-y-auto space-y-1">
              {chats.length === 0 ? (
                <p className="text-xs text-zinc-500 py-4">No saved chats yet.</p>
              ) : (
                chats.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 ${
                      activeChatId === c.id ? 'bg-white/10 text-zinc-100' : 'text-zinc-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChatId(c.id);
                        setActiveTab('chat');
                        setHistoryDrawerOpen(false);
                      }}
                      className="flex-1 text-left text-xs truncate min-h-[44px]"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteChat(c.id)}
                      aria-label="Delete chat"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
