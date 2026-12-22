import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateEmail,
  updatePassword,
} from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  ensureFirebaseRuntimeReady,
  getFirebaseAuth,
  getFirebaseStorage,
  getFirestoreDb,
  isFirebaseReady,
} from '../lib/firebase';
import { buildDefaultReviewSuggestions, DISH_IMAGES } from '../lib/defaultData';
import { isPlatformAdminUser, PLATFORM_ADMIN_EMAIL } from '../lib/constants';
import type {
  Cafe,
  CafeSettings,
  CollectionName,
  CustomerProfile,
  DatabaseSchema,
  ExpenseRecord,
  InventoryItem,
  LoyaltyCard,
  LoyaltyReward,
  MenuCategory,
  MenuItem,
  NotificationRecord,
  Order,
  OrderStatus,
  PaymentTransaction,
  PurchaseRecord,
  RedemptionRecord,
  RedemptionRequest,
  ReviewSuggestion,
  StaffMember,
  StampRequest,
  SubscriptionPlanId,
  SubscriptionRecord,
  Supplier,
  SupportTicket,
  UserRecord,
} from '../types/models';

export function getBackendModeLabel(): 'firebase' | 'server' {
  return isFirebaseReady() ? 'firebase' : 'server';
}

// Real-time SSE listener registry for server mode
type ChangeListener = (collectionName: string) => void;
const listeners = new Set<ChangeListener>();
let sseStarted = false;

function ensureSse() {
  if (isFirebaseReady() || sseStarted || typeof window === 'undefined') return;
  sseStarted = true;
  try {
    const evt = new EventSource('/api/db/events');
    evt.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.collection) {
          listeners.forEach((fn) => fn(parsed.collection));
        }
      } catch {
        // ignore keepalive
      }
    };
    evt.onerror = () => {
      sseStarted = false;
      evt.close();
      setTimeout(ensureSse, 3000);
    };
  } catch {
    sseStarted = false;
  }
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateCafeSlug(cafeName: string): string {
  const base = cafeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 24);
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base || 'cafe'}-${suffix}`;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

export function isValidUsernameWithDigits(raw: string): boolean {
  const clean = normalizeUsername(raw);
  return /^(?=.*[a-z])(?=.*\d)[a-z0-9_]{3,}$/.test(clean);
}

const customerCache = new Map<string, CustomerProfile>();

/**
 * Recursively strips `undefined` properties before writing to Cloud Firestore,
 * since Firestore rejects `undefined` values in setDoc / updateDoc payloads.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function getFirebaseAuthStatus(): { ready: boolean; email: string | null } {
  const ready = isFirebaseReady();
  const auth = getFirebaseAuth();
  return {
    ready,
    email: auth?.currentUser?.email?.toLowerCase() || null,
  };
}

function formatFirebaseError(err: unknown, fallback: string): Error {
  const code = (err as { code?: string })?.code || '';
  const message = err instanceof Error ? err.message : fallback;
  if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
    const authUser = getFirebaseAuth()?.currentUser;
    if (!authUser) {
      return new Error(
        'Your Firebase login session is not connected yet. Sign out and sign back in with vivekchoudhary5606@gmail.com (ensure Email/Password sign-in is enabled in Firebase Authentication).'
      );
    }
    return new Error(
      `Firestore denied this write for signed-in user "${authUser.email || authUser.uid}". Publish the updated firestore.rules in Firebase Console → Firestore Database → Rules.`
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('An account with this email already exists.');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('Invalid email or password.');
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.'
    );
  }
  if (code === 'auth/weak-password') {
    return new Error('Password must be at least 6 characters.');
  }
  return err instanceof Error ? err : new Error(fallback);
}

// Generic collection fetch
export async function fetchCollection<K extends CollectionName>(
  colName: K,
  cafeId?: string
): Promise<DatabaseSchema[K]> {
  await ensureFirebaseRuntimeReady();
  const db = getFirestoreDb();

  if (isFirebaseReady() && db) {
    try {
      const colRef = collection(db, colName);
      const q = cafeId && colName !== 'cafes'
        ? query(colRef, where('cafeId', '==', cafeId))
        : colRef;
      const snap = await getDocs(q);
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as unknown as DatabaseSchema[K];
      if (cafeId && colName === 'cafes') {
        return (docs as unknown as Cafe[]).filter((c) => c.id === cafeId) as unknown as DatabaseSchema[K];
      }
      return docs;
    } catch (err) {
      throw formatFirebaseError(err, `Unable to load ${colName}`);
    }
  }

  const url = cafeId
    ? `/api/db/${colName}?cafeId=${encodeURIComponent(cafeId)}`
    : `/api/db/${colName}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Unable to load ${colName} (${res.status})`);
  }
  const json = await res.json();
  return json.data as DatabaseSchema[K];
}

// Generic single document fetch
export async function fetchDocument<K extends CollectionName>(
  colName: K,
  id: string
): Promise<DatabaseSchema[K][number] | null> {
  await ensureFirebaseRuntimeReady();
  const db = getFirestoreDb();

  if (isFirebaseReady() && db) {
    try {
      const snap = await getDoc(doc(db, colName, id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() } as unknown as DatabaseSchema[K][number];
    } catch (err) {
      throw formatFirebaseError(err, `Network error while loading ${colName}/${id}`);
    }
  }

  const res = await fetch(`/api/db/${colName}/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Network error while loading ${colName}/${id}`);
  }
  const json = await res.json();
  return json.data as DatabaseSchema[K][number];
}

// Generic upsert document (NEVER resets or touches other records)
export async function saveDocument<K extends CollectionName>(
  colName: K,
  id: string,
  data: DatabaseSchema[K][number]
): Promise<DatabaseSchema[K][number]> {
  await ensureFirebaseRuntimeReady();
  const db = getFirestoreDb();

  if (isFirebaseReady() && db) {
    const payload = stripUndefined({
      ...data,
      id,
      _serverUpdatedAt: serverTimestamp(),
      updatedAt: new Date().toISOString(),
    });
    try {
      await setDoc(doc(db, colName, id), payload, { merge: true });
      return data;
    } catch (err) {
      throw formatFirebaseError(err, `Failed to save ${colName}`);
    }
  }

  const res = await fetch(`/api/db/${colName}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Save failed' }));
    throw new Error(err.error || `Failed to save ${colName}`);
  }
  const json = await res.json();
  return json.data as DatabaseSchema[K][number];
}

