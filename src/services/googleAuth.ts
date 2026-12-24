import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.file",
];

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({
  prompt: "select_account",
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

/**
 * Verifica que el correo pertenezca al dominio corporativo de Buk (@buk.cl, @buk.pe, @buk.co, @buk.app, @buk.com.mx)
 */
export const isBukCorporateEmail = (email: string | null | undefined): boolean => {
  if (!email) return false;
  const cleanEmail = email.trim().toLowerCase();
  return /^[a-zA-Z0-9._%+-]+@buk\.[a-z.]{2,8}$/i.test(cleanEmail);
};

export const signInWithGoogleBuk = async (): Promise<{
  user: User;
  email: string;
  displayName: string;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    const email = user.email || "";

    if (!isBukCorporateEmail(email)) {
      await signOut(auth);
      cachedAccessToken = null;
      cachedUser = null;
      throw new Error(
        `Acceso restringido: El correo "${email}" no pertenece al dominio corporativo de Buk (@buk.cl). Inicia sesión con tu cuenta oficial de Buk.`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken;

    if (!token) {
      throw new Error(
        "No se pudo obtener el token de autorización de Google. Por favor, reintenta el acceso."
      );
    }

    cachedAccessToken = token;
    cachedUser = user;

    return {
      user,
      email,
      displayName: user.displayName || email.split("@")[0],
      accessToken: token,
    };
  } catch (error: any) {
    console.error("Error signing in with Google Buk SSO:", error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const setCachedAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

export const logoutGoogleBuk = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch (e) {
    console.warn("SignOut warning:", e);
  } finally {
    cachedAccessToken = null;
    cachedUser = null;
  }
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user && isBukCorporateEmail(user.email)) {
      cachedUser = user;
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      cachedUser = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};
