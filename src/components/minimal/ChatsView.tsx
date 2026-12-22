import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Lock, MessageSquare, Plus, Send, Trash2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useFirebase } from '../../lib/FirebaseContext';
import {
  createChatRoom,
  deleteChatMessage,
  deleteChatRoom,
  sendChatMessage,
} from '../../lib/firestoreService';
import {
  AppUserRole,
  ChatMessage,
  ChatRoom,
  formatTimestamp,
} from '../../lib/firestoreTypes';
import { NotificationKind } from '../../shared/types';

interface ChatsViewProps {
  onSignIn: () => void;
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

const ROLE_TEXT: Record<AppUserRole, string> = {
  admin: 'Адмін',
  curator: 'Куратор',
  jury: 'Журі',
  participant: 'Учасник',
};

export function ChatsView({ onSignIn, notify }: ChatsViewProps) {
  const { authReady, user, profile, isAdmin, isStaff } = useFirebase();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [showNewRoom, setShowNewRoom] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomScope, setRoomScope] = useState<'public' | 'staff'>('public');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) {
      setRooms([]);
      return;
    }
    const q = isStaff
      ? query(collection(db, 'chatRooms'), limit(30))
      : query(collection(db, 'chatRooms'), where('scope', '==', 'public'), limit(30));

    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .sort((a, b) => (b.lastMessageAt?.toMillis() || 0) - (a.lastMessageAt?.toMillis() || 0));
        setRooms(list);
        setActiveRoomId((prev) =>
          prev && list.some((r) => r.id === prev) ? prev : list[0]?.id || ''
        );
      },
      (err) => console.error('Chat rooms listener error:', err)
    );
  }, [authReady, uid, isStaff]);

  useEffect(() => {
    if (!authReady || !uid || !activeRoomId) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chatRooms', activeRoomId, 'messages'),
      where('roomId', '==', activeRoomId),
      orderBy('createdAt', 'asc'),
      limit(100)
    );

    return onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
        );
      },
      (err) => console.error('Chat messages listener error:', err)
    );
  }, [authReady, uid, activeRoomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeRoomId]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !activeRoomId || !draft.trim()) return;
    setSending(true);
    try {
      await sendChatMessage({
        roomId: activeRoomId,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Учасник',
        authorRole: isAdmin ? 'admin' : profile?.role || 'participant',
        authorPhoto: profile?.photoURL || user.photoURL || '',
        text: draft.trim(),
      });
      setDraft('');
    } catch (err) {
      notify(
        'error',
        'Повідомлення не надіслано',
        err instanceof Error ? err.message : 'Спробуйте ще раз.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !roomName.trim()) return;
    try {
      await createChatRoom({
        name: roomName.trim(),
        description: roomDesc.trim(),
        scope: roomScope,
        createdBy: user.uid,
      });
      setRoomName('');
      setRoomDesc('');
      setShowNewRoom(false);
      notify('success', 'Кімнату створено', `Чат «${roomName.trim()}» доступний.`);
    } catch (err) {
      notify(
        'error',
        'Помилка',
        err instanceof Error ? err.message : 'Не вдалося створити чат.'
      );
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center">
        <div className="min-card p-8 space-y-4">
          <MessageSquare className="w-8 h-8 text-[var(--accent)] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[var(--ink)]">
            Чати учасників
          </h1>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            Увійдіть через Google, щоб долучитися до обговорень з учасниками, кураторами та організаторами конкурсу.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-btn-primary rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            Увійти через Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Чати учасників
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Спілкування у реальному часі між усіма підключеними акаунтами.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowNewRoom((v) => !v)}
            className="min-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {showNewRoom ? 'Скасувати' : 'Новий чат'}
          </button>
        )}
      </div>

      {isAdmin && showNewRoom && (
        <form onSubmit={handleCreateRoom} className="min-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <input
            type="text"
            placeholder="Назва чату"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            className="min-input px-3 py-2 text-sm"
            maxLength={80}
            required
          />
          <input
            type="text"
            placeholder="Короткий опис"
            value={roomDesc}
            onChange={(e) => setRoomDesc(e.target.value)}
            className="min-input px-3 py-2 text-sm"
            maxLength={200}
          />
          <select
            value={roomScope}
            onChange={(e) => setRoomScope(e.target.value as 'public' | 'staff')}
            className="min-input px-3 py-2 text-sm"
          >
            <option value="public">Для всіх учасників</option>
            <option value="staff">Лише куратори, журі й адмін</option>
          </select>
          <button
            type="submit"
            className="min-btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
          >
            Створити
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 min-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] text-xs font-semibold text-[var(--ink-muted)]">
            Кімнати ({rooms.length})
          </div>
          {rooms.length === 0 ? (
            <div className="p-6 text-xs text-[var(--ink-muted)]">
              Кімнат ще не створено. Адміністратор може створити перший чат.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {rooms.map((room) => {
                const active = room.id === activeRoomId;
                return (
                  <div
                    key={room.id}
                    className={`flex items-start justify-between gap-2 px-4 py-3 transition-colors ${
                      active ? 'bg-[var(--surface-muted)]' : 'hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(room.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)] truncate">
                        {room.scope === 'staff' && (
                          <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                        )}
                        <span className="truncate">{room.name}</span>
                      </div>
                      {room.description && (
                        <div className="mt-0.5 text-xs text-[var(--ink-muted)] truncate">
                          {room.description}
                        </div>
                      )}
                      <div className="mt-1 text-[11px] font-tabular text-[var(--ink-muted)]">
                        {room.messageCount} повід.
                      </div>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteChatRoom(room.id);
                          notify('success', 'Видалено', `Чат «${room.name}» видалено.`);
                        }}
                        className="text-[var(--ink-muted)] hover:text-[var(--danger)] p-1 cursor-pointer shrink-0"
                        title="Видалити кімнату"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 min-card flex flex-col h-[540px] overflow-hidden">
          {!activeRoom ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-[var(--ink-muted)]">
              Оберіть кімнату чату зліва.
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--ink)] truncate flex items-center gap-1.5">
                    {activeRoom.scope === 'staff' && (
                      <Lock className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                    )}
                    {activeRoom.name}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] truncate">
                    {activeRoom.description || 'Чат учасників'}
                  </div>
                </div>
                <span className="text-xs font-tabular text-[var(--ink-muted)] shrink-0">
                  {activeRoom.scope === 'staff' ? 'Закритий' : 'Відкритий'}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto min-scroll p-5 space-y-4">
                {messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-[var(--ink-muted)]">
                    Поки що немає повідомлень. Напишіть першим!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.authorId === user.uid;
                    const canDelete = isAdmin || isMine;
                    return (
                      <div key={msg.id} className="group flex items-start gap-3">
                        {msg.authorPhoto ? (
                          <img
                            src={msg.authorPhoto}
                            alt={msg.authorName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover border border-[var(--border)] shrink-0 mt-0.5"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                            {msg.authorName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs flex flex-wrap items-center gap-x-1.5">
                              <span className="font-semibold text-[var(--ink)]">
                                {msg.authorName}
                              </span>
                              <span className="text-[var(--ink-muted)]">·</span>
                              <span
                                className={
                                  msg.authorRole === 'admin'
                                    ? 'text-[var(--danger)] font-medium'
                                    : msg.authorRole === 'curator'
                                      ? 'text-[var(--ok)] font-medium'
                                      : 'text-[var(--ink-muted)]'
                                }
                              >
                                {ROLE_TEXT[msg.authorRole]}
                              </span>
                              <span className="text-[var(--ink-muted)]">·</span>
                              <span className="font-tabular text-[var(--ink-muted)]">
                                {formatTimestamp(msg.createdAt)}
                              </span>
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => deleteChatMessage(activeRoom.id, msg.id)}
                                className="opacity-0 group-hover:opacity-100 text-[var(--ink-muted)] hover:text-[var(--danger)] transition-opacity p-0.5 cursor-pointer"
                                title="Видалити"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-[var(--ink-secondary)] whitespace-pre-wrap break-words leading-relaxed">
                            {msg.text}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3.5 border-t border-[var(--border)] bg-[var(--surface-muted)] flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Написати повідомлення..."
                  className="min-input flex-1 px-3.5 py-2 text-sm"
                  maxLength={1000}
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Надіслати
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
