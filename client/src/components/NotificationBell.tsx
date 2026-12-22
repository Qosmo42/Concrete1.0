import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { getSocket } from '../lib/socket';
import type { NotificationItem } from '../types';

export default function NotificationBell() {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // load existing notifications, then listen for new ones live
  useEffect(() => {
    let cancelled = false;

    api
      .get<{ notifications: NotificationItem[]; unreadCount: number }>('/notifications')
      .then(({ data }) => {
        if (cancelled) return;
        setItems(data.notifications);
        setUnread(data.unreadCount);
      })
      .catch(() => {
        /* bell is optional, ignore errors */
      });

    const socket = getSocket();
    const onNew = ({ notification }: { notification: NotificationItem }) => {
      setItems((prev) => [notification, ...prev].slice(0, 30));
      setUnread((n) => n + 1);
    };
    socket.on('notification:new', onNew);

    return () => {
      cancelled = true;
      socket.off('notification:new', onNew);
    };
  }, []);

  // close when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  async function markAllRead() {
    await api.patch('/notifications/read', {});
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
  }

  function openItem(n: NotificationItem) {
    setOpen(false);
    if (n.projectId) navigate(`/p/${n.projectId}`);
  }

  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100"
        aria-label="Notifications"
      >
        &#128276;
        {unread > 0 && (
          <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <span className="font-semibold">Notifications</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-xs text-indigo-600 hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 && <p className="p-4 text-sm text-slate-500">Nothing yet.</p>}
            {items.map((n) => (
              <button
                key={n._id}
                onClick={() => openItem(n)}
                className={`block w-full border-b border-slate-50 px-4 py-3 text-left text-sm hover:bg-slate-50 ${
                  n.isRead ? 'text-slate-500' : 'bg-indigo-50/50 font-medium'
                }`}
              >
                <p>{n.message}</p>
                <time className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</time>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
