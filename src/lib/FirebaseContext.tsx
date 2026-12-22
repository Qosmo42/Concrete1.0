import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  testConnection,
} from './firebase';
import {
  ensureUserProfile,
  initializeCoreDatabase,
  makeDefaultConfig,
} from './firestoreService';
import {
  ComplaintItem,
  ContestEdition,
  FirestoreArchive,
  FirestoreCountry,
  FirestoreJuryVote,
  FirestoreTeleVote,
  NewsPost,
  PersistentContestConfig,
  UserPublicProfile,
} from './firestoreTypes';
import {
  applyThemeToDocument,
  DEFAULT_THEME_SETTINGS,
  loadLocalThemeOverride,
  saveLocalThemeOverride,
  ThemeSettings,
} from './themes';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserPublicProfile | null;
  isAdmin: boolean;
  isCurator: boolean;
  isStaff: boolean;
  config: PersistentContestConfig;
  configExists: boolean;
  countries: FirestoreCountry[];
  contests: ContestEdition[];
  news: NewsPost[];
  archives: FirestoreArchive[];
  juryVotes: FirestoreJuryVote[];
  teleVotes: FirestoreTeleVote[];
  complaints: ComplaintItem[];
  newComplaintsCount: number;
  directoryUsers: UserPublicProfile[];
  activeTheme: ThemeSettings;
  hasLocalThemeOverride: boolean;
  setLocalTheme: (theme: ThemeSettings) => void;
  resetLocalTheme: () => void;
  refreshProfile: (p: UserPublicProfile) => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);

  const [config, setConfig] = useState<PersistentContestConfig>(makeDefaultConfig());
  const [configExists, setConfigExists] = useState(false);
  const [countries, setCountries] = useState<FirestoreCountry[]>([]);
  const [contests, setContests] = useState<ContestEdition[]>([]);
  const [news, setNews] = useState<NewsPost[]>([]);
  const [archives, setArchives] = useState<FirestoreArchive[]>([]);
  const [juryVotes, setJuryVotes] = useState<FirestoreJuryVote[]>([]);
  const [teleVotes, setTeleVotes] = useState<FirestoreTeleVote[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserPublicProfile[]>([]);
  const [localThemeOverride, setLocalThemeOverride] = useState<Partial<ThemeSettings> | null>(() =>
    loadLocalThemeOverride()
  );

  const serverTheme: ThemeSettings = {
    festiveMode: Boolean(config.festiveMode),
    themeSurfaceMode: config.themeSurfaceMode === 'dark' ? 'dark' : 'light',
    themePreset: config.themePreset || DEFAULT_THEME_SETTINGS.themePreset,
    themeAccent: config.themeAccent || DEFAULT_THEME_SETTINGS.themeAccent,
    themeBg: config.themeBg || DEFAULT_THEME_SETTINGS.themeBg,
    themeSurface: config.themeSurface || DEFAULT_THEME_SETTINGS.themeSurface,
    themeInk: config.themeInk || DEFAULT_THEME_SETTINGS.themeInk,
    snowEnabled: config.snowEnabled ?? DEFAULT_THEME_SETTINGS.snowEnabled,
    lightsEnabled: config.lightsEnabled ?? DEFAULT_THEME_SETTINGS.lightsEnabled,
    ornamentsEnabled: config.ornamentsEnabled ?? DEFAULT_THEME_SETTINGS.ornamentsEnabled,
  };

  const activeTheme: ThemeSettings = localThemeOverride
    ? { ...serverTheme, ...localThemeOverride }
    : serverTheme;

  const setLocalTheme = (next: ThemeSettings) => {
    setLocalThemeOverride(next);
    saveLocalThemeOverride(next);
  };

  const resetLocalTheme = () => {
    setLocalThemeOverride(null);
    saveLocalThemeOverride(null);
  };

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [
    activeTheme.festiveMode,
    activeTheme.themeSurfaceMode,
    activeTheme.themePreset,
    activeTheme.themeAccent,
    activeTheme.themeBg,
    activeTheme.themeSurface,
    activeTheme.themeInk,
    activeTheme.snowEnabled,
    activeTheme.lightsEnabled,
    activeTheme.ornamentsEnabled,
  ]);

  const isAdmin = Boolean(
    user?.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
  const isCurator = isAdmin || profile?.role === 'curator';
  const isStaff = isAdmin || profile?.role === 'curator' || profile?.role === 'jury';

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prof = await ensureUserProfile(nextUser);
          setProfile(prof);
          if (
            nextUser.emailVerified &&
            nextUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
          ) {
            // Safely initialize core docs once if database is brand new
            await initializeCoreDatabase(nextUser.uid).catch(() => undefined);
          }
        } catch (err) {
          console.error('Failed to sync profile:', err);
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Keep own profile live so role promotion to curator/jury updates instantly
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    return onSnapshot(
      doc(db, 'usersPublic', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as UserPublicProfile);
      },
      (err) => console.error('Profile listener error:', err)
    );
  }, [authReady, uid]);

  // Public global config (live)
  useEffect(() => {
    if (!authReady) return;
    return onSnapshot(
      doc(db, 'config', 'main'),
      (snap) => {
        if (snap.exists()) {
          setConfig({ ...makeDefaultConfig(), ...(snap.data() as PersistentContestConfig) });
          setConfigExists(true);
        } else {
          setConfigExists(false);
        }
      },
      (err) => console.error('Config listener error:', err)
    );
  }, [authReady]);

  // Public active countries
  useEffect(() => {
    if (!authReady) return;
    const q = isAdmin
      ? query(collection(db, 'countries'), limit(100))
      : query(collection(db, 'countries'), where('active', '==', true), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as FirestoreCountry)
          .sort((a, b) => a.runningOrder - b.runningOrder);
        setCountries(list);
      },
      (err) => console.error('Countries listener error:', err)
    );
  }, [authReady, isAdmin]);

  // Contests (editions)
  useEffect(() => {
    if (!authReady) return;
    const q = isAdmin
      ? query(collection(db, 'contests'), limit(50))
      : query(collection(db, 'contests'), where('visibility', '==', 'public'), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContestEdition, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setContests(list);
      },
      (err) => console.error('Contests listener error:', err)
    );
  }, [authReady, isAdmin]);

  // Contest News
  useEffect(() => {
    if (!authReady) return;
    const q = isCurator
      ? query(collection(db, 'news'), limit(60))
      : query(collection(db, 'news'), where('published', '==', true), limit(60));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NewsPost, 'id'>) }))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
          });
        setNews(list);
      },
      (err) => console.error('News listener error:', err)
    );
  }, [authReady, isCurator]);

  // Archives
  useEffect(() => {
    if (!authReady) return;
    const q = isAdmin
      ? query(collection(db, 'archives'), limit(30))
      : query(collection(db, 'archives'), where('public', '==', true), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FirestoreArchive, 'id'>) }))
          .sort((a, b) => (b.archivedAt?.toMillis() || 0) - (a.archivedAt?.toMillis() || 0));
        setArchives(list);
      },
      (err) => console.error('Archives listener error:', err)
    );
  }, [authReady, isAdmin]);

  // Jury votes (live leaderboard)
  useEffect(() => {
    if (!authReady) return;
    if ((!configExists || !config.resultsPublic) && !isStaff) {
      setJuryVotes([]);
      return;
    }
    const q = isStaff
      ? query(collection(db, 'juryVotes'), limit(100))
      : query(collection(db, 'juryVotes'), where('locked', '==', true), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        setJuryVotes(snap.docs.map((d) => d.data() as FirestoreJuryVote));
      },
      (err) => console.error('Jury votes listener error:', err)
    );
  }, [authReady, configExists, config.resultsPublic, isStaff]);

  // Televotes (live leaderboard)
  useEffect(() => {
    if (!authReady) return;
    if ((!configExists || !config.resultsPublic) && !isAdmin) {
      setTeleVotes([]);
      return;
    }
    const q = isAdmin
      ? query(collection(db, 'teleVotes'), limit(200))
      : query(
          collection(db, 'teleVotes'),
          where('submittedAt', '>', new Date(0)),
          orderBy('submittedAt', 'desc'),
          limit(200)
        );
    return onSnapshot(
      q,
      (snap) => {
        setTeleVotes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FirestoreTeleVote, 'id'>) }))
        );
      },
      (err) => console.error('Televotes listener error:', err)
    );
  }, [authReady, configExists, config.resultsPublic, isAdmin]);

  // Complaints (author sees own, admin sees ALL live)
  useEffect(() => {
    if (!authReady || !uid) {
      setComplaints([]);
      return;
    }
    const q = isAdmin
      ? query(collection(db, 'complaints'), limit(150))
      : query(collection(db, 'complaints'), where('authorId', '==', uid), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ComplaintItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setComplaints(list);
      },
      (err) => console.error('Complaints listener error:', err)
    );
  }, [authReady, uid, isAdmin]);

  // User Directory (signed-in sees active users, admin sees all)
  useEffect(() => {
    if (!authReady || !uid) {
      setDirectoryUsers([]);
      return;
    }
    const q = isAdmin
      ? query(collection(db, 'usersPublic'), limit(200))
      : query(collection(db, 'usersPublic'), where('active', '==', true), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserPublicProfile)
          .sort((a, b) => (b.joinedAt?.toMillis() || 0) - (a.joinedAt?.toMillis() || 0));
        setDirectoryUsers(list);
      },
      (err) => console.error('Directory users listener error:', err)
    );
  }, [authReady, uid, isAdmin]);

  const newComplaintsCount = isAdmin
    ? complaints.filter((c) => c.status === 'new').length
    : 0;

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        user,
        profile,
        isAdmin,
        isCurator,
        isStaff,
        config,
        configExists,
        countries,
        contests,
        news,
        archives,
        juryVotes,
        teleVotes,
        complaints,
        newComplaintsCount,
        directoryUsers,
        activeTheme,
        hasLocalThemeOverride: Boolean(localThemeOverride),
        setLocalTheme,
        resetLocalTheme,
        refreshProfile: setProfile,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebase must be used inside FirebaseProvider');
  return ctx;
}
