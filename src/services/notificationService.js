import api from '@/api/apiClient';

export const notificationService = {
  async getNotifications() {
    try {
      const rows = await api.entities.Notification.list();
      return rows.map((n) => ({
        ...n,
        body: n.message || n.body,
        priority: n.type === 'repair_completed' ? 'high' : 'medium',
      }));
    } catch {
      return [];
    }
  },

  async markAsRead(id) {
    await api.entities.Notification.markRead(id);
    return true;
  },

  async markAllAsRead() {
    await api.entities.Notification.markAllRead();
    return true;
  },
};
