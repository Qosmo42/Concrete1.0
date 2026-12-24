import { appBaseUrl } from './platform';
import type { TentMember } from './store';

export function encodeAssignment(tentName: string, m: TentMember): string {
  const json = JSON.stringify({ t: tentName, n: m.name, p: m.playerIds, c: m.categories });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeAssignment(s: string): { tentName: string; member: TentMember } | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const o = JSON.parse(json);
    return { tentName: o.t, member: { name: o.n, playerIds: o.p ?? [], categories: o.c ?? [] } };
  } catch {
    return null;
  }
}

/** Full link to a member's study sheet; in the native app without VITE_PUBLIC_URL it falls back to a code to paste. */
export function studyUrl(tentName: string, m: TentMember): string {
  const base = appBaseUrl();
  const code = encodeAssignment(tentName, m);
  return base ? `${base}#/study?d=${code}` : `K-Ville study code for ${m.name}: ${code}`;
}

/** Accepts a full study link, a "…code: XYZ" message, or the bare code. */
export function extractCode(input: string): string {
  const t = input.trim();
  const m = t.match(/[?&]d=([A-Za-z0-9_-]+)/) ?? t.match(/([A-Za-z0-9_-]{20,})\s*$/);
  return m ? m[1] : t;
}
