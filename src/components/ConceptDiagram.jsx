import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  GitBranch,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const TYPE_LABELS = {
  flow: 'Flowchart',
  cycle: 'Cycle',
  hierarchy: 'Concept Tree',
  mermaid: 'Mermaid Diagram',
};

function detectMermaidLabel(code, fallbackType) {
  const first = (code || '').trim().split('\n')[0].toLowerCase();
  if (first.startsWith('sequencediagram')) return 'Sequence Diagram';
  if (first.startsWith('statediagram')) return 'State Diagram';
  if (first.startsWith('mindmap')) return 'Mindmap';
  if (first.startsWith('erdiagram')) return 'ER Diagram';
  if (first.startsWith('classdiagram')) return 'Class Diagram';
  if (first.startsWith('flowchart') || first.startsWith('graph')) return 'Flowchart';
  return TYPE_LABELS[fallbackType] || 'Visual Diagram';
}

function escapeMermaidLabel(str) {
  return String(str || '')
    .replace(/"/g, "'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

function buildFallbackMermaidFromNodes(nodes, type, rootLabel) {
  if (!Array.isArray(nodes) || nodes.length < 2) return '';
  if (type === 'hierarchy') {
    const lines = ['flowchart TD', `  R["${escapeMermaidLabel(rootLabel || 'Core Concept')}"]`];
    nodes.forEach((n, idx) => {
      const label = n.detail ? `${n.label}: ${n.detail}` : n.label;
      lines.push(`  N${idx}["${escapeMermaidLabel(label)}"]`);
      lines.push(`  R --> N${idx}`);
    });
    return lines.join('\n');
  }
  const lines = ['flowchart LR'];
  nodes.forEach((n, idx) => {
    const label = n.detail ? `${n.label} — ${n.detail}` : n.label;
    lines.push(`  N${idx}["${escapeMermaidLabel(label)}"]`);
  });
  for (let i = 0; i < nodes.length - 1; i++) {
    lines.push(`  N${i} --> N${i + 1}`);
  }
  if (type === 'cycle' && nodes.length >= 2) {
    lines.push(`  N${nodes.length - 1} -.-> N0`);
  }
  return lines.join('\n');
}

function readThemePalette(isDark) {
  if (typeof window === 'undefined' || !document?.documentElement) {
    return isDark
      ? {
          bgCard: '#232220',
          bgElevated: '#2B2926',
          textPrimary: '#ECEAE4',
          textSecondary: '#A8A49B',
          accent: '#D97757',
          borderStrong: '#44413B',
        }
      : {
          bgCard: '#FFFFFF',
          bgElevated: '#F4F3EE',
          textPrimary: '#191918',
          textSecondary: '#57554F',
          accent: '#C2410C',
          borderStrong: '#D6D2C7',
        };
  }
  const cs = getComputedStyle(document.documentElement);
  const pick = (v, fb) => (cs.getPropertyValue(v) || '').trim() || fb;
  return {
    bgCard: pick('--bg-card', isDark ? '#232220' : '#FFFFFF'),
    bgElevated: pick('--bg-elevated', isDark ? '#2B2926' : '#F4F3EE'),
    textPrimary: pick('--text-primary', isDark ? '#ECEAE4' : '#191918'),
    textSecondary: pick('--text-secondary', isDark ? '#A8A49B' : '#57554F'),
    accent: pick('--accent', isDark ? '#D97757' : '#C2410C'),
    borderStrong: pick('--border-strong', isDark ? '#44413B' : '#D6D2C7'),
  };
}

let mermaidModulePromise = null;
function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid').then((m) => m.default || m);
  }
  return mermaidModulePromise;
}

