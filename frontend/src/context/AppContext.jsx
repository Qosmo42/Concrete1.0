import React, { createContext, useContext, useState, useCallback, useMemo, useEffect } from 'react';
import { api } from '../api';
import { useLocalStorage } from '../hooks/useLocalStorage';
import {
  OPPORTUNITIES,
  INITIAL_HELP_REQUESTS,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_USER,
  MEDIA,
} from '../data/mockData';

const AppContext = createContext(null);

const BLANK = { ...DEFAULT_USER, name: '', email: '', bio: '', skills: [], phone: '', availability: '', hoursLogged: 0 };
const withImage = (r) => ({ ...r, image: MEDIA.ctaHands });

export function AppProvider({ children }) {
  const [user, setUser] = useLocalStorage('hh_api_user', BLANK);
  const [isAuthenticated, setIsAuthenticated] = useLocalStorage('hh_api_auth', false);
  const [applications, setApplications] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [helpRequests, setHelpRequests] = useState([]);
  const [slots, setSlots] = useState({});
  const [notifications, setNotifications] = useLocalStorage(
    'hh_notifications',
    DEFAULT_NOTIFICATIONS
  );
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, { type = 'success', title = '', duration = 3800 } = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type, title }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, duration);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addNotification = useCallback(
    (title, message, tone = 'sage') => {
      const next = {
        id: `notif-${Date.now()}`,
        title,
        message,
        time: new Date().toISOString(),
        read: false,
        tone,
      };
      setNotifications((prev) => [next, ...prev]);
    },
    [setNotifications]
  );

  const fail = useCallback((e) => addToast(e.message, { type: 'warning' }), [addToast]);

  const refresh = useCallback(async () => {
    try {
      const list = await api('/opportunities');
      setSlots(Object.fromEntries(list.map((o) => [o.id, o.availableSlots])));
      setHelpRequests((await api('/help-requests')).map(withImage).reverse());
      if (!isAuthenticated) { setApplications([]); setSavedIds([]); return; }
      try {
        const me = await api('/me');
        setSavedIds(me.savedIds);
        setApplications(await api(me.role === 'admin' ? '/admin/applications' : '/applications'));
      } catch (e) {
        localStorage.removeItem('hh_token');
        setIsAuthenticated(false);
      }
    } catch (e) { fail(e); }
  }, [isAuthenticated, setIsAuthenticated, fail]);

  useEffect(() => { refresh(); }, [refresh]);

  const signIn = useCallback(async (path, body) => {
    try {
      const { token, user: u } = await api(path, 'POST', body);
      localStorage.setItem('hh_token', token);
      setUser({ ...BLANK, ...u });
      setIsAuthenticated(true);
      addToast(`Signed in as ${u.name}`);
      return true;
    } catch (e) { fail(e); return false; }
  }, [addToast, fail, setIsAuthenticated, setUser]);
  const login = useCallback((email, password) => signIn('/auth/login', { email, password }), [signIn]);
  const register = useCallback((data) => signIn('/auth/register', data), [signIn]);

  const logout = useCallback(() => {
    localStorage.removeItem('hh_token');
    setIsAuthenticated(false);
    addToast('You have been signed out safely.', { type: 'info' });
  }, [addToast, setIsAuthenticated]);

  const updateProfile = useCallback(
    (updates) => {
      setUser((prev) => ({ ...prev, ...updates }));
      addToast('Your volunteer profile changes are saved.', {
        title: 'Profile Updated',
        type: 'success',
      });
    },
    [addToast, setUser]
  );

  const run = useCallback(async (action, message) => {
    try {
      await action();
      await refresh();
      if (message) addToast(message);
      return true;
    } catch (e) {
      fail(isAuthenticated ? e : new Error('Please log in first.'));
      return false;
    }
  }, [refresh, addToast, fail, isAuthenticated]);
  const applyToOpportunity = (id, note = '') => run(() => api(`/applications/${id}`, 'POST', { note }), 'Application submitted!');
  const withdrawApplication = (id) => run(() => api(`/applications/${id}`, 'DELETE'), 'Application withdrawn.');
  const toggleSaveOpportunity = (id) => run(() => api(`/saved/${id}`, 'POST'));
  const addHelpRequest = ({ title, category, description, location, urgency }) =>
    run(() => api('/help-requests', 'POST', { title, category, description, location, urgency }), 'Request submitted!');
  const pledgeSupport = (id) => run(() => api(`/help-requests/${id}/pledge`, 'POST'), 'Support pledged. Thank you!');
  const updateHelpRequestStatus = (id, status) =>
    run(() => api(`/admin/help-requests/${id}`, 'PATCH', { status }), `Status updated to ${status}.`);

  const markNotificationRead = useCallback(
    (id) => {
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
    },
    [setNotifications]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    addToast('All notifications marked as read.', { type: 'info' });
  }, [addToast, setNotifications]);

  const opportunitiesWithLiveSlots = useMemo(() => {
    const appliedIds = new Set(applications.map((a) => a.opportunityId));
    return OPPORTUNITIES.map((opp) => ({
      ...opp,
      isApplied: appliedIds.has(opp.id),
      isSaved: savedIds.includes(opp.id),
      availableSlots: slots[opp.id] ?? opp.availableSlots,
      liveAvailableSlots: slots[opp.id] ?? opp.availableSlots,
    }));
  }, [applications, savedIds, slots]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const value = {
    user,
    isAuthenticated,
    opportunities: opportunitiesWithLiveSlots,
    applications,
    savedIds,
    helpRequests,
    notifications,
    unreadCount,
    toasts,
    addToast,
    dismissToast,
    login,
    register,
    logout,
    updateProfile,
    applyToOpportunity,
    withdrawApplication,
    toggleSaveOpportunity,
    addHelpRequest,
    pledgeSupport,
    updateHelpRequestStatus,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
