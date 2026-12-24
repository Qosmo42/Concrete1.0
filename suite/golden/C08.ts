type Cfg = { issuer: string; audience: string; leewaySec: number };
export function authorize(claims: unknown, nowSec: number, cfg: Cfg): { status: 200 | 401 | 403; tier?: "admin" | "staff" | "viewer" } {
  if (typeof claims !== "object" || claims === null || Array.isArray(claims)) return { status: 401 };
  const c = claims as any;
  if (c.iss !== cfg.issuer) return { status: 401 };
  const aud = typeof c.aud === "string" ? [c.aud] : Array.isArray(c.aud) ? c.aud : [];
  if (!aud.includes(cfg.audience)) return { status: 401 };
  if (typeof c.exp !== "number" || !Number.isFinite(c.exp) || nowSec - cfg.leewaySec >= c.exp) return { status: 401 };
  if (c.nbf !== undefined && (typeof c.nbf !== "number" || nowSec + cfg.leewaySec < c.nbf)) return { status: 401 };
  const roles = new Set<string>();
  const add = (x: any) => { if (Array.isArray(x)) for (const r of x) if (typeof r === "string") roles.add(r); };
  add(c.realm_access?.roles);
  add(c.resource_access?.[cfg.audience]?.roles);
  for (const t of ["admin", "staff", "viewer"] as const) if (roles.has(t)) return { status: 200, tier: t };
  return { status: 403 };
}
