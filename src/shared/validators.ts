import {
  CORE_SEED_KEYS,
  EXTRA_SEED_KEYS,
  isReservedThemeLabel,
  MAX_RASTER_BYTES,
  MAX_SVG_BYTES,
  MAX_THEME_JSON_BYTES,
  SUPPORTED_WALLPAPER_EXTS,
  SYNTAX_TOKEN_KEYS,
  TARGET_SVG_BYTES,
} from './constants.js';
import type { SurfaceKey, ThemeConfig, ValidationResult } from './types.js';

const THEME_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const OPAQUE_HEX_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const HEX_OPTIONAL_ALPHA_REGEX =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const ALLOWED_RASTER_MIMES = new Set<string>([
  'image/webp',
  'image/png',
  'image/jpeg',
]);

const SURFACE_KEYS: readonly SurfaceKey[] = ['home', 'chat', 'chatColumn'];

const textEncoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return textEncoder.encode(text).byteLength;
}

export function sanitizeThemeId(raw: string): string {
  if (typeof raw !== 'string') return 'custom-theme';
  const normalized = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');

  return normalized || 'custom-theme';
}

export function isValidOpaqueHex(hex: string): boolean {
  return typeof hex === 'string' && OPAQUE_HEX_REGEX.test(hex);
}

export function isValidHexWithOptionalAlpha(hex: string): boolean {
  return typeof hex === 'string' && HEX_OPTIONAL_ALPHA_REGEX.test(hex);
}

function checkBalancedSvgXml(svgText: string): string[] {
  const errors: string[] = [];

  // Strip comments and check for unclosed comment
  let cleaned = '';
  let idx = 0;
  while (idx < svgText.length) {
    if (svgText.startsWith('<!--', idx)) {
      const end = svgText.indexOf('-->', idx + 4);
      if (end === -1) {
        errors.push('Unclosed XML comment in SVG.');
        return errors;
      }
      idx = end + 3;
    } else if (svgText.startsWith('<![CDATA[', idx)) {
      const end = svgText.indexOf(']]>', idx + 9);
      if (end === -1) {
        errors.push('Unclosed CDATA section in SVG.');
        return errors;
      }
      idx = end + 3;
    } else {
      cleaned += svgText[idx];
      idx += 1;
    }
  }

  // Mask <style>...</style> inner text so CSS combinators like `>` do not confuse tag parsing
  const styleSafe = cleaned.replace(
    /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
    '$1$3',
  );

  const stack: string[] = [];
  let rootCount = 0;
  let rootName: string | null = null;

  let i = 0;
  const len = styleSafe.length;

  while (i < len) {
    const lt = styleSafe.indexOf('<', i);
    if (lt === -1) break;

    // Find matching '>' outside quotes
    let gt = -1;
    let quote: '"' | "'" | null = null;
    for (let j = lt + 1; j < len; j++) {
      const ch = styleSafe[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '<') {
        errors.push(`Unexpected '<' inside tag near offset ${j}.`);
        return errors;
      } else if (ch === '>') {
        gt = j;
        break;
      }
    }

    if (gt === -1) {
      errors.push('Unclosed XML tag in SVG.');
      return errors;
    }

    const token = styleSafe.slice(lt + 1, gt).trim();
    i = gt + 1;

    if (!token) {
      errors.push('Empty XML tag <> in SVG.');
      return errors;
    }

    // Processing instruction or declaration (e.g. <?xml ...?>)
    if (token.startsWith('?') || token.startsWith('!')) {
      continue;
    }

    if (token.startsWith('/')) {
      const closeMatch = /^\/\s*([A-Za-z_][\w:.-]*)\s*$/.exec(token);
      if (!closeMatch) {
        errors.push(`Malformed closing tag </${token.slice(1)}>.`);
        return errors;
      }
      const closeName = closeMatch[1];
      const expected = stack.pop();
      if (expected !== closeName) {
        errors.push(
          `Mismatched closing tag </${closeName}> (expected ${expected ? `</${expected}>` : 'none'}).`,
        );
        return errors;
      }
    } else {
      const selfClosing = token.endsWith('/');
      const openMatch = /^([A-Za-z_][\w:.-]*)(?:\s|$|\/)/.exec(token);
      if (!openMatch) {
        errors.push(`Malformed opening tag <${token.slice(0, 24)}>.`);
        return errors;
      }
      const openName = openMatch[1];
      if (stack.length === 0) {
        rootCount += 1;
        rootName = openName;
      }
      if (!selfClosing) {
        stack.push(openName);
      }
    }
  }

  if (stack.length > 0) {
    errors.push(`Unclosed XML tag(s): ${stack.join(', ')}.`);
  }
  if (rootCount === 0) {
    errors.push('SVG contains no XML root element.');
  } else if (rootCount > 1) {
    errors.push('SVG must contain exactly one root <svg> element.');
  } else if (rootName !== 'svg') {
    errors.push(`Root element must be <svg>, found <${rootName}>.`);
  }

  return errors;
}