// Generic partial update
export async function patchDocument<K extends CollectionName>(
  colName: K,
  id: string,
  partial: Partial<DatabaseSchema[K][number]>
): Promise<DatabaseSchema[K][number]> {
  await ensureFirebaseRuntimeReady();
  const db = getFirestoreDb();

  if (isFirebaseReady() && db) {
    const payload = stripUndefined({
      ...partial,
      _serverUpdatedAt: serverTimestamp(),
      updatedAt: new Date().toISOString(),
    });
    try {
      await updateDoc(doc(db, colName, id), payload as Record<string, unknown>);
      const updated = await fetchDocument(colName, id);
      return updated as DatabaseSchema[K][number];
    } catch (err) {
      throw formatFirebaseError(err, `Failed to update ${colName}`);
    }
  }

  const res = await fetch(`/api/db/${colName}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partial),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Update failed' }));
    throw new Error(err.error || `Failed to update ${colName}`);
  }
  const json = await res.json();
  return json.data as DatabaseSchema[K][number];
}

// Generic delete
export async function removeDocument(colName: CollectionName, id: string): Promise<void> {
  await ensureFirebaseRuntimeReady();
  const db = getFirestoreDb();

  if (isFirebaseReady() && db) {
    try {
      await deleteDoc(doc(db, colName, id));
      return;
    } catch (err) {
      throw formatFirebaseError(err, `Failed to delete ${colName}/${id}`);
    }
  }

  const res = await fetch(`/api/db/${colName}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`Failed to delete ${colName}/${id}`);
  }
}

// Real-time collection subscription (Firestore onSnapshot OR Server SSE)
export function subscribeCollection<K extends CollectionName>(
  colName: K,
  onData: (data: DatabaseSchema[K]) => void,
  onError?: (err: Error) => void,
  cafeId?: string
): Unsubscribe {
  let innerUnsub: Unsubscribe | null = null;
  let active = true;

  const start = async () => {
    await ensureFirebaseRuntimeReady();
    if (!active) return;

    const db = getFirestoreDb();
    if (isFirebaseReady() && db) {
      const colRef = collection(db, colName);
      const q = cafeId && colName !== 'cafes'
        ? query(colRef, where('cafeId', '==', cafeId))
        : colRef;
      innerUnsub = onSnapshot(
        q,
        (snap) => {
          let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as unknown as DatabaseSchema[K];
          if (cafeId && colName === 'cafes') {
            rows = (rows as unknown as Cafe[]).filter((c) => c.id === cafeId) as unknown as DatabaseSchema[K];
          }
          onData(rows);
        },
        (err) => onError?.(err)
      );
      return;
    }

    ensureSse();
    const load = async () => {
      try {
        const data = await fetchCollection(colName, cafeId);
        if (active) onData(data);
      } catch (err) {
        if (active) onError?.(err instanceof Error ? err : new Error('Connection error'));
      }
    };
    load();

    const handler: ChangeListener = (changedCol) => {
      if (changedCol === colName) load();
    };
    listeners.add(handler);
    innerUnsub = () => listeners.delete(handler);
  };

  start();

  return () => {
    active = false;
    innerUnsub?.();
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(file: File, maxDim = 900, quality = 0.78): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    return readFileAsDataUrl(file);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          readFileAsDataUrl(file).then(resolve).catch(() => resolve(''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let dataUrl = canvas.toDataURL(outputType, quality);
        // Ensure Firestore document stays comfortably below the 1 MB limit
        if (dataUrl.length > 450_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objectUrl);
        readFileAsDataUrl(file).then(resolve).catch(() => resolve(''));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      readFileAsDataUrl(file).then(resolve).catch(() => resolve(''));
    };
    img.src = objectUrl;
  });
}

// File / Image upload (uses Firebase Storage when signed in & bucket active; falls back cleanly to compressed DataURL)
export async function uploadAssetFile(file: File, folder: string): Promise<string> {
  await ensureFirebaseRuntimeReady();
  const storage = getFirebaseStorage();
  const auth = getFirebaseAuth();

  if (isFirebaseReady() && storage && auth?.currentUser) {
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
      const snap = await Promise.race([
        uploadBytes(storageRef, file, { contentType: file.type || 'application/octet-stream' }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Storage upload timed out')), 4500)
        ),
      ]);
      return await getDownloadURL(snap.ref);
    } catch (err) {
      console.warn('Firebase Storage unavailable, storing optimized image inline:', err);
    }
  }

  return compressImageToDataUrl(file);
}

// ================== DOMAIN WORKFLOWS ==================

