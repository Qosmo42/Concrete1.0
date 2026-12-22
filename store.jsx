import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { seed, clone, uid } from './data.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);
const KEY = 'termly-demo-v5';

const load = () => {
  try {
    const hot = window.claude && window.claude.hot && window.claude.hot.data;
    if (hot && hot.v === 4) return hot;
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.v === 4) return saved;
  } catch (e) { /* storage unavailable: start fresh */ }
  return seed();
};

export function AppProvider({ children }) {
  const [S, setS] = useState(load);
  const [toastMsg, setToast] = useState(null);
  const ref = useRef(S);
  ref.current = S;

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }, [S]);
  useEffect(() => { try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => ref.current); } catch (e) { /* ignore */ } }, []);

  // up(fn): change state immutably. fn receives a draft copy it can mutate.
  const up = (fn) => setS((s) => { const n = clone(s); fn(n); return n; });

  const go = (role, scr) => {
    setS((s) => {
      const n = clone(s);
      n.role = role;
      if (scr) n.scr[role] = scr;
      if (role === 'teacher' && !n.signedIn && !['splash', 'signin', 'forgot', 'otp'].includes(n.scr.teacher)) n.scr.teacher = 'signin';
      n.notifs.forEach((x) => { if (x.to === role && !x.mobile && x.go[1] === n.scr[role]) x.read = true; });
      return n;
    });
    window.scrollTo(0, 0);
  };

  const toast = (m) => { setToast(m); clearTimeout(window.__termlyToast); window.__termlyToast = setTimeout(() => setToast(null), 2600); };
  const reset = () => { setS(seed()); toast('Demo reset · start with the admin'); };
  const notify = (s, n) => s.notifs.push({ id: uid(), read: false, ...n });
  const log = (s, who, text, sub) => s.activity.unshift({ who, text, sub });

  return <Ctx.Provider value={{ S, up, go, toast, toastMsg, reset, notify, log }}>{children}</Ctx.Provider>;
}