export function validateSvgContent(svgText: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (typeof svgText !== 'string' || !svgText.trim()) {
    return {
      valid: false,
      errors: ['SVG content must be a non-empty string.'],
      warnings,
    };
  }

  const bytes = utf8ByteLength(svgText);
  if (bytes > MAX_SVG_BYTES) {
    errors.push(
      `SVG exceeds maximum size of ${MAX_SVG_BYTES} bytes (got ${bytes} bytes).`,
    );
  } else if (bytes > TARGET_SVG_BYTES) {
    warnings.push(
      `SVG size (${bytes} bytes) is close to the 512 KiB platform limit.`,
    );
  }

  const trimmed = svgText.trim();

  // Forbidden DTD / ENTITY declarations
  if (/<!DOCTYPE\b/i.test(svgText)) {
    errors.push('SVG must not contain <!DOCTYPE declarations.');
  }
  if (/<!ENTITY\b/i.test(svgText)) {
    errors.push('SVG must not contain <!ENTITY declarations.');
  }

  // Root <svg xmlns="http://www.w3.org/2000/svg"> check
  const rootOpenMatch = /^<svg\b([^>]*)>/i.exec(trimmed);
  if (!rootOpenMatch) {
    errors.push('SVG must start directly with a root <svg ...> element.');
  } else {
    const attrs = rootOpenMatch[1];
    if (
      !/\bxmlns\s*=\s*(?:"http:\/\/www\.w3\.org\/2000\/svg"|'http:\/\/www\.w3\.org\/2000\/svg')/.test(
        attrs,
      )
    ) {
      errors.push(
        'Root <svg> element must declare xmlns="http://www.w3.org/2000/svg".',
      );
    }
  }

  // Strip comments and <style> blocks when checking for scripts / event handlers on markup tags
  const withoutComments = svgText.replace(/<!--[\s\S]*?-->/g, '');
  const withoutStyleContent = withoutComments.replace(
    /(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi,
    '$1$2',
  );

  // Forbidden <script> tags
  if (/<script\b/i.test(withoutComments)) {
    errors.push('SVG must not contain <script> elements.');
  }

  // Forbidden javascript: URIs
  if (/javascript\s*:/i.test(withoutStyleContent)) {
    errors.push('SVG must not contain javascript: URIs.');
  }

  // Forbidden inline event handler attributes (onload=, onclick=, onerror=, etc.)
  const tagRegex = /<[A-Za-z_][\w:.-]*\b([^>]*)>/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(withoutStyleContent)) !== null) {
    const attrStr = tagMatch[1];
    const eventMatch = /(?:^|\s)(on[a-z]+)\s*=/i.exec(attrStr);
    if (eventMatch) {
      errors.push(
        `SVG must not contain inline event handler attribute "${eventMatch[1]}".`,
      );
      break;
    }
  }

  // Forbidden <feGaussianBlur> (causes GPU stalls / artifacts in WebView wallpaper compositor)
  if (/<feGaussianBlur\b/i.test(withoutComments)) {
    errors.push(
      'SVG must not contain <feGaussianBlur>; use soft <radialGradient> instead.',
    );
  }

  // Balanced XML check
  const xmlErrors = checkBalancedSvgXml(svgText);
  errors.push(...xmlErrors);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateRasterBytes(
  byteLength: number,
  mimeType: string,
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!ALLOWED_RASTER_MIMES.has(mimeType)) {
    errors.push(
      `Unsupported raster MIME type "${mimeType}". Allowed: image/webp, image/png, image/jpeg.`,
    );
  }

  if (
    typeof byteLength !== 'number' ||
    !Number.isFinite(byteLength) ||
    byteLength <= 0
  ) {
    errors.push('Raster image byteLength must be a positive finite number.');
  } else if (byteLength > MAX_RASTER_BYTES) {
    errors.push(
      `Raster image exceeds maximum size of ${MAX_RASTER_BYTES} bytes (got ${byteLength} bytes).`,
    );
  } else if (byteLength > 3 * 1024 * 1024) {
    warnings.push(
      `Raster image size (${byteLength} bytes) is close to the 4 MiB platform limit.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateThemeConfig(theme: ThemeConfig): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!theme || typeof theme !== 'object') {
    return {
      valid: false,
      errors: ['Theme configuration must be an object.'],
      warnings,
    };
  }

  // 1. Validate ID
  if (typeof theme.id !== 'string' || !THEME_ID_REGEX.test(theme.id)) {
    errors.push(
      `Invalid theme id "${String(theme.id)}". Must be lowercase kebab-case alphanumeric (1-64 chars).`,
    );
  }

  // 2. Validate mode
  if (theme.mode !== 'dark' && theme.mode !== 'light') {
    errors.push(
      `Invalid theme mode "${String(theme.mode)}". Must be "dark" or "light".`,
    );
  }

  // 3. Validate label
  if (typeof theme.label !== 'string' || !theme.label.trim()) {
    errors.push('Theme label must be a non-empty string.');
  } else {
    if (theme.label.trim().length > 80) {
      errors.push('Theme label must be 80 characters or fewer.');
    }
    const modeForReserve =
      theme.mode === 'dark' || theme.mode === 'light' ? theme.mode : undefined;
    if (isReservedThemeLabel(theme.label, modeForReserve)) {
      errors.push(
        `Theme label "${theme.label}" conflicts with a reserved built-in theme label.`,
      );
    }
  }

  // 4. Validate seeds
  if (!theme.seeds || typeof theme.seeds !== 'object') {
    errors.push('Theme seeds must be an object.');
  } else {
    const requiredCore: readonly (typeof CORE_SEED_KEYS)[number][] = [
      'background',
      'foreground',
      'primary',
    ];
    for (const key of requiredCore) {
      const value = theme.seeds[key];
      if (!value || !isValidOpaqueHex(value)) {
        errors.push(
          `Core seed "${key}" must be a valid opaque hex color (#rgb or #rrggbb), got "${String(value)}".`,
        );
      }
    }

    const optionalCore: readonly (typeof CORE_SEED_KEYS)[number][] = [
      'primaryForeground',
      'codeForeground',
    ];
    for (const key of optionalCore) {
      const value = theme.seeds[key];
      if (value !== undefined && !isValidOpaqueHex(value)) {
        errors.push(
          `Core seed "${key}" must be a valid opaque hex color (#rgb or #rrggbb), got "${String(value)}".`,
        );
      }
    }

    for (const key of EXTRA_SEED_KEYS) {
      const value = theme.seeds[key];
      if (value !== undefined && !isValidHexWithOptionalAlpha(value)) {
        errors.push(
          `Extra seed "${key}" must be a valid hex color (#rgb, #rrggbb, or #rrggbbaa), got "${String(value)}".`,
        );
      }
    }
  }

  // 5. Validate syntax tokens
  if (theme.syntax !== undefined) {
    if (!theme.syntax || typeof theme.syntax !== 'object') {
      errors.push('Theme syntax must be an object when provided.');
    } else {
      for (const key of SYNTAX_TOKEN_KEYS) {
        const value = theme.syntax[key];
        if (value !== undefined && !isValidHexWithOptionalAlpha(value)) {
          errors.push(
            `Syntax token "${key}" must be a valid hex color, got "${String(value)}".`,
          );
        }
      }
    }
  }

  // 6. Validate wallpapers
  if (theme.wallpapers !== undefined) {
    if (!theme.wallpapers || typeof theme.wallpapers !== 'object') {
      errors.push('Theme wallpapers must be an object when provided.');
    } else {
      for (const surface of SURFACE_KEYS) {
        const cfg = theme.wallpapers[surface];
        if (cfg === undefined) continue;
        if (!cfg || typeof cfg !== 'object') {
          errors.push(`Wallpaper config for "${surface}" must be an object.`);
          continue;
        }
        if (typeof cfg.src !== 'string' || !cfg.src.trim()) {
          errors.push(
            `Wallpaper "${surface}.src" must be a non-empty relative path.`,
          );
        } else {
          const src = cfg.src.trim();
          if (
            src.includes('..') ||
            src.startsWith('/') ||
            src.startsWith('\\') ||
            /^[a-zA-Z]:/.test(src)
          ) {
            errors.push(
              `Wallpaper "${surface}.src" must be a safe relative path without traversal.`,
            );
          }
          const lowerSrc = src.toLowerCase();
          const hasValidExt = SUPPORTED_WALLPAPER_EXTS.some((ext) =>
            lowerSrc.endsWith(ext),
          );
          if (!hasValidExt) {
            errors.push(
              `Wallpaper "${surface}.src" must end with one of ${SUPPORTED_WALLPAPER_EXTS.join(', ')}.`,
            );
          }
        }

        if (cfg.opacity !== undefined) {
          if (
            typeof cfg.opacity !== 'number' ||
            !Number.isFinite(cfg.opacity) ||
            cfg.opacity <= 0 ||
            cfg.opacity > 1
          ) {
            errors.push(
              `Wallpaper "${surface}.opacity" must be in the range (0, 1], got ${String(cfg.opacity)}.`,
            );
          }
        }

        if (
          cfg.rendering !== undefined &&
          cfg.rendering !== 'auto' &&
          cfg.rendering !== 'pixelated'
        ) {
          errors.push(
            `Wallpaper "${surface}.rendering" must be "auto" or "pixelated", got "${String(cfg.rendering)}".`,
          );
        }
      }
    }
  }

  // 7. JSON byte length limit (<= 64 KiB)
  try {
    const jsonBytes = utf8ByteLength(JSON.stringify(theme));
    if (jsonBytes > MAX_THEME_JSON_BYTES) {
      errors.push(
        `Serialized theme JSON exceeds ${MAX_THEME_JSON_BYTES} bytes (got ${jsonBytes} bytes).`,
      );
    } else if (jsonBytes > MAX_THEME_JSON_BYTES * 0.85) {
      warnings.push(
        `Serialized theme JSON (${jsonBytes} bytes) is close to the 64 KiB limit.`,
      );
    }
  } catch {
    errors.push('Theme configuration cannot be serialized to JSON.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