export async function registerCafeOwner(input: {
  ownerName: string;
  cafeName: string;
  email: string;
  phone: string;
  password: string;
  address: string;
  logoUrl?: string;
  coverUrl?: string;
  businessCategory: Cafe['businessCategory'];
  openingHours: string;
  googleReviewUrl: string;
}): Promise<{ user: UserRecord; cafe: Cafe }> {
  await ensureFirebaseRuntimeReady();
  const email = input.email.trim().toLowerCase();

  if (email === PLATFORM_ADMIN_EMAIL) {
    throw new Error('This email address is reserved and cannot register a new cafe.');
  }

  let uid = generateId('owner');
  const auth = getFirebaseAuth();
  if (isFirebaseReady() && auth) {
    try {
      await setPersistence(auth, browserLocalPersistence);
      const cred = await createUserWithEmailAndPassword(auth, email, input.password);
      uid = cred.user.uid;
    } catch (err) {
      throw formatFirebaseError(err, 'Unable to create owner account.');
    }
  } else {
    const existingUsers = await fetchCollection('users');
    if (existingUsers.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('An account with this email already exists.');
    }
  }

  const now = new Date();
  const isoNow = now.toISOString();
  const trialExpiry = new Date(now.getTime() + 3 * 86400 * 1000).toISOString();
  const cafeId = generateCafeSlug(input.cafeName);

  const user: UserRecord = {
    id: uid,
    name: input.ownerName.trim(),
    email,
    phone: input.phone.trim(),
    role: 'cafe_owner',
    cafeId,
    passwordHash: isFirebaseReady() ? undefined : input.password,
    active: false,
    createdAt: isoNow,
  };

  const cafe: Cafe = {
    id: cafeId,
    ownerId: uid,
    ownerName: input.ownerName.trim(),
    name: input.cafeName.trim(),
    email,
    phone: input.phone.trim(),
    address: input.address.trim(),
    logoUrl: input.logoUrl || DISH_IMAGES.espressoLatte,
    coverUrl: input.coverUrl || DISH_IMAGES.almondCroissant,
    businessCategory: input.businessCategory,
    openingHours: input.openingHours.trim() || '8:00 AM – 10:00 PM',
    isOpen: true,
    approvalStatus: 'pending',
    active: false,
    googleReviewUrl:
      input.googleReviewUrl.trim() ||
      `https://www.google.com/search?q=${encodeURIComponent(input.cafeName.trim() + ' review')}`,
    createdAt: isoNow,
    updatedAt: isoNow,
  };

  const settings: CafeSettings = {
    id: `settings_${cafeId}`,
    cafeId,
    currencySymbol: '₹',
    gstEnabled: false,
    taxPercent: 5,
    serviceChargePercent: 0,
    deliveryEnabled: true,
    deliveryFee: 40,
    dineInEnabled: true,
    takeawayEnabled: true,
    cancellationWindowMinutes: 10,
    stampsRequiredForReward: 5,
    minPurchaseForStamp: 200,
    autoDeductInventory: true,
    printerMode: 'none',
    discountCode: 'WELCOME10',
    discountPercent: 10,
    googleReviewUrl: cafe.googleReviewUrl,
    updatedAt: isoNow,
  };

  const subscription: SubscriptionRecord = {
    id: `sub_${cafeId}`,
    cafeId,
    cafeName: cafe.name,
    planId: 'trial',
    planName: '3-Day Free Trial',
    priceMonthly: 0,
    status: 'trial',
    paymentStatus: 'free_trial',
    startDate: isoNow,
    expiryDate: trialExpiry,
    autoRenew: false,
    updatedAt: isoNow,
  };

  const defaultCat: MenuCategory = {
    id: generateId('cat'),
    cafeId,
    name: 'Signature Coffee',
    sortOrder: 1,
    active: true,
    createdAt: isoNow,
  };

  const defaultReward: LoyaltyReward = {
    id: generateId('rew'),
    cafeId,
    title: 'Complimentary House Coffee',
    description: 'Collect 5 verified purchase stamps to redeem any regular coffee.',
    stampsRequired: 5,
    active: true,
    createdAt: isoNow,
  };

  const defaultReviews = buildDefaultReviewSuggestions(cafeId);

  await saveDocument('users', user.id, user);
  await saveDocument('cafes', cafe.id, cafe);
  await saveDocument('cafeSettings', settings.id, settings);
  await saveDocument('subscriptions', subscription.id, subscription);
  await saveDocument('categories', defaultCat.id, defaultCat);
  await saveDocument('loyaltyRewards', defaultReward.id, defaultReward);
  for (const rev of defaultReviews) {
    await saveDocument('reviewSuggestions', rev.id, rev);
  }

  const notif: NotificationRecord = {
    id: generateId('notif'),
    cafeId,
    recipientRole: 'super_admin',
    title: 'New Cafe Approval Request',
    message: `${cafe.name} (${cafe.ownerName} · ${cafe.email}) is waiting for your approval to enter CremaStamp.`,
    type: 'approval',
    read: false,
    createdAt: isoNow,
  };
  await saveDocument('notifications', notif.id, notif);

  // Immediately sign out so the unapproved cafe cannot bypass Admin approval
  if (isFirebaseReady() && auth) {
    try {
      await signOut(auth);
    } catch {
      // ignore sign-out error
    }
  }

  return { user, cafe };
}

