import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import {
  OPPORTUNITIES,
  INITIAL_HELP_REQUESTS,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_USER,
} from '../data/mockData';

const AppContext = createContext(null);

const INITIAL_APPLICATIONS = [
  {
    id: 'app-1',
    opportunityId: 'harvest-food-drive',
    status: 'Confirmed',
    appliedAt: new Date(Date.now() - 1000 * 60 * 60 * 30).toISOString(),
    note: 'Happy to assist with lifting produce boxes and greeting guests.',
  },
  {
    id: 'app-2',
    opportunityId: 'cedar-park-reforestation',
    status: 'Confirmed',
    appliedAt: new Date(Date.now() - 1000 * 60 * 60 * 96).toISOString(),
    note: 'Bringing two friends along if additional spots open up!',
  },
  {
    id: 'app-3',
    opportunityId: 'reading-buddies-mentorship',
    status: 'Pending Review',
    appliedAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    note: 'Love working with grades 2–4 on storytelling.',
  },
];

export function AppProvider({ children }) {
  const [user, setUser] = useLocalStorage('hh_user', DEFAULT_USER);
  const [isAuthenticated, setIsAuthenticated] = useLocalStorage('hh_auth', true);
  const [applications, setApplications] = useLocalStorage('hh_applications', INITIAL_APPLICATIONS);
  const [savedIds, setSavedIds] = useLocalStorage('hh_saved', [
    'sunrise-coastal-cleanup',
    'porch-tea-companions',
  ]);
  const [helpRequests, setHelpRequests] = useLocalStorage('hh_help_requests', INITIAL_HELP_REQUESTS);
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

  const login = useCallback(
    (email, nameOverride, role = 'volunteer') => {
      setUser((prev) => ({
        ...prev,
        email: email || prev.email,
        role,
        name: nameOverride || prev.name || (email || '').split('@')[0] || 'Volunteer',
      }));
      setIsAuthenticated(true);
      addToast('Welcome back to your HelpHands impact hub.', {
        title: `Signed in as ${nameOverride || user?.name || email}`,
        type: 'success',
      });
    },
    [addToast, setIsAuthenticated, setUser, user?.name]
  );

  const register = useCallback(
    ({ name, email, location, role = 'volunteer' }) => {
      setUser({
        ...DEFAULT_USER,
        name,
        email,
        role,
        location: location || 'Austin, TX',
        hoursLogged: 0,
        joinedDate: 'December 2026',
      });
      setIsAuthenticated(true);
      addNotification(
        'Welcome to HelpHands!',
        'Your volunteer profile is ready. Explore local opportunities to book your first shift.',
        'peach'
      );
      addToast('Account created! Ready to make your first impact.', {
        title: `Welcome, ${name}!`,
        type: 'success',
      });
    },
    [addNotification, addToast, setIsAuthenticated, setUser]
  );

  const logout = useCallback(() => {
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

  const applyToOpportunity = useCallback(
    (opportunityId, note = '') => {
      const opp = OPPORTUNITIES.find((item) => item.id === opportunityId);
      if (!opp) return false;

      if (opp.availableSlots <= 0) {
        addToast('This shift is full right now. Check back for cancellations.', {
          type: 'warning',
          title: 'Waitlist Only',
        });
        return false;
      }

      const exists = applications.some((app) => app.opportunityId === opportunityId);
      if (exists) {
        addToast('You have already applied for this opportunity.', {
          type: 'info',
          title: 'Already Registered',
        });
        return false;
      }

      const nextApp = {
        id: `app-${Date.now()}`,
        opportunityId,
        status: 'Confirmed',
        appliedAt: new Date().toISOString(),
        note,
      };
      setApplications((prev) => [nextApp, ...prev]);
      addNotification(
        `Spot Reserved: ${opp.title}`,
        `${opp.date} · ${opp.time} at ${opp.location}. Check your dashboard for shift details.`,
        'sage'
      );
      addToast(`You're confirmed for ${opp.title}!`, {
        title: 'Application Submitted',
        type: 'success',
      });
      return true;
    },
    [addNotification, addToast, applications, setApplications]
  );

  const withdrawApplication = useCallback(
    (opportunityId) => {
      const opp = OPPORTUNITIES.find((item) => item.id === opportunityId);
      setApplications((prev) => prev.filter((app) => app.opportunityId !== opportunityId));
      addToast(opp ? `Canceled RSVP for ${opp.title}.` : 'Application withdrawn.', {
        type: 'info',
      });
    },
    [addToast, setApplications]
  );

  const toggleSaveOpportunity = useCallback(
    (opportunityId) => {
      const opp = OPPORTUNITIES.find((item) => item.id === opportunityId);
      if (savedIds.includes(opportunityId)) {
        setSavedIds((prev) => prev.filter((id) => id !== opportunityId));
        addToast(opp ? `Removed "${opp.title}" from saved.` : 'Removed from saved.', {
          type: 'info',
        });
        return;
      }
      setSavedIds((prev) => (prev.includes(opportunityId) ? prev : [opportunityId, ...prev]));
      addToast(opp ? `Saved "${opp.title}" to your wishlist.` : 'Saved to wishlist.', {
        title: 'Saved Opportunity',
        type: 'success',
      });
    },
    [addToast, savedIds, setSavedIds]
  );

  const addHelpRequest = useCallback(
    (payload) => {
      const next = {
        id: `req-${Date.now()}`,
        ...payload,
        status: 'In Review',
        createdAt: new Date().toISOString(),
        supporters: 1,
      };
      setHelpRequests((prev) => [next, ...prev]);
      addNotification(
        'Help Request Published',
        `Your request "${payload.title}" is now visible to local volunteers in ${payload.location}.`,
        'peach'
      );
      addToast('Community members can now pledge support.', {
        title: 'Request Submitted!',
        type: 'success',
      });
      return next;
    },
    [addNotification, addToast, setHelpRequests]
  );

  const updateHelpRequestStatus = useCallback((requestId, status) => {
    setHelpRequests((prev) => prev.map((req) => req.id === requestId ? { ...req, status } : req));
    addToast(`Request status updated to ${status}.`, { type: 'success' });
  }, [addToast, setHelpRequests]);

  const pledgeSupport = useCallback(
    (requestId) => {
      setHelpRequests((prev) =>
        prev.map((req) =>
          req.id === requestId ? { ...req, supporters: (req.supporters || 0) + 1 } : req
        )
      );
      addToast('Thank you! Your offer to help has been shared with the requester.', {
        title: 'Support Pledged',
        type: 'success',
      });
    },
    [addToast, setHelpRequests]
  );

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
      liveAvailableSlots: appliedIds.has(opp.id)
        ? Math.max(0, opp.availableSlots - 1)
        : opp.availableSlots,
    }));
  }, [applications, savedIds]);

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
