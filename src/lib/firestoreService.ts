import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_COUNTRIES,
  DEFAULT_JURY_POINTS,
  DEFAULT_TELE_FIXED_60_8,
} from '../shared/defaults';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  AppUserRole,
  ComplaintCategory,
  ComplaintStatus,
  ContestStatus,
  FirestoreArchive,
  FirestoreCountry,
  FirestoreVotingCode,
  NewsCategory,
  PersistentContestConfig,
  UserPublicProfile,
  VoteAllocation,
} from './firestoreTypes';
import { DEFAULT_THEME_SETTINGS, normalizeHex, ThemeSettings } from './themes';

const clampStr = (val: string, max: number) => String(val ?? '').trim().slice(0, max);
const safeId = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64) || `id_${Date.now().toString(36)}`;

export function makeDefaultConfig(): PersistentContestConfig {
  return {
    contestName: 'STAR VISION 09',
    mainTitle: 'STAR VISION 09 — Міжнародний музичний конкурс',
    slogan: 'Мінімалістична платформа для чесного голосування, кураторів та учасників',
    hostCity: 'Стамбул',
    hostCountry: 'Туреччина',
    hostCountryCode: 'TR',
    contestYear: '2026',
    headerNote: 'Сезон 2026',
    footerText: 'STAR VISION 09. Усі дані зберігаються у хмарній базі даних у реальному часі.',
    juryOpen: true,
    teleOpen: true,
    juryDeadline: '2026-12-31T23:59',
    teleDeadline: '2026-12-31T23:59',
    juryPoints: [...DEFAULT_JURY_POINTS],
    teleTotalPoints: 60,
    teleCountryCount: 8,
    teleMode: 'fixed',
    teleFixedDistribution: [...DEFAULT_TELE_FIXED_60_8],
    teleRestrictOwnCountry: true,
    resultsPublic: true,
    seeded: false,
    ...DEFAULT_THEME_SETTINGS,
  };
}

export function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) => {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
    return out;
  };
  return `SV09-${part(4)}-${part(4)}`;
}

// ---------- User Auth Profile Sync ----------
export async function ensureUserProfile(user: User): Promise<UserPublicProfile> {
  const pubRef = doc(db, 'usersPublic', user.uid);
  const privRef = doc(db, 'usersPrivate', user.uid);

  const isBootstrapped =
    Boolean(user.emailVerified) &&
    user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  try {
    const snap = await getDoc(pubRef);
    if (!snap.exists()) {
      const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'Учасник', 80);
      const nickname = clampStr(displayName.split(' ')[0] || 'Учасник', 50);
      const photoURL = clampStr(user.photoURL || '', 400);
      const role: AppUserRole = isBootstrapped ? 'admin' : 'participant';

      const batch = writeBatch(db);
      batch.set(pubRef, {
        uid: user.uid,
        displayName,
        nickname,
        photoURL,
        role,
        assignedCountryIds: [],
        active: true,
        notes: '',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privRef, {
        uid: user.uid,
        email: clampStr(user.email || '', 160),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const fresh = await getDoc(pubRef);
      return fresh.data() as UserPublicProfile;
    }

    // Keep private email fresh without triggering unnecessary public writes
    const data = snap.data() as UserPublicProfile;
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists() || privSnap.data()?.email !== user.email) {
      await setDoc(privRef, {
        uid: user.uid,
        email: clampStr(user.email || '', 160),
        updatedAt: serverTimestamp(),
      });
    }

    // Ensure bootstrapped admin has admin role if somehow demoted on fresh init
    if (isBootstrapped && data.role !== 'admin') {
      await updateDoc(pubRef, {
        role: 'admin',
        updatedAt: serverTimestamp(),
      });
      return { ...data, role: 'admin' };
    }
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `usersPublic/${user.uid}`);
  }
}