export async function loginStaffUser(
  emailInput: string,
  passwordInput: string,
  expectedRole?: 'cafe_owner' | 'super_admin'
): Promise<UserRecord> {
  await ensureFirebaseRuntimeReady();
  const email = emailInput.trim().toLowerCase();
  const auth = getFirebaseAuth();

  // Strictly verify Platform Admin credentials server-side (ONLY exact email & password open Admin Panel)
  if (email === PLATFORM_ADMIN_EMAIL) {
    try {
      const adminRes = await fetch('/api/auth/login-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: passwordInput }),
      });
      const contentType = adminRes.headers.get('content-type') || '';
      if (adminRes.ok && contentType.includes('application/json')) {
        const json = (await adminRes.json()) as { matched?: boolean; user?: UserRecord };
        if (json.matched && json.user && isPlatformAdminUser(json.user)) {
          if (isFirebaseReady() && auth) {
            try {
              await setPersistence(auth, browserLocalPersistence);
              let uid = '';
              try {
                const cred = await signInWithEmailAndPassword(auth, email, passwordInput);
                uid = cred.user.uid;
              } catch (authErr) {
                const code = (authErr as { code?: string })?.code || '';
                if (
                  code === 'auth/user-not-found' ||
                  code === 'auth/invalid-credential' ||
                  code === 'auth/wrong-password'
                ) {
                  try {
                    const created = await createUserWithEmailAndPassword(auth, email, passwordInput);
                    uid = created.user.uid;
                  } catch {
                    // Existing Firebase Auth account has a different password or Email/Password sign-in is disabled
                  }
                }
              }
              if (uid) {
                const adminDoc: UserRecord = {
                  id: uid,
                  name: 'Platform Admin',
                  email,
                  phone: '',
                  role: 'super_admin',
                  active: true,
                  createdAt: json.user.createdAt || new Date().toISOString(),
                };
                try {
                  await saveDocument('users', uid, adminDoc);
                } catch {
                  // Ignore if older rules haven't been published yet
                }
                return adminDoc;
              }
            } catch {
              // Fall back to returning verified server user if Firebase Auth is unavailable
            }
          }
          return json.user;
        }
        // Server explicitly checked and rejected the wrong password
        throw new Error('Invalid email or password.');
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Invalid email or password.') {
        throw err;
      }
      // Static-only host without serverless endpoint; fall through to Firebase Auth verification
    }
  }

  if (isFirebaseReady() && auth) {
    try {
      await setPersistence(auth, browserLocalPersistence);
      const cred = await signInWithEmailAndPassword(auth, email, passwordInput);
      const userDoc = await fetchDocument('users', cred.user.uid);
      if (!userDoc) {
        await signOut(auth).catch(() => {});
        throw new Error('Account profile not found.');
      }

      if (userDoc.role === 'super_admin') {
        if (!isPlatformAdminUser(userDoc) || cred.user.email?.toLowerCase() !== PLATFORM_ADMIN_EMAIL) {
          await signOut(auth).catch(() => {});
          throw new Error('Invalid email or password.');
        }
        return userDoc;
      }

      if (expectedRole && userDoc.role !== expectedRole) {
        await signOut(auth).catch(() => {});
        throw new Error('Invalid email or password.');
      }

      if (userDoc.role === 'cafe_owner') {
        if (!userDoc.cafeId) {
          await signOut(auth).catch(() => {});
          throw new Error('No cafe profile linked to this account.');
        }
        const cafeDoc = await fetchDocument('cafes', userDoc.cafeId);
        if (!cafeDoc || cafeDoc.approvalStatus === 'pending') {
          await signOut(auth).catch(() => {});
          throw new Error(
            'Your cafe registration is pending Admin approval. You can sign in once the Admin approves your request.'
          );
        }
        if (cafeDoc.approvalStatus === 'rejected') {
          await signOut(auth).catch(() => {});
          throw new Error(
            'Your cafe registration request was declined by the Admin. Please contact support.'
          );
        }
        if (!cafeDoc.active || !userDoc.active) {
          await signOut(auth).catch(() => {});
          throw new Error(
            'Your cafe account has been deactivated by the Admin. Please contact support.'
          );
        }
      } else if (!userDoc.active) {
        await signOut(auth).catch(() => {});
        throw new Error('This account has been deactivated. Contact support.');
      }

      return userDoc;
    } catch (err) {
      throw formatFirebaseError(err, 'Unable to sign in.');
    }
  }

  const users = await fetchCollection('users');
  const found = users.find((u) => u.email.toLowerCase() === email);
  if (!found || found.passwordHash !== passwordInput) {
    throw new Error('Invalid email or password.');
  }
  if (found.role === 'super_admin') {
    throw new Error('Invalid email or password.');
  }
  if (expectedRole && found.role !== expectedRole) {
    throw new Error('Invalid email or password.');
  }
  if (found.role === 'cafe_owner') {
    const cafeDoc = found.cafeId ? await fetchDocument('cafes', found.cafeId) : null;
    if (!cafeDoc || cafeDoc.approvalStatus === 'pending') {
      throw new Error(
        'Your cafe registration is pending Admin approval. You can sign in once the Admin approves your request.'
      );
    }
    if (cafeDoc.approvalStatus === 'rejected') {
      throw new Error(
        'Your cafe registration request was declined by the Admin. Please contact support.'
      );
    }
    if (!cafeDoc.active || !found.active) {
      throw new Error(
        'Your cafe account has been deactivated by the Admin. Please contact support.'
      );
    }
  } else if (!found.active) {
    throw new Error('Account is currently inactive. Please contact CremaStamp support.');
  }
  return found;
}

export async function changeOwnerCredentials(
  userId: string,
  cafeId: string,
  newEmail?: string,
  newPassword?: string
): Promise<UserRecord> {
  await ensureFirebaseRuntimeReady();
  const auth = getFirebaseAuth();
  const cleanEmail = newEmail?.trim().toLowerCase();

  if (isFirebaseReady() && auth?.currentUser) {
    if (cleanEmail && cleanEmail !== auth.currentUser.email) {
      await updateEmail(auth.currentUser, cleanEmail);
    }
    if (newPassword && newPassword.length >= 6) {
      await updatePassword(auth.currentUser, newPassword);
    }
  }

  const userUpdates: Partial<UserRecord> = {};
  if (cleanEmail) userUpdates.email = cleanEmail;
  if (newPassword && !isFirebaseReady()) userUpdates.passwordHash = newPassword;

  const updated = await patchDocument('users', userId, userUpdates);
  if (cleanEmail) {
    await patchDocument('cafes', cafeId, { email: cleanEmail });
  }
  return updated;
}

export async function logoutStaffUser(): Promise<void> {
  const auth = getFirebaseAuth();
  if (isFirebaseReady() && auth) {
    await signOut(auth);
  }
}

// Primary Customer Identity: USERNAME (must contain letters AND numbers, e.g. rahul42)
export async function findOrCreateCustomerByUsername(input: {
  username: string;
  name?: string;
  mobile?: string;
  email?: string;
  cafeId?: string;
}): Promise<CustomerProfile> {
  const cleanUsername = normalizeUsername(input.username);
  if (!isValidUsernameWithDigits(cleanUsername)) {
    throw new Error('Username must include both letters and numbers (e.g. rahul42).');
  }
  const now = new Date().toISOString();

  // Fast path: check in-memory cache first
  let existing = customerCache.get(cleanUsername) || null;
  if (!existing) {
    const db = getFirestoreDb();
    if (isFirebaseReady() && db) {
      const q = query(collection(db, 'customers'), where('username', '==', cleanUsername));
      const snap = await getDocs(q);
      if (!snap.empty) {
        existing = { id: snap.docs[0].id, ...snap.docs[0].data() } as CustomerProfile;
      }
    } else {
      const customers = await fetchCollection('customers');
      existing = customers.find((c) => normalizeUsername(c.username || '') === cleanUsername) || null;
    }
  }

  if (existing) {
    const savedCafeIds = input.cafeId
      ? Array.from(new Set([...(existing.savedCafeIds || []), input.cafeId]))
      : existing.savedCafeIds || [];
    const needsUpdate =
      (input.name?.trim() && input.name.trim() !== existing.name) ||
      (input.cafeId && !existing.savedCafeIds?.includes(input.cafeId));
    if (!needsUpdate) {
      customerCache.set(cleanUsername, existing);
      return existing;
    }
    const updated: CustomerProfile = {
      ...existing,
      username: cleanUsername,
      name: input.name?.trim() || existing.name,
      mobile: existing.mobile || '',
      email: input.email?.trim() || existing.email,
      savedCafeIds,
      updatedAt: now,
    };
    customerCache.set(cleanUsername, updated);
    return saveDocument('customers', updated.id, updated);
  }

  const profile: CustomerProfile = {
    id: generateId('cust'),
    username: cleanUsername,
    name: input.name?.trim() || cleanUsername,
    mobile: '',
    email: input.email?.trim() || undefined,
    savedCafeIds: input.cafeId ? [input.cafeId] : [],
    createdAt: now,
    updatedAt: now,
  };
  customerCache.set(cleanUsername, profile);
  return saveDocument('customers', profile.id, profile);
}