export default function ConceptDiagram({ diagram }) {
  const { theme, studyMood } = useApp();
  const reactId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState('diagram'); // 'diagram' | 'steps'
  const [zoom, setZoom] = useState(1);
  const [svgMarkup, setSvgMarkup] = useState('');
  const [renderFailed, setRenderFailed] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const nodes = useMemo(() => {
    if (!diagram || !Array.isArray(diagram.nodes)) return [];
    return diagram.nodes
      .filter((n) => n && typeof n.label === 'string' && n.label.trim())
      .slice(0, 6);
  }, [diagram]);

  const rawType = String(diagram?.type || 'flow').toLowerCase();
  const type =
    rawType === 'cycle' || rawType === 'hierarchy' || rawType === 'mermaid' ? rawType : 'flow';
  const title = (diagram?.title || 'Visual Concept Map').trim();
  const rootLabel = (diagram?.root || title).trim();

  const mermaidCode = useMemo(() => {
    const direct = typeof diagram?.mermaid === 'string' ? diagram.mermaid.trim() : '';
    if (direct.length >= 12) return direct;
    if (nodes.length >= 2) return buildFallbackMermaidFromNodes(nodes, type, rootLabel);
    return '';
  }, [diagram?.mermaid, nodes, type, rootLabel]);

  useEffect(() => {
    if (!mermaidCode || collapsed || viewMode !== 'diagram') return undefined;

    let cancelled = false;
    setRenderFailed(false);

    async function renderDiagram() {
      try {
        const mermaid = await loadMermaid();
        if (cancelled) return;
        const isDark = theme === 'dark';
        const p = readThemePalette(isDark);

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: 'Inter, system-ui, sans-serif',
          flowchart: { curve: 'basis', padding: 14, useMaxWidth: true, htmlLabels: true },
          themeVariables: {
            darkMode: isDark,
            background: 'transparent',
            primaryColor: p.bgCard,
            primaryTextColor: p.textPrimary,
            primaryBorderColor: p.accent,
            secondaryColor: p.bgElevated,
            secondaryTextColor: p.textPrimary,
            secondaryBorderColor: p.borderStrong,
            tertiaryColor: p.bgElevated,
            tertiaryTextColor: p.textPrimary,
            lineColor: p.accent,
            textColor: p.textPrimary,
            mainBkg: p.bgCard,
            nodeBorder: p.accent,
            clusterBkg: p.bgElevated,
            clusterBorder: p.borderStrong,
            edgeLabelBackground: p.bgCard,
            fontSize: '13px',
          },
        });

        const safeId = `saarthi-mmd-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}`;
        const { svg } = await mermaid.render(safeId, mermaidCode);
        if (!cancelled) {
          setSvgMarkup(svg);
          setRenderFailed(false);
        }
      } catch {
        if (!cancelled) {
          setSvgMarkup('');
          setRenderFailed(true);
        }
      }
    }

    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [mermaidCode, theme, studyMood, collapsed, viewMode, reactId]);

  if (!diagram || (!mermaidCode && nodes.length < 2)) return null;

  const badgeLabel = mermaidCode
    ? detectMermaidLabel(mermaidCode, type)
    : TYPE_LABELS[type] || 'Flowchart';
  const showMermaidSvg = viewMode === 'diagram' && Boolean(svgMarkup) && !renderFailed;
  const hasStepsFallback = nodes.length >= 2;

  async function handleCopy() {
    let payload = mermaidCode;
    if (viewMode === 'steps' && hasStepsFallback) {
      const connector = type === 'hierarchy' ? '\n  ├─ ' : ' → ';
      payload =
        type === 'hierarchy'
          ? [
              rootLabel,
              ...nodes.map((n) => `  ├─ ${n.label}${n.detail ? ` (${n.detail})` : ''}`),
            ].join('\n')
          : `${title}\n${nodes
              .map((n, i) => `${i + 1}. ${n.label}${n.detail ? ` [${n.detail}]` : ''}`)
              .join(connector)}${type === 'cycle' ? ` → (Loops to ${nodes[0].label})` : ''}`;
    }

    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      // Ignore clipboard restriction
    }
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1600);
  }

  function handleDownloadSvg() {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'diagram'}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55">
      {/* Diagram Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/75 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span className="truncate font-serif text-[14.5px] font-medium text-[var(--text-primary)]">
            {title}
          </span>
          <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
            {badgeLabel}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {hasStepsFallback && mermaidCode && !renderFailed && (
            <div className="mr-1 inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewMode === 'diagram'
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Diagram
              </button>
              <button
                type="button"
                onClick={() => setViewMode('steps')}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewMode === 'steps'
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Steps
              </button>
            </div>
          )}

          {showMermaidSvg && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
                title="Zoom out"
                aria-label="Zoom out diagram"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.15).toFixed(2))))}
                title="Zoom in"
                aria-label="Zoom in diagram"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                title="Download SVG diagram"
                aria-label="Download SVG diagram"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleCopy}
            title={copied ? 'Copied' : 'Copy diagram'}
            className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                <span className="text-[var(--success)]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span className="hidden sm:inline">Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand visual diagram' : 'Collapse visual diagram'}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Diagram Body */}
      {!collapsed && (
        <div className="p-4">
          {showMermaidSvg ? (
            <div className="overflow-x-auto rounded-lg bg-[var(--bg-card)]/60 p-3">
              <div
                className="flex min-h-[120px] items-center justify-center transition-transform duration-150 [&_svg]:h-auto [&_svg]:max-w-full"
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top center',
                }}
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            </div>
          ) : hasStepsFallback ? (
            type === 'hierarchy' ? (
              <div className="flex flex-col items-center">
                <div className="rounded-xl border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-4 py-2 text-center shadow-sm">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
                    Core Concept
                  </p>
                  <p className="mt-0.5 font-serif text-[14.5px] font-semibold text-[var(--text-primary)]">
                    {rootLabel}
                  </p>
                </div>

                <div className="h-4 w-[1.5px] bg-[var(--border-strong)]" />
                <div className="hidden h-[1.5px] w-3/4 bg-[var(--border-strong)] sm:block" />

                <div
                  className={`mt-2 grid w-full grid-cols-1 gap-2.5 sm:mt-3 ${
                    nodes.length === 2
                      ? 'sm:grid-cols-2'
                      : nodes.length === 3
                      ? 'sm:grid-cols-3'
                      : 'sm:grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  {nodes.map((node, idx) => (
                    <div
                      key={`${node.label}-${idx}`}
                      className={`rounded-xl border p-3 transition-colors ${
                        node.highlight
                          ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono text-[10px] font-semibold ${
                            node.highlight ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <p className="text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                          {node.label}
                        </p>
                      </div>
                      {node.detail && (
                        <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                          {node.detail}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  {nodes.map((node, idx) => (
                    <div
                      key={`${node.label}-${idx}`}
                      className="flex flex-col items-center gap-2 sm:flex-row"
                    >
                      <div
                        className={`w-full rounded-xl border px-3.5 py-2.5 sm:w-auto sm:min-w-[140px] sm:max-w-[210px] ${
                          node.highlight
                            ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-semibold ${
                              node.highlight
                                ? 'bg-[var(--accent)] text-white'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <p className="text-[12.5px] font-semibold leading-snug text-[var(--text-primary)]">
                            {node.label}
                          </p>
                        </div>
                        {node.detail && (
                          <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                            {node.detail}
                          </p>
                        )}
                      </div>

                      {idx < nodes.length - 1 && (
                        <>
                          <ArrowRight className="hidden h-4 w-4 shrink-0 text-[var(--accent)]/75 sm:block" />
                          <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]/75 sm:hidden" />
                        </>
                      )}
                    </div>
                  ))}
                </div>

                {type === 'cycle' && (
                  <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--accent)]/40 bg-[var(--accent-soft)]/60 px-3 py-1.5 text-[11.5px] font-medium text-[var(--accent)]">
                    <RotateCw className="h-3 w-3 shrink-0" />
                    <span>Closed cycle — loops back to Step 1 ({nodes[0].label})</span>
                  </div>
                )}
              </div>
            )
          ) : (
            <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 font-mono text-[11.5px] text-[var(--text-secondary)]">
              {mermaidCode}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