export async function updateOwnNickname(uid: string, displayName: string, nickname: string) {
  const ref = doc(db, 'usersPublic', uid);
  try {
    await updateDoc(ref, {
      displayName: clampStr(displayName, 80) || 'Учасник',
      nickname: clampStr(nickname, 50) || 'Учасник',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `usersPublic/${uid}`);
  }
}

// ---------- Admin: Manage Users & Curators ----------
export async function adminUpdateUserRole(
  uid: string,
  payload: {
    role: AppUserRole;
    assignedCountryIds: string[];
    active: boolean;
    notes: string;
  }
) {
  const ref = doc(db, 'usersPublic', uid);
  try {
    await updateDoc(ref, {
      role: payload.role,
      assignedCountryIds: payload.assignedCountryIds.slice(0, 30),
      active: Boolean(payload.active),
      notes: clampStr(payload.notes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `usersPublic/${uid}`);
  }
}

export async function adminDeleteUser(uid: string) {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'usersPublic', uid));
    batch.delete(doc(db, 'usersPrivate', uid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `usersPublic/${uid}`);
  }
}

// ---------- Config & Initial Setup ----------
export async function saveContestConfig(next: Omit<PersistentContestConfig, 'updatedAt'>) {
  const ref = doc(db, 'config', 'main');
  try {
    await setDoc(ref, {
      contestName: clampStr(next.contestName, 80) || 'STAR VISION 09',
      mainTitle: clampStr(next.mainTitle, 120) || 'STAR VISION 09',
      slogan: clampStr(next.slogan, 200),
      hostCity: clampStr(next.hostCity, 80),
      hostCountry: clampStr(next.hostCountry, 80),
      hostCountryCode: clampStr(next.hostCountryCode, 4).toUpperCase().replace(/[^A-Z]/g, '') || 'TR',
      contestYear: clampStr(next.contestYear, 12),
      headerNote: clampStr(next.headerNote, 100),
      footerText: clampStr(next.footerText, 260),
      juryOpen: Boolean(next.juryOpen),
      teleOpen: Boolean(next.teleOpen),
      juryDeadline: clampStr(next.juryDeadline, 40),
      teleDeadline: clampStr(next.teleDeadline, 40),
      juryPoints: next.juryPoints.filter((n) => Number.isFinite(n) && n > 0 && n <= 100).slice(0, 20),
      teleTotalPoints: Math.max(1, Math.min(500, Math.floor(Number(next.teleTotalPoints) || 60))),
      teleCountryCount: Math.max(1, Math.min(20, Math.floor(Number(next.teleCountryCount) || 8))),
      teleMode: next.teleMode === 'flexible' ? 'flexible' : 'fixed',
      teleFixedDistribution: next.teleFixedDistribution
        .filter((n) => Number.isFinite(n) && n > 0)
        .slice(0, 20),
      teleRestrictOwnCountry: Boolean(next.teleRestrictOwnCountry),
      resultsPublic: Boolean(next.resultsPublic),
      seeded: Boolean(next.seeded),
      festiveMode: Boolean(next.festiveMode),
      themeSurfaceMode: next.themeSurfaceMode === 'dark' ? 'dark' : 'light',
      themePreset:
        clampStr(next.themePreset || 'minimal-crimson', 32)
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '') || 'custom',
      themeAccent: normalizeHex(next.themeAccent, DEFAULT_THEME_SETTINGS.themeAccent),
      themeBg: normalizeHex(next.themeBg, DEFAULT_THEME_SETTINGS.themeBg),
      themeSurface: normalizeHex(next.themeSurface, DEFAULT_THEME_SETTINGS.themeSurface),
      themeInk: normalizeHex(next.themeInk, DEFAULT_THEME_SETTINGS.themeInk),
      snowEnabled: Boolean(next.snowEnabled),
      lightsEnabled: Boolean(next.lightsEnabled),
      ornamentsEnabled: Boolean(next.ornamentsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/main');
  }
}

export async function saveThemeConfig(
  current: PersistentContestConfig,
  theme: ThemeSettings
) {
  const { updatedAt: _ignored, ...rest } = current;
  void _ignored;
  await saveContestConfig({
    ...rest,
    ...theme,
    seeded: true,
  });
}

export async function initializeCoreDatabase(adminUid: string) {
  try {
    const batch = writeBatch(db);
    const configRef = doc(db, 'config', 'main');
    const configSnap = await getDoc(configRef);
    if (!configSnap.exists()) {
      batch.set(configRef, {
        ...makeDefaultConfig(),
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    }

    const generalRef = doc(db, 'chatRooms', 'general');
    const generalSnap = await getDoc(generalRef);
    if (!generalSnap.exists()) {
      batch.set(generalRef, {
        name: 'Загальний чат',
        description: 'Спілкування усіх учасників та глядачів конкурсу.',
        scope: 'public',
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        messageCount: 0,
      });
    }

    const staffRef = doc(db, 'chatRooms', 'staff');
    const staffSnap = await getDoc(staffRef);
    if (!staffSnap.exists()) {
      batch.set(staffRef, {
        name: 'Куратори та журі',
        description: 'Закритий робочий чат для кураторів, журі та адміністрації.',
        scope: 'staff',
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        messageCount: 0,
      });
    }

    const contestRef = doc(db, 'contests', 'starvision-09');
    const contestSnap = await getDoc(contestRef);
    if (!contestSnap.exists()) {
      batch.set(contestRef, {
        title: 'STAR VISION 09 — Головний сезон',
        year: '2026',
        hostCity: 'Стамбул',
        hostCountry: 'Туреччина',
        hostCountryCode: 'TR',
        description: 'Основний міжнародний музичний конкурс із живим голосуванням журі та глядачів.',
        status: 'active',
        visibility: 'public',
        startDate: '2026-12-01',
        deadline: '2026-12-31',
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/main');
  }
}

export async function seedStarterCountries() {
  try {
    const batch = writeBatch(db);
    for (const c of DEFAULT_COUNTRIES.slice(0, 8)) {
      const ref = doc(db, 'countries', c.id);
      batch.set(ref, {
        id: c.id,
        code: c.code.toUpperCase().slice(0, 4),
        nameUk: clampStr(c.nameUk, 60),
        nameEn: clampStr(c.nameEn, 60),
        artist: clampStr(c.artist, 80),
        nickname: clampStr(c.nickname, 50),
        songTitle: clampStr(c.songTitle, 100),
        duration: clampStr(c.duration, 12),
        runningOrder: c.runningOrder,
        performanceInfoUk: clampStr(c.performanceInfoUk, 360),
        performanceInfo: clampStr(c.performanceInfo, 360),
        curatorUid: '',
        active: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'countries');
  }
}

// ---------- Countries CRUD ----------
export async function saveCountry(
  input: Omit<FirestoreCountry, 'updatedAt'> & { existingId?: string }
) {
  const cleanCode = input.code.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const id = input.existingId ? safeId(input.existingId) : safeId(input.id || cleanCode);
  const ref = doc(db, 'countries', id);
  try {
    await setDoc(ref, {
      id,
      code: cleanCode,
      nameUk: clampStr(input.nameUk || input.nameEn, 60),
      nameEn: clampStr(input.nameEn || input.nameUk, 60),
      artist: clampStr(input.artist, 80),
      nickname: clampStr(input.nickname || input.artist, 50),
      songTitle: clampStr(input.songTitle, 100),
      duration: clampStr(input.duration || '03:00', 12),
      runningOrder: Math.max(1, Math.min(200, Math.floor(Number(input.runningOrder) || 1))),
      performanceInfoUk: clampStr(input.performanceInfoUk, 360),
      performanceInfo: clampStr(input.performanceInfo || input.performanceInfoUk, 360),
      curatorUid: clampStr(input.curatorUid || '', 128),
      active: input.active !== false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `countries/${id}`);
  }
}

export async function removeCountry(countryId: string) {
  try {
    await deleteDoc(doc(db, 'countries', countryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `countries/${countryId}`);
  }
}

// ---------- New Contests / Editions ----------
export async function saveContestEdition(input: {
  id?: string;
  title: string;
  year: string;
  hostCity: string;
  hostCountry: string;
  hostCountryCode: string;
  description: string;
  status: ContestStatus;
  visibility: 'public' | 'draft';
  startDate: string;
  deadline: string;
  createdBy: string;
}) {
  const id = input.id ? safeId(input.id) : `contest_${Date.now().toString(36)}`;
  const ref = doc(db, 'contests', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        title: clampStr(input.title, 120),
        year: clampStr(input.year, 12),
        hostCity: clampStr(input.hostCity, 80),
        hostCountry: clampStr(input.hostCountry, 80),
        hostCountryCode: clampStr(input.hostCountryCode, 4).toUpperCase(),
        description: clampStr(input.description, 800),
        status: input.status,
        visibility: input.visibility,
        startDate: clampStr(input.startDate, 40),
        deadline: clampStr(input.deadline, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        title: clampStr(input.title, 120),
        year: clampStr(input.year, 12),
        hostCity: clampStr(input.hostCity, 80),
        hostCountry: clampStr(input.hostCountry, 80),
        hostCountryCode: clampStr(input.hostCountryCode, 4).toUpperCase(),
        description: clampStr(input.description, 800),
        status: input.status,
        visibility: input.visibility,
        startDate: clampStr(input.startDate, 40),
        deadline: clampStr(input.deadline, 40),
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `contests/${id}`);
  }
}

export async function deleteContestEdition(id: string) {
  try {
    await deleteDoc(doc(db, 'contests', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contests/${id}`);
  }
}

// ---------- Contest News ----------
export async function saveNewsPost(input: {
  id?: string;
  title: string;
  body: string;
  category: NewsCategory;
  pinned: boolean;
  published: boolean;
  contestId: string;
  authorId: string;
  authorName: string;
}) {
  const id = input.id ? safeId(input.id) : `news_${Date.now().toString(36)}`;
  const ref = doc(db, 'news', id);
  try {
    if (input.id) {
      await updateDoc(ref, {
        title: clampStr(input.title, 140),
        body: clampStr(input.body, 2400),
        category: input.category,
        pinned: Boolean(input.pinned),
        published: Boolean(input.published),
        contestId: clampStr(input.contestId, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        title: clampStr(input.title, 140),
        body: clampStr(input.body, 2400),
        category: input.category,
        pinned: Boolean(input.pinned),
        published: Boolean(input.published),
        contestId: clampStr(input.contestId, 128),
        authorId: input.authorId,
        authorName: clampStr(input.authorName, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `news/${id}`);
  }
}

export async function deleteNewsPost(id: string) {
  try {
    await deleteDoc(doc(db, 'news', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `news/${id}`);
  }
}

// ---------- Complaints ----------
export async function submitComplaint(input: {
  authorId: string;
  authorName: string;
  category: ComplaintCategory;
  subject: string;
  message: string;
  countryCode: string;
}) {
  const id = `cmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'complaints', id), {
      authorId: input.authorId,
      authorName: clampStr(input.authorName, 80),
      category: input.category,
      subject: clampStr(input.subject, 120),
      message: clampStr(input.message, 2000),
      countryCode: clampStr(input.countryCode, 8).toUpperCase(),
      status: 'new',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `complaints/${id}`);
  }
}

export async function adminRespondComplaint(
  id: string,
  status: ComplaintStatus,
  adminReply: string
) {
  try {
    await updateDoc(doc(db, 'complaints', id), {
      status,
      adminReply: clampStr(adminReply, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${id}`);
  }
}

export async function adminDeleteComplaint(id: string) {
  try {
    await deleteDoc(doc(db, 'complaints', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `complaints/${id}`);
  }
}

// ---------- Participant Chats ----------
export async function createChatRoom(input: {
  name: string;
  description: string;
  scope: 'public' | 'staff';
  createdBy: string;
}) {
  const id = safeId(`${input.name.slice(0, 18)}_${Date.now().toString(36)}`);
  try {
    await setDoc(doc(db, 'chatRooms', id), {
      name: clampStr(input.name, 80),
      description: clampStr(input.description, 200),
      scope: input.scope,
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      lastMessageAt: serverTimestamp(),
      messageCount: 0,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chatRooms/${id}`);
  }
}

export async function deleteChatRoom(roomId: string) {
  try {
    await deleteDoc(doc(db, 'chatRooms', roomId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chatRooms/${roomId}`);
  }
}

export async function sendChatMessage(input: {
  roomId: string;
  authorId: string;
  authorName: string;
  authorRole: AppUserRole;
  authorPhoto: string;
  text: string;
}) {
  const cleanText = clampStr(input.text, 1000);
  if (!cleanText) return;
  const msgId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const roomRef = doc(db, 'chatRooms', input.roomId);
  const msgRef = doc(db, 'chatRooms', input.roomId, 'messages', msgId);

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
      roomId: input.roomId,
      authorId: input.authorId,
      authorName: clampStr(input.authorName, 80),
      authorRole: input.authorRole,
      authorPhoto: clampStr(input.authorPhoto, 400),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(roomRef, {
      lastMessageAt: serverTimestamp(),
      messageCount: increment(1),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chatRooms/${input.roomId}/messages/${msgId}`);
  }
}

export async function deleteChatMessage(roomId: string, messageId: string) {
  try {
    await deleteDoc(doc(db, 'chatRooms', roomId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chatRooms/${roomId}/messages/${messageId}`);
  }
}

// ---------- Jury Voting ----------
export async function submitJuryBallot(input: {
  fromCountryId: string;
  memberId: string;
  voterName: string;
  allocations: VoteAllocation[];
}) {
  const ref = doc(db, 'juryVotes', input.fromCountryId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        memberId: input.memberId,
        voterName: clampStr(input.voterName, 80),
        allocations: input.allocations,
        locked: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        fromCountryId: input.fromCountryId,
        memberId: input.memberId,
        voterName: clampStr(input.voterName, 80),
        allocations: input.allocations,
        locked: true,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `juryVotes/${input.fromCountryId}`);
  }
}

export async function toggleJuryBallotLock(fromCountryId: string, locked: boolean) {
  const ref = doc(db, 'juryVotes', fromCountryId);
  try {
    await updateDoc(ref, {
      locked,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `juryVotes/${fromCountryId}`);
  }
}

// ---------- Voting Codes & Televoting ----------
export async function generateVotingCodes(input: {
  count: number;
  label: string;
  homeCountryId: string;
  customCode?: string;
}): Promise<string[]> {
  const created: string[] = [];
  try {
    const batch = writeBatch(db);
    if (input.customCode && input.customCode.trim()) {
      const code = input.customCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
      batch.set(doc(db, 'votingCodes', code), {
        code,
        label: clampStr(input.label || 'Код глядача', 80),
        homeCountryId: clampStr(input.homeCountryId, 64),
        used: false,
        revoked: false,
        usedBy: '',
        usedAt: '',
        createdAt: serverTimestamp(),
      });
      created.push(code);
    } else {
      const qty = Math.max(1, Math.min(50, Math.floor(input.count)));
      for (let i = 0; i < qty; i++) {
        const code = randomCode();
        batch.set(doc(db, 'votingCodes', code), {
          code,
          label: clampStr(input.label || 'Партія кодів', 80),
          homeCountryId: clampStr(input.homeCountryId, 64),
          used: false,
          revoked: false,
          usedBy: '',
          usedAt: '',
          createdAt: serverTimestamp(),
        });
        created.push(code);
      }
    }
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'votingCodes');
  }
}

export async function toggleVotingCodeRevoked(code: string, revoked: boolean) {
  try {
    await updateDoc(doc(db, 'votingCodes', code), { revoked });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `votingCodes/${code}`);
  }
}

export async function deleteVotingCode(code: string) {
  try {
    await deleteDoc(doc(db, 'votingCodes', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `votingCodes/${code}`);
  }
}

export async function verifyVotingCodeDoc(rawCode: string): Promise<FirestoreVotingCode> {
  const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  if (!code || !/^[A-Z0-9_-]{4,32}$/.test(code)) {
    throw new Error('Невірний формат коду голосування.');
  }
  try {
    const snap = await getDoc(doc(db, 'votingCodes', code));
    if (!snap.exists()) throw new Error('Код не знайдено.');
    const data = snap.data() as FirestoreVotingCode;
    if (data.revoked) throw new Error('Цей код відкликано адміністратором.');
    if (data.used) throw new Error('Цей код уже використано.');
    return data;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `votingCodes/${code}`);
  }
}

export async function submitTeleVoteAtomic(input: {
  code: string;
  homeCountryId: string;
  voterLabel: string;
  allocations: VoteAllocation[];
}) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Увійдіть через Google, щоб проголосувати.');
  const code = input.code.trim().toUpperCase();
  const voteId = `tele_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'votingCodes', code), {
      used: true,
      usedBy: uid,
      usedAt: new Date().toISOString().slice(0, 40),
    });
    batch.set(doc(db, 'teleVotes', voteId), {
      code,
      homeCountryId: clampStr(input.homeCountryId, 64),
      voterId: uid,
      voterLabel: clampStr(input.voterLabel || 'Глядач', 80),
      allocations: input.allocations,
      submittedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `teleVotes/${voteId}`);
  }
}

// ---------- Archives ----------
export async function archiveCurrentResults(payload: Omit<FirestoreArchive, 'id' | 'archivedAt'>) {
  const id = `arch_${Date.now().toString(36)}`;
  try {
    await setDoc(doc(db, 'archives', id), {
      ...payload,
      title: clampStr(payload.title, 120),
      public: true,
      archivedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `archives/${id}`);
  }
}

export async function deleteArchive(id: string) {
  try {
    await deleteDoc(doc(db, 'archives', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `archives/${id}`);
  }
}

export async function resetVotes(scope: 'jury' | 'tele' | 'both') {
  try {
    const batch = writeBatch(db);
    if (scope === 'jury' || scope === 'both') {
      const snaps = await getDocs(query(collection(db, 'juryVotes'), limit(100)));
      snaps.forEach((d) => batch.delete(d.ref));
    }
    if (scope === 'tele' || scope === 'both') {
      const snaps = await getDocs(query(collection(db, 'teleVotes'), limit(150)));
      snaps.forEach((d) => batch.delete(d.ref));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'votes');
  }
}

export async function fetchUsersPrivateEmails(): Promise<Record<string, string>> {
  try {
    const snaps = await getDocs(query(collection(db, 'usersPrivate'), limit(200)));
    const map: Record<string, string> = {};
    snaps.forEach((d) => {
      const data = d.data();
      if (data?.uid && data?.email) map[data.uid] = String(data.email);
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usersPrivate');
  }
}

export async function fetchVotingCodesList(): Promise<FirestoreVotingCode[]> {
  try {
    const snaps = await getDocs(
      query(collection(db, 'votingCodes'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snaps.docs.map((d) => d.data() as FirestoreVotingCode);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'votingCodes');
  }
}

export async function fetchAllPublicUsersForAdmin(): Promise<UserPublicProfile[]> {
  try {
    const snaps = await getDocs(query(collection(db, 'usersPublic'), limit(200)));
    return snaps.docs.map((d) => d.data() as UserPublicProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usersPublic');
  }
}

export async function fetchActiveCurators(): Promise<UserPublicProfile[]> {
  try {
    const snaps = await getDocs(
      query(collection(db, 'usersPublic'), where('active', '==', true), limit(100))
    );
    return snaps.docs.map((d) => d.data() as UserPublicProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'usersPublic');
  }
}
