import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
import { api } from "../api/client";
import { User, Session } from "../types";
const Auth = createContext<{ user?: User; login: (x: Session) => void }>({
  login: () => {},
});
export const useAuth = () => useContext(Auth);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, set] = useState<User>(),
    [loading, busy] = useState(!!sessionStorage.getItem("dg"));
  useEffect(() => {
    if (loading)
      api<User>("me")
        .then(set)
        .catch(() => sessionStorage.removeItem("dg"))
        .finally(() => busy(false));
  }, []);
  if (loading) return <p>Restoring session…</p>;
  return (
    <Auth.Provider
      value={{
        user,
        login: (x) => {
          sessionStorage.setItem("dg", x.token);
          set(x.user);
        },
      }}
    >
      {children}
    </Auth.Provider>
  );
}
