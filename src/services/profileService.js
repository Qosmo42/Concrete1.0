import api from '@/api/apiClient';

export const LEVELS = [
  { level: 'Road Scout', points: 0, maxXp: 499, badge: '🔍', description: 'Beginner rank. Can file basic road issues.' },
  { level: 'Road Reporter', points: 500, maxXp: 1999, badge: '📋', description: 'Experienced reporter. Reports carry higher priority.' },
  { level: 'Road Guardian', points: 2000, maxXp: 4999, badge: '🛡️', description: 'Community validator. Can verify and flag other reports.' },
  { level: 'Road Inspector', points: 5000, maxXp: 14999, badge: '🔎', description: 'Trusted citizen. Direct line to regional road authorities.' },
  { level: 'Road Champion', points: 15000, maxXp: Infinity, badge: '🏆', description: 'Top civic contributor in Hyderabad.' },
];

export const profileService = {
  async getProfile() {
    const user = await api.auth.me();
    return {
      ...user,
      display_name: user.full_name,
      points: user.xp || 0,
      profile_image_url: user.avatar_url || null,
    };
  },

  async updateProfile(updates) {
    const me = await api.auth.me();
    const updated = await api.entities.UserProfile.update(me.id, {
      full_name: updates.display_name || updates.full_name || me.full_name,
      ward: updates.ward ?? me.ward,
      phone: updates.phone ?? me.phone,
    });
    return {
      ...updated,
      display_name: updated.full_name,
      points: updated.xp || 0,
    };
  },

  getLevelHierarchy() {
    return LEVELS;
  },
};
