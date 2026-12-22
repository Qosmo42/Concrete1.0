import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setStoredToken } from '../services/api.js';
import { connectSocket, disconnectSocket } from '../services/socket.js';
import { ensureIdentityKeypair } from '../services/crypto.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [identityFingerprint, setIdentityFingerprint] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);

  const attachSocketListeners = useCallback((token) => {
    const sock = connectSocket(token);
    sock.on('connect', () => setSocketConnected(true));
    sock.on('disconnect', () => setSocketConnected(false));
    if (sock.connected) setSocketConnected(true);
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const keyInfo = await ensureIdentityKeypair();
        if (active) setIdentityFingerprint(keyInfo.fingerprint);

        const data = await api.me();
        if (active && data?.user) {
          setUser(data.user);
          if (data.token) setStoredToken(data.token);
          if (!data.user.ecdhPublicKey && keyInfo.publicJwkString) {
            api.updatePublicKey(keyInfo.publicJwkString).catch(() => {});
          }
          attachSocketListeners(data.token);
        }
      } catch {
        setStoredToken('');
      } finally {
        if (active) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [attachSocketListeners]);

  const login = useCallback(
    async ({ email, password }) => {
      const keyInfo = await ensureIdentityKeypair();
      setIdentityFingerprint(keyInfo.fingerprint);
      const data = await api.login({
        email,
        password,
        ecdhPublicKey: keyInfo.publicJwkString,
      });
      setStoredToken(data.token);
      setUser(data.user);
      attachSocketListeners(data.token);
      return data.user;
    },
    [attachSocketListeners]
  );

  const register = useCallback(
    async ({ name, email, handle, password, title }) => {
      const keyInfo = await ensureIdentityKeypair();
      setIdentityFingerprint(keyInfo.fingerprint);
      const data = await api.register({
        name,
        email,
        handle,
        password,
        title,
        ecdhPublicKey: keyInfo.publicJwkString,
      });
      setStoredToken(data.token);
      setUser(data.user);
      attachSocketListeners(data.token);
      return data.user;
    },
    [attachSocketListeners]
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken('');
    disconnectSocket();
    setSocketConnected(false);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        identityFingerprint,
        socketConnected,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