export async function lookupCustomerByUsername(usernameInput: string): Promise<CustomerProfile | null> {
  const clean = normalizeUsername(usernameInput);
  if (!clean) return null;
  if (customerCache.has(clean)) return customerCache.get(clean) || null;
  const db = getFirestoreDb();
  if (isFirebaseReady() && db) {
    const q = query(collection(db, 'customers'), where('username', '==', clean));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const profile = { id: snap.docs[0].id, ...snap.docs[0].data() } as CustomerProfile;
      customerCache.set(clean, profile);
      return profile;
    }
    return null;
  }
  const customers = await fetchCollection('customers');
  const found = customers.find((c) => normalizeUsername(c.username || '') === clean) || null;
  if (found) customerCache.set(clean, found);
  return found;
}

// Legacy mobile helper kept for compatibility
export async function upsertCustomerAccount(input: {
  username?: string;
  name: string;
  mobile: string;
  email?: string;
  cafeId?: string;
}): Promise<CustomerProfile> {
  if (input.username) {
    return findOrCreateCustomerByUsername(input as { username: string; name?: string; mobile?: string; email?: string; cafeId?: string });
  }
  const baseName = input.name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 8) || 'guest';
  const digits = input.mobile.replace(/\D/g, '').slice(-3) || String(Math.floor(10 + Math.random() * 89));
  return findOrCreateCustomerByUsername({
    username: `${baseName}${digits}`,
    name: input.name,
    mobile: input.mobile,
    email: input.email,
    cafeId: input.cafeId,
  });
}

// Place Customer Order or POS Bill + parallel Payment Record + Notification write
export async function placeCustomerOrder(
  orderInput: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'>
): Promise<Order> {
  const now = new Date().toISOString();
  const id = generateId('ord');
  const num = Math.floor(1000 + Math.random() * 9000);
  const orderNumber = `CS-${num}`;
  const kotNumber = `K-${num}`;

  const order: Order = {
    ...orderInput,
    id,
    orderNumber,
    kotNumber,
    kotSent: orderInput.kotSent ?? false,
    kotStatus: orderInput.kotStatus ?? 'new',
    createdAt: now,
    updatedAt: now,
  };

  const payment: PaymentTransaction = {
    id: generateId('pay'),
    cafeId: order.cafeId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    type: 'order_payment',
    method: order.paymentMethod,
    status: order.paymentStatus === 'paid' ? 'completed' : 'pending',
    amount: order.total,
    partyName: order.customerUsername
      ? `${order.customerName} (@${order.customerUsername})`
      : order.customerName,
    reference: order.paymentRef,
    note: `${order.source === 'pos' ? 'POS Bill · ' : ''}${order.orderType.replace('_', ' ')}${order.tableNumber ? ` · Table ${order.tableNumber}` : ''}`,
    createdAt: now,
    updatedAt: now,
  };

  const notif: NotificationRecord = {
    id: generateId('notif'),
    cafeId: order.cafeId,
    recipientRole: 'cafe_owner',
    title: `${order.source === 'pos' ? 'POS Bill' : 'New Order'} ${order.orderNumber}`,
    message: `${order.customerName}${order.customerUsername ? ` (@${order.customerUsername})` : ''}${order.tableNumber ? ` · Table ${order.tableNumber}` : ''} · ${order.items.length} items · ${order.paymentMethod.toUpperCase()}`,
    type: 'order',
    read: false,
    createdAt: now,
  };

  // Write order, payment, and notification concurrently for instant response
  await Promise.all([
    saveDocument('orders', id, order),
    saveDocument('payments', payment.id, payment),
    saveDocument('notifications', notif.id, notif),
  ]);

  return order;
}

