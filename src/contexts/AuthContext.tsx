import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from "../lib/firebase";
import type { CurrencyCode } from "../utils/booking";

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  updateUserCurrency: (currency: CurrencyCode) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing login.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Please allow popups and try again.";
    case "auth/cancelled-popup-request":
      return "Another sign-in window is already open.";
    case "auth/network-request-failed":
      return "Network error while signing in. Please check your connection.";
    case "auth/unauthorized-domain":
      return "This domain is not yet authorized for Google sign-in.";
    default:
      return "Unable to sign in right now. Please try again.";
  }
}

async function ensureUserProfile(firebaseUser: User): Promise<void> {
  if (!firebaseUser.emailVerified) return;
  const userPath = `users/${firebaseUser.uid}`;
  const ref = doc(db, "users", firebaseUser.uid);
  const safeName = (firebaseUser.displayName || "Traveler").slice(0, 100);
  const safeEmail = (firebaseUser.email || "").slice(0, 200);
  const safePhoto = (firebaseUser.photoURL || "").slice(0, 1024);

  if (!safeEmail || safeEmail.length < 3) return;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: firebaseUser.uid,
        displayName: safeName,
        email: safeEmail,
        photoURL: safePhoto,
        currency: "INR",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        email: safeEmail,
        photoURL: safePhoto,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch {
          // Profile sync errors are already logged with structured context
        }
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setSigningIn(true);
    setAuthError("");
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        try {
          await ensureUserProfile(result.user);
        } catch {
          // Logged inside ensureUserProfile
        }
      }
      return true;
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError("");
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError("");
  }, []);

  const updateUserCurrency = useCallback(async (currency: CurrencyCode) => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    const ref = doc(db, "users", current.uid);
    try {
      await updateDoc(ref, {
        currency,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${current.uid}`);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
        updateUserCurrency,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
