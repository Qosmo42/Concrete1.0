import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider, useToast } from './context/ToastContext.jsx';
import { AuthView } from './components/AuthView.jsx';
import { DashboardLayout } from './components/DashboardLayout.jsx';
import { GreenRoomView } from './components/GreenRoomView.jsx';
import { MeetingRoomView } from './components/MeetingRoomView.jsx';
import { SecurityInspectorModal } from './components/SecurityInspectorModal.jsx';
import { api } from './services/api.js';
import { getSocket } from './services/socket.js';

function AppShell() {
  const { user, loading, identityFingerprint } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState('home');
  // Pre-join Green Room state: { code, mode, waitingPending }
  const [greenRoomState, setGreenRoomState] = useState(null);
  // Active Meeting Studio session: { code, mode, joinConfig }
  const [activeRoomSession, setActiveRoomSession] = useState(null);

  const [rooms, setRooms] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [files, setFiles] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [roomsRes, contactsRes, filesRes, analyticsRes] = await Promise.all([
        api.getRooms(),
        api.getContacts(),
        api.getAllFiles(),
        api.getAnalytics(),
      ]);
      setRooms(roomsRes.rooms || []);
      setContacts(contactsRes.contacts || []);
      setFiles(filesRes.files || []);
      setAnalytics(analyticsRes);
    } catch {
      // ignore transient startup errors
    }
  }, [user]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData, activeTab]);

  useEffect(() => {
    if (!user) return;
    const sock = getSocket();
    if (!sock) return;

    const onPresence = (presenceMap) => {
      setRooms((prev) =>
        prev.map((r) => ({
          ...r,
          activeParticipants: presenceMap[r.code] || 0,
        }))
      );
    };

    const onOnlineUsers = (onlineIds) => {
      const onlineSet = new Set(onlineIds || []);
      setContacts((prev) =>
        prev.map((c) => ({
          ...c,
          online: onlineSet.has(c.id),
        }))
      );
    };

    const onRoomCreated = (newRoom) => {
      setRooms((prev) => {
        if (prev.some((r) => r.code === newRoom.code)) return prev;
        return [newRoom, ...prev];
      });
    };

    const onRoomDeleted = ({ code }) => {
      setRooms((prev) => prev.filter((r) => r.code !== code));
      setActiveRoomSession((curr) => (curr?.code === code ? null : curr));
      setGreenRoomState((curr) => (curr?.code === code ? null : curr));
    };

    sock.on('workspace-presence', onPresence);
    sock.on('online-users', onOnlineUsers);
    sock.on('room-created', onRoomCreated);
    sock.on('room-deleted', onRoomDeleted);
    return () => {
      sock.off('workspace-presence', onPresence);
      sock.off('online-users', onOnlineUsers);
      sock.off('room-created', onRoomCreated);
      sock.off('room-deleted', onRoomDeleted);
    };
  }, [user]);

  const handleCreateRoom = async ({ title, category, waitingRoomEnabled = false }) => {
    try {
      const data = await api.createRoom({ title, category, waitingRoomEnabled });
      setRooms((prev) => [data.room, ...prev]);
      addToast(
        `Created encrypted ${category === 'team-chat' ? 'channel' : 'studio'} ${data.room.code}`,
        'success'
      );
      return data.room;
    } catch (err) {
      addToast(err.message, 'error');
      return null;
    }
  };

  const handleJoinRoom = async (code, mode = 'video') => {
    const normalized = code.trim().toUpperCase();
    try {
      await api.getRoom(normalized);
      setActiveRoomSession(null);
      setGreenRoomState({ code: normalized, mode, waitingPending: false });
    } catch {
      const created = await handleCreateRoom({
        title: `Studio ${normalized}`,
        category: 'meeting',
      });
      if (created) {
        setActiveRoomSession(null);
        setGreenRoomState({ code: created.code, mode, waitingPending: false });
      } else {
        addToast(`Room "${normalized}" not found`, 'error');
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen huddleup-studio-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#8B5CF6] flex items-center justify-center animate-pulse">
            <span className="w-3 h-3 rounded-full bg-[#A3E635]" />
          </div>
          <span className="text-xs font-semibold text-[#A1A1AA]">
            Initializing HuddleUp E2EE session...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  if (activeRoomSession) {
    return (
      <MeetingRoomView
        roomCode={activeRoomSession.code}
        initialMode={activeRoomSession.mode}
        initialConfig={activeRoomSession.joinConfig}
        onMoveToWaiting={() => {
          const code = activeRoomSession.code;
          const mode = activeRoomSession.mode;
          setActiveRoomSession(null);
          setGreenRoomState({ code, mode, waitingPending: true });
        }}
        onExitToDashboard={() => {
          setActiveRoomSession(null);
          loadWorkspaceData();
        }}
      />
    );
  }

  if (greenRoomState) {
    return (
      <GreenRoomView
        roomCode={greenRoomState.code}
        initialMode={greenRoomState.mode}
        initialWaitingPending={greenRoomState.waitingPending}
        onCancel={() => {
          setGreenRoomState(null);
          loadWorkspaceData();
        }}
        onEnterRoom={(joinConfig) => {
          const code = greenRoomState.code;
          const mode = joinConfig.initialMode || greenRoomState.mode;
          setGreenRoomState(null);
          setActiveRoomSession({ code, mode, joinConfig });
        }}
      />
    );
  }

  return (
    <>
      <DashboardLayout
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        rooms={rooms}
        contacts={contacts}
        files={files}
        analytics={analytics}
        onJoinRoom={handleJoinRoom}
        onCreateRoom={handleCreateRoom}
        onOpenSecurity={() => setSecurityModalOpen(true)}
        onRefreshFiles={loadWorkspaceData}
      />

      <SecurityInspectorModal
        open={securityModalOpen}
        onClose={() => setSecurityModalOpen(false)}
        roomCode="WORKSPACE"
        roomKeyFingerprint={identityFingerprint}
        e2eeEnabled
      />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ToastProvider>
  );
}