// Update Order Status + Auto Inventory Deduction + Automatic Loyalty Stamp Credit on Approval
export async function updateOrderStatus(
  order: Order,
  newStatus: OrderStatus,
  menuItems?: MenuItem[],
  inventory?: InventoryItem[],
  minPurchaseForStamp?: number
): Promise<Order> {
  const now = new Date().toISOString();
  const updates: Partial<Order> = { status: newStatus, updatedAt: now };
  const sideTasks: Promise<unknown>[] = [];

  if (newStatus === 'Completed' && order.paymentStatus === 'pending') {
    updates.paymentStatus = 'paid';
    sideTasks.push(
      fetchCollection('payments', order.cafeId).then((payments) => {
        const matchingPay = payments.find((p) => p.orderId === order.id && p.type === 'order_payment');
        if (matchingPay) {
          return patchDocument('payments', matchingPay.id, { status: 'completed' });
        }
        return null;
      })
    );
  }

  if (newStatus === 'Cancelled' && order.paymentStatus === 'paid') {
    updates.paymentStatus = 'refunded';
    const refund: PaymentTransaction = {
      id: generateId('pay'),
      cafeId: order.cafeId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      type: 'refund',
      method: order.paymentMethod,
      status: 'refunded',
      amount: order.total,
      partyName: order.customerName,
      note: `Refund for cancelled order ${order.orderNumber}`,
      createdAt: now,
      updatedAt: now,
    };
    sideTasks.push(saveDocument('payments', refund.id, refund));
  }

  // Automatic recipe-based ingredient deduction (0.5x for half portions!) in parallel
  if (
    (newStatus === 'Accepted' || newStatus === 'Preparing' || newStatus === 'Completed') &&
    !order.inventoryDeducted &&
    menuItems &&
    inventory
  ) {
    const deductions = new Map<string, number>();
    for (const orderedItem of order.items) {
      const dish = menuItems.find((m) => m.id === orderedItem.menuItemId);
      if (!dish?.recipeIngredients?.length) continue;
      const portionFactor = orderedItem.portion === 'half' ? 0.5 : 1;
      for (const ing of dish.recipeIngredients) {
        const prev = deductions.get(ing.inventoryItemId) || 0;
        deductions.set(
          ing.inventoryItemId,
          prev + ing.quantityPerUnit * portionFactor * orderedItem.quantity
        );
      }
    }

    for (const [invId, qtyToDeduct] of deductions.entries()) {
      const item = inventory.find((i) => i.id === invId);
      if (!item) continue;
      const newStock = Math.max(0, Number((item.currentStock - qtyToDeduct).toFixed(2)));
      const newHistory = [
        {
          id: generateId('sh'),
          type: 'order_deduction' as const,
          quantityDelta: -qtyToDeduct,
          note: `Auto-deducted for Order ${order.orderNumber}`,
          timestamp: now,
        },
        ...(item.history || []),
      ].slice(0, 50);

      sideTasks.push(
        patchDocument('inventory', item.id, {
          currentStock: newStock,
          history: newHistory,
        })
      );
    }
    updates.inventoryDeducted = true;
  }

  // AUTOMATIC LOYALTY STAMP CREDIT as soon as owner approves order (>= minPurchaseForStamp)
  const shouldAutoStamp =
    (newStatus === 'Accepted' ||
      newStatus === 'Preparing' ||
      newStatus === 'Ready' ||
      newStatus === 'Completed') &&
    !order.stampApproved &&
    Boolean(order.customerId || order.customerUsername) &&
    order.total >= (minPurchaseForStamp ?? 0);

  if (shouldAutoStamp) {
    const resolvedCustomerId = order.customerId || `user_${normalizeUsername(order.customerUsername || '')}`;
    const cardId = `card_${order.cafeId}_${resolvedCustomerId}`;
    updates.stampApproved = true;
    updates.stampRequested = false;

    sideTasks.push(
      (async () => {
        const existingCard = await fetchDocument('loyaltyCards', cardId);
        const updatedCard: LoyaltyCard = existingCard
          ? {
              ...existingCard,
              customerUsername: order.customerUsername || existingCard.customerUsername,
              customerName: order.customerName || existingCard.customerName,
              stamps: existingCard.stamps + 1,
              totalStampsEarned: existingCard.totalStampsEarned + 1,
              updatedAt: now,
            }
          : {
              id: cardId,
              cafeId: order.cafeId,
              customerId: resolvedCustomerId,
              customerUsername: order.customerUsername,
              customerName: order.customerName,
              customerMobile: '',
              stamps: 1,
              totalStampsEarned: 1,
              rewardsRedeemed: 0,
              updatedAt: now,
            };
        const notif: NotificationRecord = {
          id: generateId('notif'),
          cafeId: order.cafeId,
          recipientRole: 'cafe_owner',
          title: 'Auto Stamp Credited',
          message: `+1 stamp auto-added to @${order.customerUsername || order.customerName} for order ${order.orderNumber}.`,
          type: 'loyalty',
          read: false,
          createdAt: now,
        };
        await Promise.all([
          saveDocument('loyaltyCards', cardId, updatedCard),
          saveDocument('notifications', notif.id, notif),
        ]);
      })()
    );
  }

  const [updatedOrder] = await Promise.all([
    patchDocument('orders', order.id, updates),
    ...sideTasks,
  ]);

  return updatedOrder as Order;
}

