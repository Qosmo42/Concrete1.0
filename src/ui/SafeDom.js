/**
 * 网上柳州（LIUZHOU ONLINE）· 前端安全 DOM 编码与 URL/CSS 校验工具（SafeDom）
 *
 * 统一防止 innerHTML / inline style / img[src] 的 XSS 与 CSS 注入。
 */

const SAFE_CSS_COLOR_RE =
  /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i;

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i;

/**
 * HTML 实体转义（含单引号 `&#39;`，可直接安全嵌入双引号、单引号属性与文本节点）
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 校验并清洗图片/资源 URL：仅允许同源相对路径（`/` 开头但非 `//`）、`https:`、`http:`，
 * 以及可选的纯图片 `data:image/(png|jpeg|webp|gif);base64,...`；拦截 `javascript:`、`vbscript:`、`data:text/html` 等协议。
 */
export function sanitizeUrl(raw, { allowDataImage = true, fallback = '' } = {}) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  // 禁止控制字符、空白换行、反斜杠或 CSS/HTML 闭合注入字符
  if (/[\u0000-\u001f\u007f"'<>\\]/.test(trimmed)) return fallback;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {
      return fallback;
    }
    return fallback;
  }
  if (allowDataImage && SAFE_IMAGE_DATA_URL_RE.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

/**
 * 严格校验内联 CSS 颜色值（仅允许 hex / rgb() / rgba() / hsl() / hsla()），杜绝 style="..." 属性注入
 */
export function sanitizeCssColor(raw, fallback = '#ff5c35') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_CSS_COLOR_RE.test(trimmed)) return fallback;
  return trimmed;
}

/**
 * 校验居民证头像 Data URL（仅允许纯位图 image/png|jpeg|webp|gif base64，拦截 SVG/HTML）
 */
export function sanitizeImageDataUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1_500_000) return '';
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
}
