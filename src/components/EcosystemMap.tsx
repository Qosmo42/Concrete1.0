import { memo, useState } from 'react';
import {
  ECOSYSTEM_LINKS,
  ECOSYSTEM_NODES,
  formatTimecode,
  type ChapterId,
} from '../film/chapters';

interface EcosystemMapProps {
  activeChapterId: ChapterId;
  onJumpToTime: (time: number) => void;
  onOpenChapter?: (id: ChapterId) => void;
}

export const EcosystemMap = memo(function EcosystemMap({
  activeChapterId,
  onJumpToTime,
  onOpenChapter,
}: EcosystemMapProps) {
  const [hoveredId, setHoveredId] = useState<ChapterId | null>(null);
  const focusId = hoveredId ?? (activeChapterId === 'finale' ? 'ai' : activeChapterId);

  const nodeMap = new Map(ECOSYSTEM_NODES.map((n) => [n.id, n]));
  const focusedNode = nodeMap.get(focusId) ?? ECOSYSTEM_NODES[0];

  const connectedLinks = ECOSYSTEM_LINKS.filter(
    (l) => l.from === focusId || l.to === focusId
  );

  return (
    <section
      id="ecosystem"
      className="border-t border-white/8 bg-[#07080B]"
    >
      <div className="mx-auto max-w-[1380px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
              Interconnected Architecture · 1996 – 2026
            </p>
            <h2 className="mt-2 font-serif text-3xl font-light tracking-tight text-[#F5F5F7] text-balance sm:text-4xl">
              How every project shaped the next
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#A1A1AA] md:text-right">
            Hover any era to trace how breakthroughs carried forward, or select
            a node to jump straight to that scene.
          </p>
        </div>

        {/* Interactive SVG Constellation */}
        <div className="overflow-x-auto rounded-2xl bg-[#0B0C11] p-4 ring-1 ring-white/8 sm:p-6">
          <div className="min-w-[980px]">
            <svg
              viewBox="0 0 1000 380"
              className="h-auto w-full"
              role="img"
              aria-label="Interactive network diagram showing how Google products connect from Origin in 1996 to Multimodal AI in 2026"
            >
              {/* Connection Bezier Arcs */}
              {ECOSYSTEM_LINKS.map((link) => {
                const a = nodeMap.get(link.from);
                const b = nodeMap.get(link.to);
                if (!a || !b) return null;

                const x1 = a.x * 10;
                const y1 = a.y * 3.6;
                const x2 = b.x * 10;
                const y2 = b.y * 3.6;
                const mx = (x1 + x2) / 2;
                const curve = (y2 - y1) * 0.14;

                const isHighlighted =
                  link.from === focusId || link.to === focusId;

                return (
                  <path
                    key={`${link.from}-${link.to}`}
                    d={`M ${x1} ${y1} Q ${mx} ${y1 + curve} ${x2} ${y2}`}
                    fill="none"
                    stroke={isHighlighted ? a.accent : 'rgba(255,255,255,0.12)'}
                    strokeWidth={isHighlighted ? 2.2 : 1.1}
                    strokeOpacity={isHighlighted ? 0.92 : 0.65}
                    className="transition-all duration-200"
                  />
                );
              })}

              {/* Nodes */}
              {ECOSYSTEM_NODES.map((node) => {
                const cx = node.x * 10;
                const cy = node.y * 3.6;
                const isFocus = node.id === focusId;
                const isLinked = ECOSYSTEM_LINKS.some(
                  (l) =>
                    (l.from === focusId && l.to === node.id) ||
                    (l.to === focusId && l.from === node.id)
                );
                const dimmed = !isFocus && !isLinked;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${cx}, ${cy})`}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onJumpToTime(node.seekTime)}
                    className="cursor-pointer transition-opacity duration-200"
                    style={{ opacity: dimmed ? 0.35 : 1 }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label} (${node.year}) — jump to ${formatTimecode(node.seekTime)}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onJumpToTime(node.seekTime);
                      }
                    }}
                  >
                    {isFocus && (
                      <circle
                        r={26}
                        fill={node.accent}
                        fillOpacity={0.14}
                        stroke={node.accent}
                        strokeOpacity={0.5}
                        strokeWidth={1.2}
                      />
                    )}
                    <circle
                      r={isFocus ? 10 : 7.5}
                      fill={isFocus ? node.accent : '#0B0C11'}
                      stroke={node.accent}
                      strokeWidth={2}
                    />
                    <text
                      y={-17}
                      textAnchor="middle"
                      fill="#F5F5F7"
                      fontSize={isFocus ? '12.5' : '11'}
                      fontWeight={isFocus ? '600' : '500'}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {node.label}
                    </text>
                    <text
                      y={22}
                      textAnchor="middle"
                      fill="#71717A"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.year}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Quiet live connection inspector bar */}
          <div className="mt-4 flex flex-col gap-3 border-t border-white/8 pt-4 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-xs text-[#A1A1AA]">
                <span className="font-mono tabular-nums" style={{ color: focusedNode.accent }}>
                  {focusedNode.year}
                </span>
                <span className="mx-2 text-white/25">·</span>
                <span className="font-medium text-[#F5F5F7]">{focusedNode.label}</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#A1A1AA]">
                {connectedLinks.map((link) => {
                  const otherId = link.from === focusId ? link.to : link.from;
                  const other = nodeMap.get(otherId);
                  if (!other) return null;
                  const dir = link.from === focusId ? '→' : '←';
                  return (
                    <button
                      key={`${link.from}-${link.to}`}
                      type="button"
                      onClick={() => onJumpToTime(other.seekTime)}
                      className="text-left transition-colors hover:text-[#F5F5F7]"
                    >
                      <span className="font-medium text-[#D4D4D8]">
                        {dir} {other.label}
                      </span>
                      <span className="ml-1.5 text-[#71717A]">{link.reason}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-5">
              {onOpenChapter && (
                <button
                  type="button"
                  onClick={() => onOpenChapter(focusedNode.id)}
                  className="w-fit whitespace-nowrap shrink-0 text-xs font-medium text-[#D4D4D8] transition-colors hover:text-white"
                >
                  Read Story
                </button>
              )}
              <button
                type="button"
                onClick={() => onJumpToTime(focusedNode.seekTime)}
                className="w-fit whitespace-nowrap shrink-0 font-mono text-xs tabular-nums text-[#93C5FD] transition-colors hover:text-white"
              >
                Jump to {formatTimecode(focusedNode.seekTime)} →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