// Record Supplier Purchase + automatically increment inventory & create payable if unpaid
export async function recordPurchaseWithStock(
  input: Omit<PurchaseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  inventory: InventoryItem[],
  suppliers: Supplier[]
): Promise<PurchaseRecord> {
  const now = new Date().toISOString();
  const purchase: PurchaseRecord = {
    ...input,
    id: generateId('pur'),
    createdAt: now,
    updatedAt: now,
  };
  await saveDocument('purchases', purchase.id, purchase);

  if (purchase.inventoryItemId) {
    const inv = inventory.find((i) => i.id === purchase.inventoryItemId);
    if (inv) {
      const newStock = Number((inv.currentStock + purchase.quantity).toFixed(2));
      await patchDocument('inventory', inv.id, {
        currentStock: newStock,
        unitCost: purchase.unitCost || inv.unitCost,
        history: [
          {
            id: generateId('sh'),
            type: 'purchase' as const,
            quantityDelta: purchase.quantity,
            note: `Purchase from ${purchase.supplierName}${purchase.invoiceNumber ? ` (#${purchase.invoiceNumber})` : ''}`,
            timestamp: now,
          },
          ...(inv.history || []),
        ].slice(0, 50),
      });
    }
  }

  const outstanding = Math.max(0, Number((purchase.totalAmount - purchase.paidAmount).toFixed(2)));
  if (outstanding > 0) {
    const sup = suppliers.find((s) => s.id === purchase.supplierId);
    if (sup) {
      await patchDocument('suppliers', sup.id, {
        balancePayable: Number(((sup.balancePayable || 0) + outstanding).toFixed(2)),
      });
    }
    await saveDocument('payments', generateId('pay'), {
      id: generateId('pay'),
      cafeId: purchase.cafeId,
      type: 'payable',
      method: 'bank_transfer',
      status: 'pending',
      amount: outstanding,
      partyName: purchase.supplierName,
      reference: purchase.invoiceNumber,
      note: `Purchase balance for ${purchase.itemName}`,
      createdAt: now,
      updatedAt: now,
    });
  }

  return purchase;
}

// Request Loyalty Stamp (checks minPurchaseForStamp & strict duplicate prevention!)
export async function requestLoyaltyStamp(
  order: Order,
  customer: CustomerProfile,
  minPurchaseAmount = 0
): Promise<StampRequest> {
  if (order.status === 'Cancelled') {
    throw new Error('Cancelled orders are not eligible for loyalty stamps.');
  }
  if (minPurchaseAmount > 0 && order.total < minPurchaseAmount) {
    throw new Error(
      `Minimum purchase of ₹${minPurchaseAmount} is required to earn a loyalty stamp.`
    );
  }
  const deterministicId = `${order.cafeId}_${order.id}`;
  const existing = await fetchDocument('stampRequests', deterministicId);
  if (existing) {
    throw new Error('A stamp has already been requested for this order.');
  }

  const now = new Date().toISOString();
  const reqRecord: StampRequest = {
    id: deterministicId,
    cafeId: order.cafeId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderTotal: order.total,
    customerId: customer.id,
    customerUsername: customer.username,
    customerName: customer.name,
    customerMobile: customer.mobile,
    status: 'pending',
    requestedAt: now,
  };

  await saveDocument('stampRequests', deterministicId, reqRecord);
  await patchDocument('orders', order.id, {
    stampRequested: true,
    customerId: customer.id,
    customerUsername: customer.username,
  });

  const notif: NotificationRecord = {
    id: generateId('notif'),
    cafeId: order.cafeId,
    recipientRole: 'cafe_owner',
    title: 'Loyalty Stamp Request',
    message: `${customer.name} (@${customer.username}) requested a stamp for order ${order.orderNumber}.`,
    type: 'loyalty',
    read: false,
    createdAt: now,
  };
  await saveDocument('notifications', notif.id, notif);

  return reqRecord;
}

export async function reviewStampRequest(
  request: StampRequest,
  decision: 'approved' | 'rejected'
): Promise<void> {
  if (request.status !== 'pending') {
    throw new Error('This stamp request has already been processed.');
  }
  const now = new Date().toISOString();

  await patchDocument('stampRequests', request.id, {
    status: decision,
    reviewedAt: now,
  });

  if (decision === 'approved') {
    const cardId = `card_${request.cafeId}_${request.customerId}`;
    const existingCard = await fetchDocument('loyaltyCards', cardId);
    const updatedCard: LoyaltyCard = existingCard
      ? {
          ...existingCard,
          customerUsername: request.customerUsername || existingCard.customerUsername,
          stamps: existingCard.stamps + 1,
          totalStampsEarned: existingCard.totalStampsEarned + 1,
          updatedAt: now,
        }
      : {
          id: cardId,
          cafeId: request.cafeId,
          customerId: request.customerId,
          customerUsername: request.customerUsername,
          customerName: request.customerName,
          customerMobile: request.customerMobile,
          stamps: 1,
          totalStampsEarned: 1,
          rewardsRedeemed: 0,
          updatedAt: now,
        };
    await saveDocument('loyaltyCards', cardId, updatedCard);
    await patchDocument('orders', request.orderId, { stampApproved: true });
  }
}

export async function redeemLoyaltyReward(
  card: LoyaltyCard,
  reward: LoyaltyReward
): Promise<RedemptionRecord> {
  if (card.stamps < reward.stampsRequired) {
    throw new Error(
      `Customer needs ${reward.stampsRequired} stamps (currently has ${card.stamps}).`
    );
  }
  const now = new Date().toISOString();
  const redemption: RedemptionRecord = {
    id: generateId('red'),
    cafeId: card.cafeId,
    customerId: card.customerId,
    customerUsername: card.customerUsername,
    customerName: card.customerName,
    customerMobile: card.customerMobile,
    rewardId: reward.id,
    rewardTitle: reward.title,
    stampsUsed: reward.stampsRequired,
    redeemedAt: now,
  };

  await saveDocument('redemptions', redemption.id, redemption);
  await patchDocument('loyaltyCards', card.id, {
    stamps: card.stamps - reward.stampsRequired,
    rewardsRedeemed: card.rewardsRedeemed + 1,
    updatedAt: now,
  });

  return redemption;
}

export async function updateCafeSubscription(
  sub: SubscriptionRecord,
  planId: SubscriptionPlanId,
  planName: string,
  priceMonthly: number,
  durationDays: number
): Promise<SubscriptionRecord> {
  const now = new Date();
  const expiry = new Date(now.getTime() + durationDays * 86400 * 1000).toISOString();
  const updated: SubscriptionRecord = {
    ...sub,
    planId,
    planName,
    priceMonthly,
    status: planId === 'trial' ? 'trial' : 'active',
    paymentStatus: planId === 'trial' ? 'free_trial' : 'paid',
    startDate: now.toISOString(),
    expiryDate: expiry,
    updatedAt: now.toISOString(),
  };
  return saveDocument('subscriptions', sub.id, updated);
}

export type DurationUnit = 'days' | 'weeks' | 'months' | 'years';

export async function setCafeAccessDuration(options: {
  cafe: Cafe;
  existingSub: SubscriptionRecord | null;
  mode: 'set' | 'extend' | 'unlimited' | 'expire';
  amount?: number;
  unit?: DurationUnit;
  exactExpiryIso?: string;
}): Promise<SubscriptionRecord> {
  const { cafe, existingSub, mode, amount = 1, unit = 'months', exactExpiryIso } = options;
  const now = new Date();
  const nowIso = now.toISOString();
  const subId = existingSub?.id || `sub_${cafe.id}`;

  let nextExpiry = now;
  let status: SubscriptionRecord['status'] = 'active';
  let isUnlimited = false;
  let durationLabel = '';

  if (mode === 'unlimited') {
    isUnlimited = true;
    status = 'active';
    durationLabel = 'Unlimited Access';
    nextExpiry = new Date('2099-12-31T23:59:59.000Z');
  } else if (mode === 'expire') {
    isUnlimited = false;
    status = 'expired';
    durationLabel = 'Expired';
    nextExpiry = new Date(now.getTime() - 1000);
  } else if (exactExpiryIso) {
    const parsed = new Date(exactExpiryIso);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error('Please choose a valid expiry date and time.');
    }
    nextExpiry = parsed;
    status = parsed.getTime() > now.getTime() ? 'active' : 'expired';
    isUnlimited = false;
    durationLabel = 'Custom Expiry';
  } else {
    const safeAmount = Math.max(1, Math.min(3650, Math.floor(amount || 1)));
    const baseMs =
      mode === 'extend' && existingSub && !existingSub.isUnlimited
        ? Math.max(now.getTime(), new Date(existingSub.expiryDate).getTime() || now.getTime())
        : now.getTime();
    const target = new Date(baseMs);
    if (unit === 'days') {
      target.setDate(target.getDate() + safeAmount);
    } else if (unit === 'weeks') {
      target.setDate(target.getDate() + safeAmount * 7);
    } else if (unit === 'months') {
      target.setMonth(target.getMonth() + safeAmount);
    } else if (unit === 'years') {
      target.setFullYear(target.getFullYear() + safeAmount);
    }
    nextExpiry = target;
    status = 'active';
    isUnlimited = false;
    const unitLabel = safeAmount === 1 ? unit.slice(0, -1) : unit;
    durationLabel = `${safeAmount} ${unitLabel.charAt(0).toUpperCase()}${unitLabel.slice(1)}`;
  }

  const updated: SubscriptionRecord = {
    id: subId,
    cafeId: cafe.id,
    cafeName: cafe.name,
    planId: existingSub?.planId || 'growth',
    planName: durationLabel,
    priceMonthly: existingSub?.priceMonthly ?? 0,
    status,
    paymentStatus: status === 'expired' ? 'overdue' : 'paid',
    startDate: mode === 'extend' && existingSub?.startDate ? existingSub.startDate : nowIso,
    expiryDate: nextExpiry.toISOString(),
    autoRenew: false,
    isUnlimited,
    durationLabel,
    updatedAt: nowIso,
  };

  await saveDocument('subscriptions', subId, updated);

  const notif: NotificationRecord = {
    id: generateId('notif'),
    cafeId: cafe.id,
    recipientRole: 'cafe_owner',
    title:
      mode === 'expire'
        ? 'Cafe Access Expired'
        : mode === 'unlimited'
        ? 'Unlimited Access Granted'
        : 'Access Duration Updated',
    message:
      mode === 'expire'
        ? 'Your cafe access duration has ended. Please contact Admin to extend it.'
        : mode === 'unlimited'
        ? 'Admin granted unlimited access to your cafe account.'
        : `Admin updated your cafe access (${durationLabel}).`,
    type: 'subscription',
    read: false,
    createdAt: nowIso,
  };
  await saveDocument('notifications', notif.id, notif);

  return updated;
}

