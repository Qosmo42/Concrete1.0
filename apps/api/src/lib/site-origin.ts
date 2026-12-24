import type { Request } from 'express';

/**
 * Normalizes a single allowed-domain entry pasted by an operator.
 * Accepts: "example.com", "*.example.com", "https://app.example.com/pricing", "127.0.0.1:8788", "*"
 */
export function normalizeAllowedDomainEntry(raw: string): string {
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === '*') return '*';
  s = s.replace(/^https?:\/\//i, '');
  s = s.split('/')[0].split('?')[0].split('#')[0].trim();
  s = s.replace(/\.+$/, '');
  // Strip default HTTP/HTTPS ports so rules like example.com:443 match URL.host ("example.com")
  s = s.replace(/:(80|443)$/, '');
  return s;
}

export function normalizeAllowedDomainsList(rawList: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const clean = normalizeAllowedDomainEntry(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function extractRequestOriginInfo(req: Request): {
  rawOrigin: string | null;
  isNullOrigin: boolean;
  host: string;
  hostname: string;
  originUrl: string | null;
} {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const isNullOrigin = originHeader === 'null' && !refererHeader;
  const candidate = originHeader && originHeader !== 'null' ? originHeader : refererHeader;

  if (!candidate) {
    return { rawOrigin: null, isNullOrigin, host: '', hostname: '', originUrl: null };
  }

  try {
    const parsed = new URL(candidate);
    const hostname = parsed.hostname.toLowerCase();
    const host = parsed.host.toLowerCase();
    return {
      rawOrigin: candidate,
      isNullOrigin: false,
      host,
      hostname,
      originUrl: `${parsed.protocol}//${parsed.host}`,
    };
  } catch {
    return { rawOrigin: candidate, isNullOrigin: false, host: '', hostname: '', originUrl: null };
  }
}

export function matchesDomainRule(
  reqHost: string,
  reqHostname: string,
  ruleRaw: string,
): boolean {
  const rule = normalizeAllowedDomainEntry(ruleRaw);
  if (!rule) return false;
  if (rule === '*') return true;

  // Wildcard subdomain rule: *.example.com (also matches *.example.com:8443)
  if (rule.startsWith('*.')) {
    const rest = rule.slice(2);
    const hasPort = rest.includes(':');
    if (hasPort) {
      return reqHost.endsWith(`.${rest}`);
    }
    return reqHostname.endsWith(`.${rest}`) && reqHostname.length > rest.length + 1;
  }

  // Exact host:port rule
  if (rule.includes(':')) {
    return reqHost === rule;
  }

  // Exact hostname rule (matches any port on that hostname)
  return reqHostname === rule;
}

export function checkOriginAllowed(
  req: Request,
  allowedDomains: string[],
  extraAllowedHosts: string[] = [],
): { allowed: boolean; originHost: string; originUrl: string | null; reason?: string } {
  const cleanedRules = normalizeAllowedDomainsList(allowedDomains);
  const { rawOrigin, isNullOrigin, host, hostname, originUrl } = extractRequestOriginInfo(req);

  // Reject sandboxed iframe / file:// Origin: null when an allowlist is enforced
  if (isNullOrigin) {
    if (cleanedRules.length === 0 || cleanedRules.includes('*')) {
      return { allowed: true, originHost: 'null', originUrl: null };
    }
    return {
      allowed: false,
      originHost: 'null',
      originUrl: null,
      reason: 'NULL_ORIGIN_NOT_ALLOWED',
    };
  }

  // No Origin/Referer header (e.g., server-side diagnostic or native client)
  if (!rawOrigin) {
    return { allowed: true, originHost: '', originUrl: null };
  }

  if (!hostname) {
    return {
      allowed: false,
      originHost: rawOrigin,
      originUrl: null,
      reason: 'INVALID_ORIGIN',
    };
  }

  // Open mode if operator explicitly left allowlist empty
  if (cleanedRules.length === 0) {
    return { allowed: true, originHost: host, originUrl };
  }

  // Always allow same-origin host (console sandbox, /widget/preview.html, /faq/site/:siteKey)
  // and any custom FAQ domains explicitly bound to this site
  const requestHostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const implicitAllow = [requestHostHeader, ...extraAllowedHosts].filter(Boolean);
  for (const h of implicitAllow) {
    if (matchesDomainRule(host, hostname, h)) {
      return { allowed: true, originHost: host, originUrl };
    }
  }

  for (const rule of cleanedRules) {
    if (matchesDomainRule(host, hostname, rule)) {
      return { allowed: true, originHost: host, originUrl };
    }
  }

  return {
    allowed: false,
    originHost: host,
    originUrl,
    reason: 'ORIGIN_NOT_ALLOWED',
  };
}
