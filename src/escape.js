// Escaping helpers. Every string that did not come from this codebase
// (usernames, dates from the API, theme names from the CLI) must go through
// one of these before it is written into SVG or HTML.

const XML_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for XML/HTML text nodes and quoted attribute values. */
export function escapeXml(value) {
  const s = value == null ? '' : String(value);
  // Strip characters that are illegal in XML 1.0 (C0 controls except tab/newline/CR).
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[&<>"']/g, (ch) => XML_MAP[ch]);
}

/** GitHub logins: alphanumerics and single hyphens, max 39 chars. */
export function isValidLogin(login) {
  return typeof login === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(login);
}
