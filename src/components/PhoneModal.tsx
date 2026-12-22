import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, LocateFixed, Map as MapIcon, MessageCircle, Minus, Plus, Sparkles, X } from 'lucide-react';
import { CONTACT_INDEX, REPLIES } from '../data/phone';
import { fearLabel, trustLabel } from '../game/reputation';
import { getDistrictAt } from '../data/districts';
import type { HudSnapshot, PlayerProgression } from '../types/game';

export interface MapData {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  buildings: { x: number; z: number; w: number; d: number }[];
  roads: { x: number; z: number; w: number; d: number }[];
  doors: { x: number; z: number; name: string; full: string }[];
  people: { x: number; z: number; name: string; main: boolean }[];
  objective: { x: number; z: number } | null;
  landmarks: { x: number; z: number; name: string }[];
  crimes: { x: number; z: number; color: string; tracked: boolean }[];
}

type App = 'home' | 'messages' | 'thread' | 'map';

interface PhoneModalProps {
  progression: PlayerProgression;
  hud: HudSnapshot;
  mapData: MapData | null;
  startApp?: App;
  onOpenThread: (contactId: string) => void;
  onReply: (contactId: string, optionIndex: number) => void;
  onOpenMissions: () => void;
  onOpenPowers: () => void;
  onClose: () => void;
}

