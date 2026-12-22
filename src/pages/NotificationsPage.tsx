import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { NotificationItem } from '../types';

interface NotificationsPageProps {
  notifications: NotificationItem[];
  onRefresh: () => void;
  onSelectBuild: (buildId: string) => void;
}

export function NotificationsPage({
  notifications,
  onRefresh,
  onSelectBuild,
}: NotificationsPageProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    onRefresh();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Notifications
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {unreadCount} unread alert{unreadCount === 1 ? '' : 's'} across pipeline, build, test, and deployment events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === 'all' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === 'unread' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] divide-y divide-slate-200 dark:divide-slate-800">
        {visible.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="h-5 w-5 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm text-slate-500">No notifications in this view.</p>
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-4 flex flex-wrap items-start justify-between gap-4 ${
                !n.read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-sm text-slate-900 dark:text-white">
                    {n.title}
                  </p>
                  {!n.read && <span className="text-xs font-medium text-blue-600 dark:text-blue-400">· Unread</span>}
                  {n.isDemo && <span className="text-xs text-amber-600 dark:text-amber-400">· Demo</span>}
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{n.message}</p>
                <p className="mt-1.5 text-xs text-slate-500">{formatRelativeTime(n.createdAt)}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {n.buildId && (
                  <button
                    type="button"
                    onClick={() => onSelectBuild(n.buildId!)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    View build
                  </button>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
