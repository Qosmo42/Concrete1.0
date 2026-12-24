import { formatHexColor, getDefaultThemeSyntax, parseHexColor } from '../../shared/color.js';
import { SYNTAX_TOKEN_KEYS } from '../../shared/constants.js';
import type { ThemeConfig, ThemeSyntax } from '../../shared/types.js';
import type { I18nStrings } from '../i18n.js';

export interface SyntaxTabProps {
  t: I18nStrings;
  theme: ThemeConfig;
  onUpdateSyntax: (patch: Partial<ThemeSyntax>) => void;
  onResetSyntax: () => void;
}

const TOKEN_SAMPLES: Record<keyof ThemeSyntax, string> = {
  comment: '// note',
  punctuation: '{ ; }',
  property: '.opacity',
  deleted: '-oldVal',
  inserted: '+newVal',
  tag: '<Card>',
  constant: 'MAX_KB',
  number: '4.5',
  string: '"studio"',
  attrName: 'mode=',
  builtin: 'Promise',
  operator: '=> &&',
  variable: 'themeId',
  attrValue: '"dark"',
  keyword: 'export',
  function: 'audit()',
  className: 'Palette',
  regex: '/^#[0-9]/',
};

function toPickerHex(hex: string | undefined, fallback: string): string {
  const parsed = parseHexColor(hex || '');
  if (!parsed) return fallback;
  return formatHexColor({ r: parsed.r, g: parsed.g, b: parsed.b, a: 1 }, false);
}

export function SyntaxTab({
  t,
  theme,
  onUpdateSyntax,
  onResetSyntax,
}: SyntaxTabProps) {
  const defaults = getDefaultThemeSyntax(theme.mode);
  const syntax: ThemeSyntax = { ...defaults, ...(theme.syntax ?? {}) };
  const { seeds } = theme;

  return (
    <div className="section-block">
      <div className="section-head">
        <div>
          <div className="section-title">{t.syntaxTitle}</div>
          <p className="section-desc">{t.syntaxSubtitle}</p>
        </div>
        <button type="button" className="btn btn-sm" onClick={onResetSyntax}>
          {t.syntaxResetBtn}
        </button>
      </div>

      {/* Live Syntax Preview on Theme's Actual Background & Card */}
      <div
        className="sim-code-block"
        style={{
          backgroundColor: seeds.background,
          border: `1px solid ${seeds.cardBorder || seeds.border || 'var(--studio-border)'}`,
          color: seeds.foreground,
        }}
      >
        <div
          className="sim-code-head"
          style={{
            backgroundColor: seeds.card || seeds.background,
            borderBottom: `1px solid ${seeds.cardBorder || seeds.border || 'var(--studio-border)'}`,
          }}
        >
          <span>{t.syntaxPreviewTitle}</span>
          <span style={{ color: seeds.primary }}>18 Prism Tokens</span>
        </div>
        <pre
          className="sim-code-pre"
          style={{
            backgroundColor: seeds.card || seeds.background,
          }}
        >
          <span style={{ color: syntax.comment }}>{'// Diff & JSX token check\n'}</span>
          <span style={{ color: syntax.deleted }}>{'- const oldOpacity = 0.95;\n'}</span>
          <span style={{ color: syntax.inserted }}>{'+ const safeOpacity = 0.28;\n'}</span>
          <span style={{ color: syntax.keyword }}>{'async function '}</span>
          <span style={{ color: syntax.function }}>{'buildTheme'}</span>
          <span style={{ color: syntax.punctuation }}>{'('}</span>
          <span style={{ color: syntax.variable }}>{'input'}</span>
          <span style={{ color: syntax.punctuation }}>{': '}</span>
          <span style={{ color: syntax.builtin }}>{'Promise'}</span>
          <span style={{ color: syntax.operator }}>{'<'}</span>
          <span style={{ color: syntax.className }}>{'ThemeConfig'}</span>
          <span style={{ color: syntax.operator }}>{'>'}</span>
          <span style={{ color: syntax.punctuation }}>{') {\n  '}</span>
          <span style={{ color: syntax.keyword }}>{'const '}</span>
          <span style={{ color: syntax.constant }}>{'LIMIT'}</span>
          <span style={{ color: syntax.operator }}>{' = '}</span>
          <span style={{ color: syntax.number }}>{'512'}</span>
          <span style={{ color: syntax.punctuation }}>{';\n  '}</span>
          <span style={{ color: syntax.keyword }}>{'const '}</span>
          <span style={{ color: syntax.variable }}>{'hex'}</span>
          <span style={{ color: syntax.operator }}>{' = '}</span>
          <span style={{ color: syntax.regex }}>{'/^#[0-9a-f]{6}$/i'}</span>
          <span style={{ color: syntax.punctuation }}>{';\n  '}</span>
          <span style={{ color: syntax.variable }}>{'config'}</span>
          <span style={{ color: syntax.punctuation }}>{'.'}</span>
          <span style={{ color: syntax.property }}>{'label'}</span>
          <span style={{ color: syntax.operator }}>{' = '}</span>
          <span style={{ color: syntax.string }}>{'"Firefly Night"'}</span>
          <span style={{ color: syntax.punctuation }}>{';\n  '}</span>
          <span style={{ color: syntax.keyword }}>{'return '}</span>
          <span style={{ color: syntax.tag }}>{'<ThemeBadge '}</span>
          <span style={{ color: syntax.attrName }}>{'mode'}</span>
          <span style={{ color: syntax.operator }}>{'='}</span>
          <span style={{ color: syntax.attrValue }}>{`"${theme.mode}"`}</span>
          <span style={{ color: syntax.tag }}>{' />'}</span>
          <span style={{ color: syntax.punctuation }}>{';\n}'}</span>
        </pre>
      </div>

      {/* All 18 Prism Syntax Token Pickers */}
      <div className="syntax-grid">
        {SYNTAX_TOKEN_KEYS.map((key) => {
          const val = syntax[key] || defaults[key] || '#cbd5e1';
          const pickerVal = toPickerHex(val, '#cbd5e1');

          return (
            <div key={key} className="color-field">
              <div className="color-field-top">
                <span className="color-field-label" title={key}>
                  {t.syntaxTokenLabels[key]}
                </span>
                <span
                  className="syntax-sample-tag"
                  style={{
                    backgroundColor: seeds.background,
                    color: val,
                  }}
                >
                  {TOKEN_SAMPLES[key]}
                </span>
              </div>
              <div className="color-input-pair">
                <input
                  type="color"
                  className="color-swatch-input"
                  aria-label={t.syntaxTokenLabels[key]}
                  value={pickerVal}
                  onChange={(e) => onUpdateSyntax({ [key]: e.target.value })}
                />
                <input
                  type="text"
                  className="hex-input"
                  value={val}
                  spellCheck={false}
                  onChange={(e) =>
                    onUpdateSyntax({ [key]: e.target.value.trim() })
                  }
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