const Avatar: React.FC<{ id: string; size?: number }> = ({ id, size = 40 }) => {
  const c = CONTACT_INDEX[id];
  const initials = (c?.name ?? '?').replace(/^(Dr\.|Capt\.)\s*/, '').split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-display font-bold text-white"
      style={{ width: size, height: size, background: c?.color ?? '#64748b', fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  );
};

export const PhoneModal: React.FC<PhoneModalProps> = ({
  progression,
  hud,
  mapData,
  startApp = 'home',
  onOpenThread,
  onReply,
  onOpenMissions,
  onOpenPowers,
  onClose,
}) => {
  const [app, setApp] = useState<App>(startApp);
  const [contact, setContact] = useState<string | null>(null);
  const threads = progression.phone?.threads ?? [];
  const unread = threads.reduce((n, t) => n + t.unread, 0);
  const thread = threads.find((t) => t.contactId === contact) ?? null;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 1e6 });
  }, [thread?.messages.length, app]);

  const openThread = (id: string) => {
    setContact(id);
    setApp('thread');
    onOpenThread(id);
  };

  const back = () => setApp(app === 'thread' ? 'messages' : 'home');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2" onClick={onClose}>
      <div
        className="relative flex h-[min(92dvh,720px)] w-[min(94vw,380px)] flex-col overflow-hidden rounded-[2rem] border-4 border-slate-800 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* status bar */}
        <div className="flex shrink-0 items-center justify-between bg-slate-900 px-4 py-1.5 text-[11px] text-slate-300">
          <span className="font-mono-num">{hud.clock}</span>
          <span className="font-display font-bold tracking-wide text-slate-100">{progression.heroProfile.name}’s phone</span>
          <button type="button" aria-label="Close phone" onClick={onClose} className="rounded-full p-1 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        {app !== 'home' && (
          <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-slate-900/80 px-2 py-2">
            <button type="button" onClick={back} className="flex items-center rounded-lg px-1.5 py-1 text-sky-300 hover:bg-white/10">
              <ChevronLeft className="h-5 w-5" />
              <span className="text-sm">{app === 'thread' ? 'Messages' : 'Home'}</span>
            </button>
            {app === 'thread' && contact && (
              <div className="flex min-w-0 items-center gap-2">
                <Avatar id={contact} size={28} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{CONTACT_INDEX[contact]?.name}</div>
                  <div className="truncate text-[10px] text-slate-400">{CONTACT_INDEX[contact]?.role}</div>
                </div>
              </div>
            )}
            {app === 'messages' && <span className="font-display text-base font-bold text-white">Messages</span>}
            {app === 'map' && <span className="font-display text-base font-bold text-white">Map</span>}
          </div>
        )}

        {/* HOME */}
        {app === 'home' && (
          <div className="flex flex-1 flex-col overflow-y-auto bg-gradient-to-b from-indigo-900 via-slate-900 to-slate-950 p-5 [@media(max-height:480px)]:p-3">
            <div className="mb-6 text-center [@media(max-height:480px)]:mb-2">
              <div className="font-display text-4xl font-bold text-white [@media(max-height:480px)]:text-xl">{hud.place ? hud.place.name : hud.currentDistrict.name}</div>
              <div className="text-xs text-slate-300">{hud.activeQuest ? `Now: ${hud.activeQuest.stepTitle}` : 'No active job'}</div>
            </div>
            <div className="mb-4 grid grid-cols-3 gap-4 [@media(max-height:480px)]:mb-2 [@media(max-height:480px)]:grid-cols-4 [@media(max-height:480px)]:gap-2">
              <AppIcon label="Messages" color="#22c55e" badge={unread} onClick={() => setApp('messages')} icon={<MessageCircle className="h-7 w-7" />} />
              <AppIcon label="Map" color="#0ea5e9" onClick={() => setApp('map')} icon={<MapIcon className="h-7 w-7" />} />
              <AppIcon label="Story" color="#f59e0b" onClick={onOpenMissions} icon={<BookOpen className="h-7 w-7" />} />
              {progression.prologueDone && (
                <AppIcon label="Powers" color="#a855f7" onClick={onOpenPowers} icon={<Sparkles className="h-7 w-7" />} />
              )}
            </div>
            {progression.prologueDone && <Reputation trust={progression.trust ?? 50} fear={progression.fear ?? 10} />}
          </div>
        )}

        {/* MESSAGES LIST */}
        {app === 'messages' && (
          <div className="flex-1 overflow-y-auto">
            {threads.length === 0 && <p className="p-6 text-center text-sm text-slate-400">No messages yet.</p>}
            {threads.map((t) => {
              const last = t.messages[t.messages.length - 1];
              const c = CONTACT_INDEX[t.contactId];
              return (
                <button
                  key={t.contactId}
                  type="button"
                  onClick={() => openThread(t.contactId)}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-3 py-3 text-left hover:bg-white/5"
                >
                  <Avatar id={t.contactId} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${t.unread ? 'font-bold text-white' : 'text-slate-200'}`}>{c?.name ?? t.contactId}</span>
                      {t.pendingReply && <span className="shrink-0 rounded bg-amber-400/20 px-1.5 text-[10px] font-bold text-amber-300">Reply</span>}
                    </div>
                    <div className={`truncate text-xs ${t.unread ? 'text-slate-200' : 'text-slate-400'}`}>
                      {last ? (last.from === 'me' ? 'You: ' : '') + last.text : ''}
                    </div>
                  </div>
                  {t.unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-green-500 px-1.5 text-[11px] font-bold text-white">
                      {t.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* THREAD */}
        {app === 'thread' && thread && (
          <>
            <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto bg-slate-900 p-3">
              {thread.messages.map((m, i) => (
                <div key={i} className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-snug ${
                      m.from === 'me' ? 'rounded-br-sm bg-sky-500 text-white' : 'rounded-bl-sm bg-slate-700 text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
            </div>
            {thread.pendingReply && REPLIES[thread.pendingReply] && (
              <div className="shrink-0 space-y-1.5 border-t border-white/10 bg-slate-950 p-2">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Reply</div>
                {REPLIES[thread.pendingReply].options.map((o, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onReply(thread.contactId, i)}
                    className="w-full rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-left text-sm font-semibold text-sky-100 active:scale-[0.98]"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* MAP */}
        {app === 'map' && <CityMap data={mapData} hud={hud} />}
      </div>
    </div>
  );
};

const AppIcon: React.FC<{ label: string; color: string; icon: React.ReactNode; badge?: number; onClick: () => void }> = ({
  label,
  color,
  icon,
  badge,
  onClick,
}) => (
  <button type="button" onClick={onClick} className="flex flex-col items-center gap-1.5 active:scale-95">
    <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl text-white shadow-lg [@media(max-height:480px)]:h-12 [@media(max-height:480px)]:w-12" style={{ background: color }}>
      {icon}
      {!!badge && (
        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold">
          {badge}
        </span>
      )}
    </span>
    <span className="text-xs font-semibold text-slate-100">{label}</span>
  </button>
);

// ---------------------------------------------------------------------------
// Map app: top-down city with districts, buildings, doors, people and you
// ---------------------------------------------------------------------------

const CityMap: React.FC<{ data: MapData | null; hud: HudSnapshot }> = ({ data, hud }) => {
  const [zoom, setZoom] = useState(1.6);
  const [center, setCenter] = useState<{ x: number; z: number } | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cz: number } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const player = hud.place && data ? data.doors.find((d) => d.full === hud.place!.name) ?? hud.playerPos : hud.playerPos;
  const c = center ?? { x: player.x, z: player.z };

  const { cells, labels } = useMemo(() => {
    if (!data) return { cells: [], labels: [] };
    const out: { x: number; z: number; color: string; kind: 'sea' | 'park' | 'land' }[] = [];
    const sums = new Map<string, { x: number; z: number; n: number; name: string; lv: string; color: string }>();
    const step = 12;
    for (let x = data.minX; x < data.maxX; x += step) {
      for (let z = data.minZ; z < data.maxZ; z += step) {
        if (z + step / 2 > 66) {
          out.push({ x, z, color: '#0b3b5c', kind: 'sea' });
          continue;
        }
        const d = getDistrictAt(x + step / 2, z + step / 2);
        out.push({ x, z, color: d.id === 'meridian_green' ? '#166534' : d.accentHex, kind: d.id === 'meridian_green' ? 'park' : 'land' });
        const acc = sums.get(d.id) ?? { x: 0, z: 0, n: 0, name: d.name, lv: `Lv ${d.minLevel}–${d.maxLevel}`, color: d.accentHex };
        acc.x += x + step / 2;
        acc.z += z + step / 2;
        acc.n++;
        sums.set(d.id, acc);
      }
    }
    const labels = [...sums.values()].map((a) => ({ x: a.x / a.n, z: a.z / a.n, name: a.name, lv: a.lv, color: a.color }));
    return { cells: out, labels };
  }, [data]);

  if (!data) return <div className="flex-1 p-6 text-center text-sm text-slate-400">Map loading…</div>;

  const spanW = 150 / zoom;
  const spanH = 220 / zoom;
  const vb = `${c.x - spanW / 2} ${c.z - spanH / 2} ${spanW} ${spanH}`;
  const s = 1 / zoom; // marker scale

  const onDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cz: c.z };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const k = spanW / r.width;
    setCenter({ x: drag.current.cx - (e.clientX - drag.current.x) * k, z: drag.current.cz - (e.clientY - drag.current.y) * k });
  };
  const onUp = () => (drag.current = null);

  const heading = hud.playerYaw;

  return (
    <div className="relative flex-1 overflow-hidden bg-slate-800" ref={boxRef}>
      <svg
        viewBox={vb}
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full touch-none select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <pattern id="waves" width="10" height="6" patternUnits="userSpaceOnUse">
            <path d="M0 3 Q2.5 1 5 3 T10 3" fill="none" stroke="#38bdf8" strokeOpacity={0.25} strokeWidth={0.5} />
          </pattern>
        </defs>
        <rect x={data.minX - 400} y={data.minZ - 400} width={data.maxX - data.minX + 800} height={data.maxZ - data.minZ + 800} fill="#1f2937" />
        {cells.map((cell, i) => (
          <rect key={i} x={cell.x} y={cell.z} width={12.4} height={12.4} fill={cell.color} opacity={cell.kind === 'land' ? 0.22 : cell.kind === 'park' ? 0.85 : 1} />
        ))}
        <rect x={data.minX - 400} y={66} width={data.maxX - data.minX + 800} height={400} fill="url(#waves)" />
        {data.roads.map((r, i) => (
          <rect key={`r${i}`} x={r.x - r.w / 2} y={r.z - r.d / 2} width={r.w} height={r.d} fill="#334155" />
        ))}
        {data.roads.map((r, i) =>
          r.w > r.d ? (
            <line key={`rl${i}`} x1={r.x - r.w / 2} y1={r.z} x2={r.x + r.w / 2} y2={r.z} stroke="#facc15" strokeOpacity={0.45} strokeWidth={0.35} strokeDasharray="2 2" />
          ) : (
            <line key={`rl${i}`} x1={r.x} y1={r.z - r.d / 2} x2={r.x} y2={r.z + r.d / 2} stroke="#facc15" strokeOpacity={0.45} strokeWidth={0.35} strokeDasharray="2 2" />
          ),
        )}
        {data.buildings.map((b, i) => (
          <rect key={`bs${i}`} x={b.x - b.w / 2 + 0.9} y={b.z - b.d / 2 + 0.9} width={b.w} height={b.d} fill="#020617" opacity={0.45} />
        ))}
        {data.buildings.map((b, i) => (
          <rect key={`b${i}`} x={b.x - b.w / 2} y={b.z - b.d / 2} width={b.w} height={b.d} rx={0.6} fill="#e2e8f0" stroke="#475569" strokeWidth={0.3} />
        ))}
        {labels.map((l, i) => (
          <g key={`dl${i}`} transform={`translate(${l.x} ${l.z + 16}) scale(${s})`} pointerEvents="none" opacity={0.7}>
            <text textAnchor="middle" fontSize={6} fontWeight={800} fill={l.color} stroke="#0f172a" strokeWidth={1.8} paintOrder="stroke" letterSpacing={0.6}>
              {l.name.toUpperCase()}
            </text>
            <text y={7} textAnchor="middle" fontSize={4.6} fontWeight={700} fill="#e2e8f0" stroke="#0f172a" strokeWidth={1.4} paintOrder="stroke">
              {l.lv}
            </text>
          </g>
        ))}
        {data.doors.map((d, i) => (
          <g key={`d${i}`} transform={`translate(${d.x} ${d.z}) scale(${s})`}>
            <rect x={-3} y={-3} width={6} height={6} rx={1.5} fill="#facc15" stroke="#0f172a" strokeWidth={0.8} />
            <text y={-5} textAnchor="middle" fontSize={5} fontWeight={700} fill="#fff" stroke="#0f172a" strokeWidth={1.4} paintOrder="stroke">
              {d.name}
            </text>
          </g>
        ))}
        {data.landmarks.map((l, i) => (
          <g key={`l${i}`} transform={`translate(${l.x} ${l.z}) scale(${s})`}>
            <path d="M0 -6 L5 4 L-5 4 Z" fill="#a78bfa" stroke="#0f172a" strokeWidth={0.8} />
            <text y={-8} textAnchor="middle" fontSize={5} fontWeight={700} fill="#ede9fe" stroke="#0f172a" strokeWidth={1.4} paintOrder="stroke">
              {l.name}
            </text>
          </g>
        ))}
        {data.crimes.map((c, i) => (
          <g key={`c${i}`} transform={`translate(${c.x} ${c.z}) scale(${s})`}>
            {c.tracked && <circle r={8} fill="none" stroke={c.color} strokeWidth={1.4} />}
            <circle r={3.6} fill={c.color} stroke="#0f172a" strokeWidth={0.8} />
            <text y={1.8} textAnchor="middle" fontSize={5} fontWeight={900} fill="#0f172a">!</text>
          </g>
        ))}
        {data.people.map((p, i) => (
          <g key={`p${i}`} transform={`translate(${p.x} ${p.z}) scale(${s})`}>
            <circle r={3} fill={p.main ? '#f59e0b' : '#38bdf8'} stroke="#0f172a" strokeWidth={0.8} />
            <text y={8.5} textAnchor="middle" fontSize={4.6} fontWeight={700} fill="#fff" stroke="#0f172a" strokeWidth={1.3} paintOrder="stroke">
              {p.name}
            </text>
          </g>
        ))}
        {data.objective && (
          <g transform={`translate(${data.objective.x} ${data.objective.z}) scale(${s})`}>
            <circle r={6} fill="none" stroke="#facc15" strokeWidth={1.6} />
            <circle r={2} fill="#facc15" />
          </g>
        )}
        <g transform={`translate(${player.x} ${player.z}) scale(${s}) rotate(${(-heading * 180) / Math.PI + 180})`}>
          <circle r={5.5} fill="#0ea5e9" opacity={0.3} />
          <path d="M0 -5 L3.6 3.6 L0 1.8 L-3.6 3.6 Z" fill="#fff" stroke="#0369a1" strokeWidth={0.8} />
        </g>
      </svg>
      <div className="absolute right-2 top-2 flex flex-col gap-1.5">
        <MapBtn onClick={() => setZoom((z) => Math.min(5, z * 1.4))} label="Zoom in"><Plus className="h-4 w-4" /></MapBtn>
        <MapBtn onClick={() => setZoom((z) => Math.max(0.45, z / 1.4))} label="Zoom out"><Minus className="h-4 w-4" /></MapBtn>
        <MapBtn onClick={() => setCenter(null)} label="Center on me"><LocateFixed className="h-4 w-4" /></MapBtn>
      </div>
      <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-[10px] text-slate-200">
        <span>⬤ <span className="text-sky-300">You</span></span>
        <span><span className="text-yellow-300">◎</span> Goal</span>
        <span><span className="text-yellow-300">■</span> Door</span>
        <span><span className="text-amber-400">●</span> Story</span>
        <span><span className="text-red-400">●</span> Crime</span>
        <span><span className="text-violet-400">▲</span> Landmark</span>
      </div>
    </div>
  );
};

/** Trust (people) and Fear (criminals): what the city thinks of you. */
const Reputation: React.FC<{ trust: number; fear: number }> = ({ trust, fear }) => (
  <div className="mt-auto shrink-0 rounded-2xl bg-white/5 p-3 pt-2.5">
    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Your reputation</div>
    <RepBar label="Trust" sub="what people think" value={trust} word={trustLabel(trust)} color="#34d399" />
    <RepBar label="Fear" sub="what criminals think" value={fear} word={fearLabel(fear)} color="#fb7185" />
  </div>
);

const RepBar: React.FC<{ label: string; sub: string; value: number; word: string; color: string }> = ({ label, sub, value, word, color }) => (
  <div className="mb-1.5 last:mb-0">
    <div className="flex items-baseline justify-between text-xs">
      <span className="font-bold text-white">
        {label} <span className="font-normal text-slate-400">· {sub}</span>
      </span>
      <span className="font-bold" style={{ color }}>
        {word}
      </span>
    </div>
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700">
      <div className="h-full rounded-full" style={{ width: `${value}%`, background: color }} />
    </div>
  </div>
);

const MapBtn: React.FC<{ onClick: () => void; label: string; children: React.ReactNode }> = ({ onClick, label, children }) => (
  <button type="button" aria-label={label} onClick={onClick} className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-950/85 text-white shadow active:scale-95">
    {children}
  </button>
);
