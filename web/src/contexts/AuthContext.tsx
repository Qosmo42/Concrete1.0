import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { authAPI } from "@/api/auth";
import { UNAUTHORIZED_EVENT } from "@/api/authEvents";
import { getInitialData } from "@/api/client";
import type { SessionUser } from "@/types/api";

interface AuthState {
  user: SessionUser | null;
  signOut: () => Promise<void>;
  clearSession: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [user, setUser] = useState<SessionUser | null>(() => getInitialData().user);

  const clear = useCallback(() => {
    setUser(null);
  }, []);

  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      channelRef.current = new BroadcastChannel("cast-auth");
      channelRef.current.onmessage = (event) => {
        if (event.data === "logout") clear();
      };
    }
    window.addEventListener(UNAUTHORIZED_EVENT, clear);
    return () => {
      channelRef.current?.close();
      channelRef.current = null;
      window.removeEventListener(UNAUTHORIZED_EVENT, clear);
    };
  }, [clear]);

  useEffect(() => {
    let active = true;
    void authAPI
      .getMe()
      .then((resolved) => {
        if (active) setUser(resolved ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const clearSession = useCallback(() => {
    clear();
    channelRef.current?.postMessage("logout");
  }, [clear]);

  const signOut = useCallback(async () => {
    try {
      await authAPI.logout();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, signOut, clearSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider 尚未初始化");
  return ctx;
}
