import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchDocument, logoutStaffUser } from '../services/database';
import { isPlatformAdminUser } from '../lib/constants';
import type { CustomerProfile, UserRecord } from '../types/models';

interface AuthContextValue {
  staffUser: UserRecord | null;
  customerProfile: CustomerProfile | null;
  authReady: boolean;
  setStaffSession: (user: UserRecord | null) => void;
  setCustomerSession: (customer: CustomerProfile | null) => void;
  refreshCustomerProfile: () => Promise<void>;
  signOutStaff: () => Promise<void>;
  signOutCustomer: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STAFF_SESSION_KEY = 'cremastamp_staff_uid';
const STAFF_SESSION_PROFILE_KEY = 'cremastamp_staff_profile';
const CUSTOMER_SESSION_KEY = 'cremastamp_customer_uid';

function readStoredStaffProfile(): UserRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const staffUid = localStorage.getItem(STAFF_SESSION_KEY);
    const raw = localStorage.getItem(STAFF_SESSION_PROFILE_KEY);
    if (!staffUid || !raw) return null;
    const parsed = JSON.parse(raw) as UserRecord;
    if (!parsed || parsed.id !== staffUid) return null;
    if (parsed.role === 'super_admin' && !isPlatformAdminUser(parsed)) {
      localStorage.removeItem(STAFF_SESSION_KEY);
      localStorage.removeItem(STAFF_SESSION_PROFILE_KEY);
      return null;
    }
    if (parsed.role === 'cafe_owner' && !parsed.active) {
      localStorage.removeItem(STAFF_SESSION_KEY);
      localStorage.removeItem(STAFF_SESSION_PROFILE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearStoredStaff() {
  try {
    localStorage.removeItem(STAFF_SESSION_KEY);
    localStorage.removeItem(STAFF_SESSION_PROFILE_KEY);
    sessionStorage.removeItem(STAFF_SESSION_KEY);
    sessionStorage.removeItem(STAFF_SESSION_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Hydrate immediately from localStorage so approved owners never have to log in again
  const [staffUser, setStaffUser] = useState<UserRecord | null>(() => readStoredStaffProfile());
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(readStoredStaffProfile()));

  useEffect(() => {
    let mounted = true;
    async function restoreSessions() {
      try {
        const staffUid = localStorage.getItem(STAFF_SESSION_KEY);
        const cachedProfile = readStoredStaffProfile();

        if (staffUid && cachedProfile) {
          if (cachedProfile.role === 'super_admin') {
            if (isPlatformAdminUser(cachedProfile)) {
              if (mounted) setStaffUser(cachedProfile);
            } else {
              clearStoredStaff();
              if (mounted) setStaffUser(null);
            }
          } else if (cachedProfile.role === 'cafe_owner') {
            // Keep approved session alive immediately while verifying status in the background
            if (mounted) setStaffUser(cachedProfile);
            try {
              const [userDoc, cafeDoc] = await Promise.all([
                fetchDocument('users', staffUid),
                cachedProfile.cafeId ? fetchDocument('cafes', cachedProfile.cafeId) : Promise.resolve(null),
              ]);
              // ONLY revoke session when backend explicitly returns revoked/pending/rejected status
              const explicitlyRevoked =
                (userDoc !== null && !userDoc.active) ||
                (cafeDoc !== null && (cafeDoc.approvalStatus !== 'approved' || !cafeDoc.active));
              if (explicitlyRevoked) {
                clearStoredStaff();
                await logoutStaffUser().catch(() => {});
                if (mounted) setStaffUser(null);
              } else if (userDoc && userDoc.active && mounted) {
                setStaffUser(userDoc);
                try {
                  const { passwordHash: _omit, ...safeUser } = userDoc;
                  localStorage.setItem(STAFF_SESSION_PROFILE_KEY, JSON.stringify(safeUser));
                } catch {
                  // ignore storage quota/privacy restrictions
                }
              }
            } catch {
              // Network/offline issue — preserve persistent login so owner stays signed in
            }
          }
        } else if (staffUid) {
          const userDoc = await fetchDocument('users', staffUid).catch(() => null);
          if (userDoc && userDoc.active) {
            if (userDoc.role === 'super_admin' && !isPlatformAdminUser(userDoc)) {
              clearStoredStaff();
            } else if (userDoc.role === 'cafe_owner' && userDoc.cafeId) {
              const cafeDoc = await fetchDocument('cafes', userDoc.cafeId).catch(() => null);
              if (cafeDoc && cafeDoc.approvalStatus === 'approved' && cafeDoc.active) {
                try {
                  const { passwordHash: _omit, ...safeUser } = userDoc;
                  localStorage.setItem(STAFF_SESSION_PROFILE_KEY, JSON.stringify(safeUser));
                } catch {
                  // ignore storage quota/privacy restrictions
                }
                if (mounted) setStaffUser(userDoc);
              } else if (cafeDoc) {
                clearStoredStaff();
              }
            } else if (mounted) {
              setStaffUser(userDoc);
            }
          } else if (userDoc === null) {
            clearStoredStaff();
          }
        }

        const custUid = localStorage.getItem(CUSTOMER_SESSION_KEY);
        if (custUid) {
          const custDoc = await fetchDocument('customers', custUid).catch(() => null);
          if (mounted && custDoc) {
            setCustomerProfile(custDoc);
          }
        }
      } catch {
        // Keep persistent session intact on transient errors
      } finally {
        if (mounted) setAuthReady(true);
      }
    }
    restoreSessions();
    return () => {
      mounted = false;
    };
  }, []);

  const setStaffSession = (user: UserRecord | null) => {
    if (user && user.role === 'super_admin' && !isPlatformAdminUser(user)) {
      clearStoredStaff();
      setStaffUser(null);
      return;
    }
    setStaffUser(user);
    if (user) {
      try {
        localStorage.setItem(STAFF_SESSION_KEY, user.id);
        const { passwordHash: _omit, ...safeUser } = user;
        localStorage.setItem(STAFF_SESSION_PROFILE_KEY, JSON.stringify(safeUser));
      } catch {
        // ignore storage quota/privacy restrictions
      }
    } else {
      clearStoredStaff();
    }
  };

  const setCustomerSession = (customer: CustomerProfile | null) => {
    setCustomerProfile(customer);
    try {
      if (customer) {
        localStorage.setItem(CUSTOMER_SESSION_KEY, customer.id);
      } else {
        localStorage.removeItem(CUSTOMER_SESSION_KEY);
      }
    } catch {
      // ignore storage quota/privacy restrictions
    }
  };

  const refreshCustomerProfile = async () => {
    if (!customerProfile) return;
    const latest = await fetchDocument('customers', customerProfile.id);
    if (latest) setCustomerProfile(latest);
  };

  const signOutStaff = async () => {
    await logoutStaffUser();
    setStaffSession(null);
  };

  const signOutCustomer = () => {
    setCustomerSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        staffUser,
        customerProfile,
        authReady,
        setStaffSession,
        setCustomerSession,
        refreshCustomerProfile,
        signOutStaff,
        signOutCustomer,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
