import { useMemo, useState } from 'react';
import { composeEffectPreviewSvg } from '../../shared/effects.js';
import type { SurfaceKey, ThemeConfig } from '../../shared/types.js';
import type { I18nStrings } from '../i18n.js';
import type { SurfaceDraft } from './WallpaperTab.js';

export interface LivePreviewProps {
  t: I18nStrings;
  theme: ThemeConfig;
  surfaces: Record<SurfaceKey, SurfaceDraft>;
  reducedMotionPreview: boolean;
}

function svgToDataUri(svgMarkup: string, reducedMotion: boolean): string {
  let markup = svgMarkup;
  if (reducedMotion) {
    const pauseRule =
      '<style>*,*::before,*::after{animation:none !important;animation-play-state:paused !important;transition:none !important;}</style>';
    const closeIdx = markup.lastIndexOf('</svg>');
    if (closeIdx >= 0) {
      markup = markup.slice(0, closeIdx) + pauseRule + markup.slice(closeIdx);
    }
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}

function getRasterLayer(draft: SurfaceDraft): {
  src: string | null;
  isVectorOriginal: boolean;
} {
  if (draft.imageSource.kind === 'uploaded') {
    return { src: draft.imageSource.originalDataUri, isVectorOriginal: false };
  }
  if (draft.imageSource.kind === 'existing') {
    if (draft.imageSource.mimeType === 'image/svg+xml') {
      if (!draft.effectDirty && draft.imageSource.dataUri) {
        return { src: draft.imageSource.dataUri, isVectorOriginal: true };
      }
      return { src: null, isVectorOriginal: false };
    }
    if (draft.imageSource.dataUri) {
      return { src: draft.imageSource.dataUri, isVectorOriginal: false };
    }
  }
  return { src: null, isVectorOriginal: false };
}

export function LivePreview({
  t,
  theme,
  surfaces,
  reducedMotionPreview,
}: LivePreviewProps) {
  const [view, setView] = useState<'home' | 'chat'>('home');
  const [strongContrast, setStrongContrast] = useState(false);

  const { seeds } = theme;
  const syntax = theme.syntax ?? {};

  const homeDraft = surfaces.home;
  const chatDraft = surfaces.chat;
  const colDraft = surfaces.chatColumn;

  const homeEffectUri = useMemo(() => {
    const layer = getRasterLayer(homeDraft);
    if (layer.isVectorOriginal) return null;
    if (homeDraft.effect.id === 'none') return null;
    const svg = composeEffectPreviewSvg({
      surface: 'home',
      mode: theme.mode,
      effect: homeDraft.effect,
    });
    return svgToDataUri(svg, reducedMotionPreview);
  }, [homeDraft, theme.mode, reducedMotionPreview]);

  const chatEffectUri = useMemo(() => {
    const layer = getRasterLayer(chatDraft);
    if (layer.isVectorOriginal) return null;
    if (chatDraft.effect.id === 'none') return null;
    const svg = composeEffectPreviewSvg({
      surface: 'chat',
      mode: theme.mode,
      effect: chatDraft.effect,
    });
    return svgToDataUri(svg, reducedMotionPreview);
  }, [chatDraft, theme.mode, reducedMotionPreview]);

  const colEffectUri = useMemo(() => {
    const layer = getRasterLayer(colDraft);
    if (layer.isVectorOriginal) return null;
    if (colDraft.effect.id === 'none') return null;
    const svg = composeEffectPreviewSvg({
      surface: 'chatColumn',
      mode: theme.mode,
      effect: colDraft.effect,
    });
    return svgToDataUri(svg, reducedMotionPreview);
  }, [colDraft, theme.mode, reducedMotionPreview]);

  const homeLayer = getRasterLayer(homeDraft);
  const chatLayer = getRasterLayer(chatDraft);
  const colLayer = getRasterLayer(colDraft);

  const sidebarBg = strongContrast
    ? seeds.sidebarStrong || seeds.sidebar || seeds.background
    : seeds.sidebar || seeds.background;
  const cardBg = strongContrast
    ? seeds.cardStrong || seeds.card || seeds.background
    : seeds.card || seeds.background;
  const borderCol = strongContrast
    ? seeds.borderStrong || seeds.border || 'rgba(148,163,184,0.28)'
    : seeds.border || 'rgba(148,163,184,0.22)';
  const cardBorderCol = strongContrast
    ? seeds.cardBorderStrong || seeds.cardBorder || borderCol
    : seeds.cardBorder || borderCol;

  const filterCss = (draft: SurfaceDraft): string =>
    `brightness(${draft.filters.brightness}) contrast(${draft.filters.contrast}) saturate(${draft.filters.saturation})`;

  const primaryFg = seeds.primaryForeground || (theme.mode === 'dark' ? '#07131a' : '#ffffff');
  const codeFg = seeds.codeForeground || seeds.primary;

  return (
    <section className="panel-card" aria-label={t.previewTitle}>
      <div className="preview-header">
        <div className="preview-title">
          <span className={`mode-indicator ${theme.mode}`} />
          <span>{t.previewTitle}</span>
          {reducedMotionPreview && (
            <span className="pill warn">{t.reducedMotionActive}</span>
          )}
        </div>

        <div className="preview-controls">
          {view === 'chat' && (
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={strongContrast}
                onChange={(e) => setStrongContrast(e.target.checked)}
              />
              <span>{t.strongContrast}</span>
            </label>
          )}

          <div className="segmented" role="tablist" aria-label="Preview view">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'home'}
              className={`segmented-btn ${view === 'home' ? 'active' : ''}`}
              onClick={() => setView('home')}
            >
              {t.viewHome}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'chat'}
              className={`segmented-btn ${view === 'chat' ? 'active' : ''}`}
              onClick={() => setView('chat')}
            >
              {t.viewChat}
            </button>
          </div>
        </div>
      </div>

      <div
        className="preview-stage"
        style={{
          backgroundColor: seeds.background,
          color: seeds.foreground,
        }}
      >
        {/* Simulated Antigravity Sidebar */}
        <aside
          className="sim-sidebar"
          style={{
            backgroundColor: sidebarBg,
            borderRight: `1px solid ${borderCol}`,
          }}
          aria-hidden="true"
        >
          <div
            className="sim-nav-dot"
            style={{
              backgroundColor: seeds.primary,
              color: primaryFg,
            }}
          >
            A
          </div>
          <div
            className="sim-nav-dot"
            style={{
              border: `1px solid ${cardBorderCol}`,
              color: seeds.foreground,
              opacity: 0.72,
            }}
          >
            ✦
          </div>
          <div
            className="sim-nav-dot"
            style={{
              border: `1px solid ${cardBorderCol}`,
              color: seeds.foreground,
              opacity: 0.52,
            }}
          >
            ⌘
          </div>
        </aside>

        {/* Simulated Workspace Canvas */}
        <div className="sim-canvas">
          {view === 'home' ? (
            <>
              {/* Home ambient radial glow */}
              {seeds.homeGlow && (
                <div
                  className="sim-layer"
                  style={{
                    background: `radial-gradient(ellipse 75% 55% at 50% 18%, ${seeds.homeGlow}, transparent 75%)`,
                  }}
                />
              )}

              {/* Home wallpaper + exact Antigravity vertical fade mask */}
              <div className="sim-layer sim-home-mask">
                {homeLayer.src && (
                  <img
                    src={homeLayer.src}
                    alt=""
                    className="sim-wallpaper-img"
                    style={{
                      opacity: homeDraft.opacity,
                      filter: homeLayer.isVectorOriginal ? undefined : filterCss(homeDraft),
                      imageRendering:
                        homeDraft.rendering === 'pixelated' ? 'pixelated' : 'auto',
                    }}
                  />
                )}
                {homeEffectUri && (
                  <img
                    src={homeEffectUri}
                    alt=""
                    className="sim-layer sim-wallpaper-img"
                    style={{
                      opacity: homeLayer.src ? Math.min(1, homeDraft.opacity + 0.15) : homeDraft.opacity,
                    }}
                  />
                )}
              </div>

              {/* Home UI Foreground */}
              <div className="sim-home-content">
                <div
                  className="sim-greeting-pill"
                  style={{
                    backgroundColor: cardBg,
                    border: `1px solid ${cardBorderCol}`,
                    color: seeds.foreground,
                  }}
                >
                  <div className="sim-greeting-title">
                    <span style={{ color: seeds.primary, marginRight: 6 }}>✦</span>
                    {t.homeGreetingTitle}
                  </div>
                  <div className="sim-greeting-sub">{t.homeGreetingSub}</div>
                </div>

                <div
                  className="sim-composer"
                  style={{
                    backgroundColor: cardBg,
                    border: `1px solid ${cardBorderCol}`,
                    color: seeds.foreground,
                  }}
                >
                  <div className="sim-composer-top">{t.composerPlaceholder}</div>
                  <div className="sim-composer-bottom">
                    <span style={{ fontSize: 11, opacity: 0.7 }}>
                      {theme.label || 'Studio Preset'}
                    </span>
                    <span
                      className="sim-send-btn"
                      style={{
                        backgroundColor: seeds.primary,
                        color: primaryFg,
                      }}
                    >
                      {t.composerSend}
                    </span>
                  </div>
                </div>

                <div className="sim-chips">
                  {[t.chip1, t.chip2, t.chip3].map((chip) => (
                    <span
                      key={chip}
                      className="sim-chip"
                      style={{
                        backgroundColor: cardBg,
                        border: `1px solid ${cardBorderCol}`,
                        color: seeds.foreground,
                      }}
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Chat Full-Bleed Wallpaper */}
              {chatLayer.src && (
                <div className="sim-layer">
                  <img
                    src={chatLayer.src}
                    alt=""
                    className="sim-wallpaper-img"
                    style={{
                      opacity: chatDraft.opacity,
                      filter: chatLayer.isVectorOriginal ? undefined : filterCss(chatDraft),
                      imageRendering:
                        chatDraft.rendering === 'pixelated' ? 'pixelated' : 'auto',
                    }}
                  />
                </div>
              )}
              {chatEffectUri && (
                <div className="sim-layer">
                  <img
                    src={chatEffectUri}
                    alt=""
                    className="sim-wallpaper-img"
                    style={{
                      opacity: chatLayer.src ? Math.min(1, chatDraft.opacity + 0.15) : chatDraft.opacity,
                    }}
                  />
                </div>
              )}

              {/* Strong contrast protective veil in Chat View */}
              {strongContrast && (
                <div
                  className="sim-layer"
                  style={{
                    backgroundColor: seeds.background,
                    opacity: 0.48,
                  }}
                />
              )}

              {/* Centered Chat Column with chatColumn Overlay */}
              <div className="sim-chat-column">
                <div className="sim-chat-col-overlay">
                  {colLayer.src && (
                    <img
                      src={colLayer.src}
                      alt=""
                      className="sim-wallpaper-img"
                      style={{
                        opacity: colDraft.opacity,
                        filter: colLayer.isVectorOriginal ? undefined : filterCss(colDraft),
                        imageRendering:
                          colDraft.rendering === 'pixelated' ? 'pixelated' : 'auto',
                      }}
                    />
                  )}
                  {colEffectUri && (
                    <img
                      src={colEffectUri}
                      alt=""
                      className="sim-wallpaper-img"
                      style={{
                        opacity: colDraft.opacity,
                      }}
                    />
                  )}
                </div>

                {/* User Message on Card */}
                <div
                  className="sim-user-bubble"
                  style={{
                    backgroundColor: cardBg,
                    border: `1px solid ${cardBorderCol}`,
                    color: seeds.foreground,
                  }}
                >
                  {t.chatUserMsg}
                </div>

                {/* Assistant Prose directly over wallpaper */}
                <div className="sim-assistant-prose" style={{ color: seeds.foreground }}>
                  <div>
                    {t.chatAssistantIntro}
                    <span
                      style={{
                        color: seeds.link || seeds.primary,
                        textDecoration: 'underline',
                        textUnderlineOffset: 2,
                      }}
                    >
                      {t.chatAssistantLink}
                    </span>
                    .{' '}
                    <span
                      className="sim-inline-code"
                      style={{
                        color: codeFg,
                        backgroundColor: cardBg,
                        border: `1px solid ${cardBorderCol}`,
                      }}
                    >
                      seeds.codeForeground
                    </span>
                  </div>

                  <div className="sim-status-row">
                    <span
                      className="sim-status-chip"
                      style={{
                        color: seeds.success || '#22c55e',
                        border: `1px solid ${seeds.success || '#22c55e'}55`,
                        backgroundColor: cardBg,
                      }}
                    >
                      ● {t.statusReady}
                    </span>
                    <span
                      className="sim-status-chip"
                      style={{
                        color: seeds.warning || '#f59e0b',
                        border: `1px solid ${seeds.warning || '#f59e0b'}55`,
                        backgroundColor: cardBg,
                      }}
                    >
                      ▲ {t.statusWarning}
                    </span>
                    <span
                      className="sim-status-chip"
                      style={{
                        color: seeds.error || '#ef4444',
                        border: `1px solid ${seeds.error || '#ef4444'}55`,
                        backgroundColor: cardBg,
                      }}
                    >
                      ✕ {t.statusError}
                    </span>
                  </div>
                </div>

                {/* Translucent Fenced Code Block with Live Prism Syntax Tokens */}
                <div
                  className="sim-code-block"
                  style={{
                    backgroundColor: cardBg,
                    border: `1px solid ${cardBorderCol}`,
                    color: seeds.foreground,
                  }}
                >
                  <div
                    className="sim-code-head"
                    style={{ borderBottom: `1px solid ${cardBorderCol}` }}
                  >
                    <span>{t.codeBlockCaption}</span>
                    <span style={{ color: seeds.primary }}>TSX</span>
                  </div>
                  <pre className="sim-code-pre">
                    <span style={{ color: syntax.comment }}>
                      {'// Eye-care theme verification\n'}
                    </span>
                    <span style={{ color: syntax.keyword }}>export const </span>
                    <span style={{ color: syntax.function }}>applyTheme</span>
                    <span style={{ color: syntax.punctuation }}>{' = ('}</span>
                    <span style={{ color: syntax.variable }}>cfg</span>
                    <span style={{ color: syntax.punctuation }}>: </span>
                    <span style={{ color: syntax.className }}>ThemeConfig</span>
                    <span style={{ color: syntax.punctuation }}>{') '}</span>
                    <span style={{ color: syntax.operator }}>{'=> '}</span>
                    <span style={{ color: syntax.punctuation }}>{'{\n  '}</span>
                    <span style={{ color: syntax.keyword }}>const </span>
                    <span style={{ color: syntax.constant }}>MAX_KB</span>
                    <span style={{ color: syntax.operator }}>{' = '}</span>
                    <span style={{ color: syntax.number }}>512</span>
                    <span style={{ color: syntax.punctuation }}>{';\n  '}</span>
                    <span style={{ color: syntax.keyword }}>const </span>
                    <span style={{ color: syntax.variable }}>pat</span>
                    <span style={{ color: syntax.operator }}>{' = '}</span>
                    <span style={{ color: syntax.regex }}>/^#[0-9a-f]{'{6}'}$/i</span>
                    <span style={{ color: syntax.punctuation }}>{';\n  '}</span>
                    <span style={{ color: syntax.keyword }}>return </span>
                    <span style={{ color: syntax.tag }}>{'<Studio '}</span>
                    <span style={{ color: syntax.attrName }}>mode</span>
                    <span style={{ color: syntax.operator }}>=</span>
                    <span style={{ color: syntax.attrValue }}>{`"${theme.mode}"`}</span>
                    <span style={{ color: syntax.tag }}>{' />'}</span>
                    <span style={{ color: syntax.punctuation }}>{';\n}'}</span>
                  </pre>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="preview-footer">
        <span className="tabular">
          {t.surfaceHome}: {Math.round(homeDraft.opacity * 100)}% · {t.surfaceChat}:{' '}
          {Math.round(chatDraft.opacity * 100)}% · {t.surfaceChatColumn}:{' '}
          {Math.round(colDraft.opacity * 100)}%
        </span>
        <span>
          {seeds.background} / {seeds.primary}
        </span>
      </div>
    </section>
  );
}