export async function requestGiftRedemption(
  card: LoyaltyCard,
  reward: LoyaltyReward
): Promise<RedemptionRequest> {
  if (card.stamps < reward.stampsRequired) {
    throw new Error(
      `You need ${reward.stampsRequired} stamps to request "${reward.title}" (you have ${card.stamps}).`
    );
  }
  const now = new Date().toISOString();
  const reqId = generateId('rreq');
  const reqRecord: RedemptionRequest = {
    id: reqId,
    cafeId: card.cafeId,
    customerId: card.customerId,
    customerUsername: card.customerUsername || card.customerName,
    customerName: card.customerName,
    rewardId: reward.id,
    rewardTitle: reward.title,
    stampsRequired: reward.stampsRequired,
    status: 'pending',
    requestedAt: now,
  };

  const notif: NotificationRecord = {
    id: generateId('notif'),
    cafeId: card.cafeId,
    recipientRole: 'cafe_owner',
    title: 'Gift Redemption Request',
    message: `@${reqRecord.customerUsername} requested "${reward.title}" (${reward.stampsRequired} stamps).`,
    type: 'loyalty',
    read: false,
    createdAt: now,
  };

  await Promise.all([
    saveDocument('redemptionRequests', reqId, reqRecord),
    saveDocument('notifications', notif.id, notif),
  ]);
  return reqRecord;
}

export async function reviewRedemptionRequest(
  request: RedemptionRequest,
  decision: 'approved' | 'rejected'
): Promise<void> {
  if (request.status !== 'pending') {
    throw new Error('This gift request has already been processed.');
  }
  const now = new Date().toISOString();

  if (decision === 'rejected') {
    await patchDocument('redemptionRequests', request.id, {
      status: 'rejected',
      reviewedAt: now,
    });
    return;
  }

  const cardId = `card_${request.cafeId}_${request.customerId}`;
  const card = await fetchDocument('loyaltyCards', cardId);
  if (!card || card.stamps < request.stampsRequired) {
    throw new Error(
      `Customer does not have enough stamps (${card?.stamps || 0}/${request.stampsRequired}).`
    );
  }

  const redemption: RedemptionRecord = {
    id: generateId('red'),
    cafeId: request.cafeId,
    customerId: request.customerId,
    customerUsername: request.customerUsername,
    customerName: request.customerName,
    customerMobile: card.customerMobile || '',
    rewardId: request.rewardId,
    rewardTitle: request.rewardTitle,
    stampsUsed: request.stampsRequired,
    redeemedAt: now,
  };

  await Promise.all([
    patchDocument('redemptionRequests', request.id, {
      status: 'approved',
      reviewedAt: now,
    }),
    saveDocument('redemptions', redemption.id, redemption),
    patchDocument('loyaltyCards', card.id, {
      stamps: card.stamps - request.stampsRequired,
      rewardsRedeemed: card.rewardsRedeemed + 1,
      updatedAt: now,
    }),
  ]);
}

export const dbHelpers = {
  saveCategory: (cat: MenuCategory) => saveDocument('categories', cat.id, cat),
  deleteCategory: (id: string) => removeDocument('categories', id),
  saveMenuItem: (item: MenuItem) => saveDocument('menuItems', item.id, item),
  deleteMenuItem: (id: string) => removeDocument('menuItems', id),
  saveReview: (rev: ReviewSuggestion) => saveDocument('reviewSuggestions', rev.id, rev),
  deleteReview: (id: string) => removeDocument('reviewSuggestions', id),
  saveInventory: (item: InventoryItem) => saveDocument('inventory', item.id, item),
  deleteInventory: (id: string) => removeDocument('inventory', id),
  saveSupplier: (sup: Supplier) => saveDocument('suppliers', sup.id, sup),
  deleteSupplier: (id: string) => removeDocument('suppliers', id),
  saveExpense: (exp: ExpenseRecord) => saveDocument('expenses', exp.id, exp),
  deleteExpense: (id: string) => removeDocument('expenses', id),
  savePurchase: (pur: PurchaseRecord) => saveDocument('purchases', pur.id, pur),
  deletePurchase: (id: string) => removeDocument('purchases', id),
  savePayment: (pay: PaymentTransaction) => saveDocument('payments', pay.id, pay),
  saveReward: (rew: LoyaltyReward) => saveDocument('loyaltyRewards', rew.id, rew),
  deleteReward: (id: string) => removeDocument('loyaltyRewards', id),
  saveRedemptionRequest: (req: RedemptionRequest) =>
    saveDocument('redemptionRequests', req.id, req),
  saveTicket: (tkt: SupportTicket) => saveDocument('supportTickets', tkt.id, tkt),
  saveStaff: (stf: StaffMember) => saveDocument('staffMembers', stf.id, stf),
  deleteStaff: (id: string) => removeDocument('staffMembers', id),
};
