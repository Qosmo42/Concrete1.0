import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import {
  resolveEffectiveRole,
  sanitizeFirestoreDocId,
  validateSnippetPayload,
  type AuthSessionUser,
  type UserRole,
} from '../shared/auth.ts';
import type { SampleCategory } from '../shared/samples.ts';
import type { SupportedLanguage } from '../shared/types.ts';

export interface CloudUserRecord {
  uid: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  email?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CloudAdminRecord {
  uid: string;
  email: string;
  grantedBy: string;
  createdAtMs: number;
}

export interface CloudSavedSnippet {
  id: string;
  ownerId: string;
  language: SupportedLanguage;
  title: string;
  code: string;
  overview: string;
  expectedOutput: string;
  issuesCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CloudCuratedSample {
  id: string;
  title: string;
  language: SupportedLanguage;
  category: SampleCategory;
  description: string;
  code: string;
  createdBy: string;
  createdAtMs: number;
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

const inFlightSessionSync = new Map<string, Promise<AuthSessionUser>>();

export async function syncUserSession(firebaseUser: User): Promise<AuthSessionUser> {
  const existingPromise = inFlightSessionSync.get(firebaseUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const syncPromise = performSyncUserSession(firebaseUser).finally(() => {
    inFlightSessionSync.delete(firebaseUser.uid);
  });
  inFlightSessionSync.set(firebaseUser.uid, syncPromise);
  return syncPromise;
}

async function performSyncUserSession(firebaseUser: User): Promise<AuthSessionUser> {
  const uid = firebaseUser.uid;
  const email = firebaseUser.email ?? '';
  const emailVerified = Boolean(firebaseUser.emailVerified);
  const displayName = (firebaseUser.displayName || email.split('@')[0] || 'FIXORA Learner').slice(0, 120);
  const photoURL = (firebaseUser.photoURL || '').slice(0, 1024);

  let hasAdminRecord = false;
  if (sanitizeFirestoreDocId(uid)) {
    const adminDocPath = `admins/${uid}`;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      hasAdminRecord = adminSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, adminDocPath);
    }
  }

  const { role, isAdmin } = resolveEffectiveRole({
    email,
    emailVerified,
    hasAdminRecord,
  });

  if (emailVerified && sanitizeFirestoreDocId(uid)) {
    const userPath = `users/${uid}`;
    try {
      const userRef = doc(db, 'users', uid);
      const existing = await getDoc(userRef);
      if (!existing.exists()) {
        await setDoc(userRef, {
          uid,
          displayName,
          photoURL,
          role,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const updateFields: Record<string, unknown> = {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && existing.data()?.role !== 'admin') {
          updateFields.role = 'admin';
        }
        await updateDoc(userRef, updateFields);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    if (email.length >= 3 && email.length <= 254) {
      const contactPath = `users/${uid}/private/contact`;
      try {
        await setDoc(doc(db, 'users', uid, 'private', 'contact'), {
          uid,
          email,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, contactPath);
      }
    }
  }

  return {
    uid,
    displayName,
    email,
    emailVerified,
    photoURL,
    role,
    isAdmin,
  };
}

export async function fetchUserSnippets(uid: string): Promise<CloudSavedSnippet[]> {
  if (!uid) return [];
  const path = 'snippets';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          language: data.language as SupportedLanguage,
          title: String(data.title ?? 'Untitled Snippet'),
          code: String(data.code ?? ''),
          overview: String(data.overview ?? ''),
          expectedOutput: String(data.expectedOutput ?? ''),
          issuesCount: Number(data.issuesCount ?? 0),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSnippetToCloud(input: {
  language: SupportedLanguage;
  title: string;
  code: string;
  overview: string;
  expectedOutput: string;
  issuesCount: number;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in with Google to save snippets to the cloud.');
  }

  const trimmedTitle = input.title.trim().slice(0, 160) || `${input.language} Analysis`;
  const trimmedOverview = input.overview.trim().slice(0, 4000) || 'FIXORA snippet analysis.';
  const validationError = validateSnippetPayload({
    title: trimmedTitle,
    code: input.code,
    overview: trimmedOverview,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const path = 'snippets';
  try {
    const docRef = await addDoc(collection(db, path), {
      ownerId: uid,
      language: input.language,
      title: trimmedTitle,
      code: input.code.slice(0, 25000),
      overview: trimmedOverview,
      expectedOutput: input.expectedOutput.slice(0, 2000),
      issuesCount: Math.max(0, Math.min(200, Math.trunc(input.issuesCount))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudSnippet(snippetId: string): Promise<void> {
  if (!sanitizeFirestoreDocId(snippetId)) {
    throw new Error('Invalid snippet identifier.');
  }
  const path = `snippets/${snippetId}`;
  try {
    await deleteDoc(doc(db, 'snippets', snippetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCuratedSamples(): Promise<CloudCuratedSample[]> {
  if (!auth.currentUser) return [];
  const path = 'curated_samples';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title ?? ''),
          language: data.language as SupportedLanguage,
          category: data.category as SampleCategory,
          description: String(data.description ?? ''),
          code: String(data.code ?? ''),
          createdBy: String(data.createdBy ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminUsers(): Promise<CloudUserRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    const users = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        let email = '';
        try {
          const contactSnap = await getDoc(doc(db, 'users', d.id, 'private', 'contact'));
          if (contactSnap.exists()) {
            email = String(contactSnap.data().email ?? '');
          }
        } catch {
          // Optional private contact doc may not exist yet
        }
        return {
          uid: d.id,
          displayName: String(data.displayName ?? 'Learner'),
          photoURL: String(data.photoURL ?? ''),
          role: (data.role === 'admin' ? 'admin' : 'user') as UserRole,
          email,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
    );
    return users.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminsList(): Promise<CloudAdminRecord[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          email: String(data.email ?? ''),
          grantedBy: String(data.grantedBy ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllSnippetsAdmin(): Promise<CloudSavedSnippet[]> {
  const path = 'snippets';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          language: data.language as SupportedLanguage,
          title: String(data.title ?? ''),
          code: String(data.code ?? ''),
          overview: String(data.overview ?? ''),
          expectedOutput: String(data.expectedOutput ?? ''),
          issuesCount: Number(data.issuesCount ?? 0),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function grantAdminRole(targetUid: string, targetEmail: string): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) throw new Error('Authentication required.');
  if (!sanitizeFirestoreDocId(targetUid)) throw new Error('Invalid user UID.');
  const trimmedEmail = targetEmail.trim();
  if (trimmedEmail.length < 3 || trimmedEmail.length > 254) {
    throw new Error('A valid email address is required to grant admin access.');
  }

  const adminPath = `admins/${targetUid}`;
  try {
    await setDoc(doc(db, 'admins', targetUid), {
      uid: targetUid,
      email: trimmedEmail,
      grantedBy: currentUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, adminPath);
  }

  const userRef = doc(db, 'users', targetUid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        role: 'admin',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function revokeAdminRole(targetUid: string): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) throw new Error('Authentication required.');
  if (!sanitizeFirestoreDocId(targetUid)) throw new Error('Invalid user UID.');
  if (targetUid === currentUid) {
    throw new Error('You cannot revoke your own administrator access.');
  }

  const adminPath = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, adminPath);
  }

  const userRef = doc(db, 'users', targetUid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        role: 'user',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function createCuratedSample(input: {
  title: string;
  language: SupportedLanguage;
  category: SampleCategory;
  description: string;
  code: string;
}): Promise<string> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) throw new Error('Authentication required.');

  const title = input.title.trim();
  const description = input.description.trim();
  const code = input.code;
  if (!title || title.length > 120) {
    throw new Error('Sample title must be between 1 and 120 characters.');
  }
  if (!description || description.length > 500) {
    throw new Error('Sample description must be between 1 and 500 characters.');
  }
  if (!code.trim() || code.length > 15000) {
    throw new Error('Sample code must be non-empty and under 15,000 characters.');
  }

  const path = 'curated_samples';
  try {
    const ref = await addDoc(collection(db, path), {
      title,
      language: input.language,
      category: input.category,
      description,
      code,
      createdBy: currentUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCuratedSample(sampleId: string): Promise<void> {
  if (!sanitizeFirestoreDocId(sampleId)) throw new Error('Invalid sample ID.');
  const path = `curated_samples/${sampleId}`;
  try {
    await deleteDoc(doc(db, 'curated_samples', sampleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
