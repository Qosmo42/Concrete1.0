import React, { useMemo, useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import { HYBRIDS, NODE_INDEX, NodeDef, RANK_COST, STRAINS, StrainId, TOME_INDEX, TOMES, TomeId } from '../data/tomes';
import {
  compileKit,
  equip,
  hybridState,
  HYBRID_COST,
  learnHybrid,
  learnNode,
  learnTome,
  LOADOUT_SIZE,
  MAX_TOMES,
  nextUnlockHint,
  nodeState,
  openSlots,
  respec,
  respecCost,
  Result,
  slotRequirementText,
  tomeStatus,
} from '../game/powerSystem';
import { PlayerProgression } from '../types/game';

interface PowersModalProps {
  progression: PlayerProgression;
  /** True when no mission or crime is running (respec allowed) */
  safe: boolean;
  onAction: (action: (prev: PlayerProgression) => Result) => void;
  onClose: () => void;
}

type Tab = { kind: 'tome'; id: TomeId } | { kind: 'library' } | { kind: 'loadout' } | { kind: 'combos' };
type Sel = { kind: 'node'; id: string } | { kind: 'tome'; id: TomeId } | { kind: 'hybrid'; id: string } | null;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const KIND_LABEL = { active: 'New power', passive: 'Passive', upgrade: 'Upgrade' } as const;
const SLOT_KEYS = ['E', 'Q', 'C', 'R'];

export const PowersModal: React.FC<PowersModalProps> = ({ progression, safe, onAction, onClose }) => {
  const p = progression.powers;
  const [tab, setTab] = useState<Tab>(p.tomes[0] ? { kind: 'tome', id: p.tomes[0] } : { kind: 'library' });
  const [sel, setSel] = useState<Sel>(null);
  const [confirm, setConfirm] = useState<null | { title: string; text: string; run: () => void }>(null);
  const [strainFilter, setStrainFilter] = useState<StrainId | 'all'>('all');
  const [pickSlot, setPickSlot] = useState<number | null>(null);

  const kit = useMemo(() => compileKit(progression), [progression]);
  const slots = openSlots(progression);
  const visibleHybrids = HYBRIDS.filter((h) => hybridState(progression, h.id).state !== 'hidden');

  const nodeButton = (node: NodeDef, color: string) => {
    const info = NODE_INDEX[node.id];
    const st = nodeState(progression, node.id);
    const selected = sel?.kind === 'node' && sel.id === node.id;
    const learned = st.state === 'learned';
    const open = st.state === 'available';
    return (
      <button
        key={node.id}
        type="button"
        onClick={() => setSel({ kind: 'node', id: node.id })}
        className={`flex w-full items-center gap-2 rounded-lg border-2 px-2.5 py-2 text-left ${
          selected ? 'bg-white/10' : learned ? 'bg-white/5' : 'bg-slate-900/70'
        } ${learned ? '' : open ? 'border-dashed' : 'border-white/10 opacity-70'}`}
        style={learned || open || selected ? { borderColor: color } : undefined}
      >
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center text-[11px] font-bold ${info.rank === 5 ? 'rotate-45 rounded-sm' : 'rounded-full'}`}
          style={{ background: learned ? color : 'transparent', border: `2px solid ${color}`, color: learned ? '#0b111e' : color }}
        >
          <span className={info.rank === 5 ? '-rotate-45' : ''}>{learned ? <Check className="h-3.5 w-3.5" /> : open ? ROMAN[info.rank] : <Lock className="h-3 w-3" />}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-white">{node.name}</span>
          <span className="block truncate text-[11px] text-slate-400">
            {learned ? KIND_LABEL[node.kind] : open ? `${RANK_COST[info.rank]} pt · ${KIND_LABEL[node.kind]}` : st.reason}
          </span>
        </span>
      </button>
    );
  };

  const renderTome = (id: TomeId) => {
    const t = TOME_INDEX[id];
    if (!t.foundation || !t.branches) return null;
    return (
      <div className="space-y-3">
        <div className="text-xs text-slate-400">{t.blurb}</div>
        {nodeButton(t.foundation, t.color)}
        <div className="grid gap-3 sm:grid-cols-3">
          {t.branches.map((b) => (
            <div key={b.id} className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: t.color }}>
                {b.name} {b.role !== b.name && <span className="text-slate-500">· {b.role}</span>}
              </div>
              {b.nodes.map((n) => nodeButton(n, t.color))}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderLibrary = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: MAX_TOMES }, (_, i) => {
          const tid = p.tomes[i];
          const t = tid ? TOME_INDEX[tid] : null;
          return (
            <div key={i} className="rounded-xl border border-white/15 bg-slate-900/70 p-2 text-center">
              <div className="text-[10px] font-bold uppercase text-slate-500">Slot {i + 1}</div>
              {t ? (
                <div className="font-semibold" style={{ color: t.color }}>
                  {t.icon} {t.name}
                </div>
              ) : i < slots ? (
                <div className="text-sm font-semibold text-emerald-300">Open!</div>
              ) : (
                <div className="text-[11px] text-slate-400">{slotRequirementText(i)}</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {(['all', ...STRAINS.map((s) => s.id)] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setStrainFilter(f)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${strainFilter === f ? 'border-white bg-white/15 text-white' : 'border-white/15 text-slate-400'}`}
          >
            {f === 'all' ? 'All' : STRAINS.find((s) => s.id === f)!.name}
          </button>
        ))}
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {TOMES.filter((t) => strainFilter === 'all' || t.strain === strainFilter).map((t) => {
          const st = tomeStatus(progression, t.id);
          const badge =
            st.status === 'learned' ? 'Learned' : st.status === 'available' ? 'Learn' : st.status === 'discovered' ? 'Found' : st.status === 'soon' ? 'Soon' : 'Locked';
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSel({ kind: 'tome', id: t.id })}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${sel?.kind === 'tome' && sel.id === t.id ? 'border-white bg-white/10' : 'border-white/10 bg-slate-900/70'} ${st.status === 'soon' ? 'opacity-50' : ''}`}
            >
              <span className="text-lg">{t.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold" style={{ color: t.color }}>
                  {t.name}
                </span>
                <span className="block truncate text-[11px] text-slate-400">{t.roles.join(' · ')}</span>
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  st.status === 'learned' ? 'bg-emerald-500/20 text-emerald-300' : st.status === 'available' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-400'
                }`}
              >
                {badge}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderLoadout = () => {
    const actives = Object.values(kit.actives);
    return (
      <div className="space-y-3">
        <div className="text-xs text-slate-400">Tap a button slot, then the power to put there. Punch, dash, jump{kit.passives.canFly ? ' and fly' : ''} are always available.</div>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: LOADOUT_SIZE }, (_, i) => {
            const a = p.loadout[i] ? kit.actives[p.loadout[i]!] : null;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setPickSlot(pickSlot === i ? null : i)}
                className={`rounded-xl border-2 p-2 text-center ${pickSlot === i ? 'border-amber-400 bg-amber-400/10' : 'border-white/15 bg-slate-900/70'}`}
              >
                <div className="text-[10px] text-slate-500">Slot {i + 1} · {SLOT_KEYS[i]}</div>
                <div className="truncate text-sm font-semibold" style={{ color: a?.color ?? '#64748b' }}>
                  {a ? a.short : 'Empty'}
                </div>
              </button>
            );
          })}
        </div>
        {pickSlot !== null && (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {actives.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onAction((prev) => equip(prev, pickSlot, a.id));
                  setPickSlot(null);
                }}
                className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2 text-left"
              >
                <span className="text-sm font-semibold" style={{ color: a.color }}>
                  {a.name}
                </span>
                <span className="text-[11px] text-slate-400">
                  {a.cost} energy · {a.cd.toFixed(1)}s
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onAction((prev) => equip(prev, pickSlot, null));
                setPickSlot(null);
              }}
              className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-400"
            >
              Clear slot
            </button>
          </div>
        )}
        <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
          <div className="text-sm font-semibold text-white">Reset points</div>
          <div className="text-xs text-slate-400">
            Get back every point (tomes stay forever). Costs ${respecCost(progression)}. {safe ? '' : 'Finish your mission or crime first.'}
          </div>
          <button
            type="button"
            disabled={!safe || progression.money < respecCost(progression)}
            onClick={() =>
              setConfirm({
                title: 'Reset all points?',
                text: `All bought powers${p.hybrids.length ? ` and ${p.hybrids.length} combo(s)` : ''} are removed and the points come back. Costs $${respecCost(progression)}.`,
                run: () => onAction((prev) => respec(prev, safe)),
              })
            }
            className="mt-2 rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Reset for ${respecCost(progression)}
          </button>
        </div>
      </div>
    );
  };

  const renderCombos = () => (
    <div className="space-y-1.5">
      <div className="text-xs text-slate-400">Combos unlock from two of your tomes working together. They don't use a tome slot.</div>
      {visibleHybrids.map((h) => {
        const st = hybridState(progression, h.id);
        return (
          <button
            key={h.id}
            type="button"
            onClick={() => setSel({ kind: 'hybrid', id: h.id })}
            className={`w-full rounded-lg border-2 px-3 py-2 text-left ${st.state === 'learned' ? 'border-fuchsia-400 bg-fuchsia-500/10' : st.state === 'available' ? 'border-dashed border-fuchsia-400' : 'border-white/10 opacity-75'}`}
          >
            <div className="text-sm font-semibold text-fuchsia-200">{h.name}</div>
            <div className="text-[11px] text-slate-400">{st.state === 'learned' ? 'Learned' : st.reason}</div>
          </button>
        );
      })}
    </div>
  );

  // ---- detail footer
  let detail: React.ReactNode = null;
  if (sel?.kind === 'node') {
    const info = NODE_INDEX[sel.id];
    const st = nodeState(progression, sel.id);
    detail = (
      <>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-base font-bold text-white">{info.node.name}</span>
          <span className="text-[11px] text-slate-400">
            Rank {ROMAN[info.rank]} · {KIND_LABEL[info.node.kind]}
          </span>
        </div>
        <div className="text-sm text-slate-300">{info.node.desc}</div>
        {st.state === 'available' && (
          <button
            type="button"
            onClick={() => onAction((prev) => learnNode(prev, sel.id))}
            className="mt-2 w-full rounded-xl bg-amber-400 py-2.5 font-display font-bold text-slate-950"
          >
            Unlock · {RANK_COST[info.rank]} point{RANK_COST[info.rank] > 1 ? 's' : ''}
          </button>
        )}
        {st.state === 'locked' && <div className="mt-1 text-xs text-amber-300">{st.reason}</div>}
      </>
    );
  } else if (sel?.kind === 'tome') {
    const t = TOME_INDEX[sel.id];
    const st = tomeStatus(progression, sel.id);
    const last = p.tomes.length === MAX_TOMES - 1;
    detail = (
      <>
        <div className="font-display text-base font-bold" style={{ color: t.color }}>
          {t.icon} {t.name} <span className="text-[11px] font-normal text-slate-400">{STRAINS.find((s) => s.id === t.strain)?.name}</span>
        </div>
        <div className="text-sm text-slate-300">{t.blurb}</div>
        {t.foundation && (
          <div className="text-xs text-slate-400">
            Free on learning: <span className="text-white">{t.foundation.name}</span> · Branches: {t.branches?.map((b) => b.name).join(', ')}
          </div>
        )}
        {st.status === 'available' ? (
          <button
            type="button"
            onClick={() =>
              setConfirm({
                title: `Learn ${t.name}?`,
                text: `This fills tome slot ${p.tomes.length + 1} of 3 forever. ${last ? 'It is your LAST slot.' : `You will have ${MAX_TOMES - p.tomes.length - 1} slot(s) left.`}`,
                run: () => {
                  onAction((prev) => learnTome(prev, sel.id));
                  setTab({ kind: 'tome', id: sel.id });
                  setSel(null);
                },
              })
            }
            className="mt-2 w-full rounded-xl bg-amber-400 py-2.5 font-display font-bold text-slate-950"
          >
            Learn tome
          </button>
        ) : (
          <div className="mt-1 text-xs text-amber-300">{st.reason}</div>
        )}
      </>
    );
  } else if (sel?.kind === 'hybrid') {
    const h = HYBRIDS.find((x) => x.id === sel.id)!;
    const st = hybridState(progression, h.id);
    detail = (
      <>
        <div className="font-display text-base font-bold text-fuchsia-200">{h.name}</div>
        <div className="text-sm text-slate-300">{h.desc}</div>
        {st.state === 'available' ? (
          <button
            type="button"
            onClick={() => onAction((prev) => learnHybrid(prev, h.id))}
            className="mt-2 w-full rounded-xl bg-fuchsia-400 py-2.5 font-display font-bold text-slate-950"
          >
            Unlock · {HYBRID_COST} points
          </button>
        ) : (
          <div className="mt-1 text-xs text-amber-300">{st.reason}</div>
        )}
      </>
    );
  }

  const tabs: { key: string; label: string; color?: string; t: Tab }[] = [
    ...p.tomes.map((id) => ({ key: id, label: `${TOME_INDEX[id].icon} ${TOME_INDEX[id].name}`, color: TOME_INDEX[id].color, t: { kind: 'tome', id } as Tab })),
    { key: 'library', label: `Tomes ${p.tomes.length}/3`, t: { kind: 'library' } },
    { key: 'loadout', label: 'Buttons', t: { kind: 'loadout' } },
    ...(visibleHybrids.length ? [{ key: 'combos', label: 'Combos', t: { kind: 'combos' } as Tab }] : []),
  ];
  const tabKey = tab.kind === 'tome' ? tab.id : tab.kind;

  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/70 sm:items-center sm:p-4">
      <div className="flex h-full w-full max-w-4xl flex-col overflow-hidden border-white/15 bg-[#0b111e] sm:h-auto sm:max-h-[94dvh] sm:rounded-2xl sm:border">
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-2">
          <div className="min-w-0 flex-1">
            <div className="font-display text-lg font-bold text-white">Powers</div>
            <div className="truncate text-[11px] text-slate-400">Next: {nextUnlockHint(progression)}</div>
          </div>
          <div className="rounded-lg bg-amber-400/15 px-2.5 py-1 text-sm font-bold text-amber-300">{progression.skillPoints} pt</div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg border border-white/15 p-2 text-slate-300">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.t);
                setSel(null);
                setPickSlot(null);
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${tabKey === t.key ? 'bg-white/15 text-white' : 'text-slate-400'}`}
              style={tabKey === t.key && t.color ? { color: t.color } : undefined}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {tab.kind === 'tome' && renderTome(tab.id)}
          {tab.kind === 'library' && renderLibrary()}
          {tab.kind === 'loadout' && renderLoadout()}
          {tab.kind === 'combos' && renderCombos()}
        </div>
        {detail && <div className="max-h-[40%] shrink-0 overflow-y-auto border-t border-white/10 bg-[#080d17] px-4 py-2.5">{detail}</div>}
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0b111e] p-4">
            <div className="font-display text-lg font-bold text-white">{confirm.title}</div>
            <div className="mt-1 text-sm text-slate-300">{confirm.text}</div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setConfirm(null)} className="flex-1 rounded-xl border border-white/15 py-2.5 text-slate-300">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  confirm.run();
                  setConfirm(null);
                }}
                className="flex-1 rounded-xl bg-amber-400 py-2.5 font-bold text-slate-950"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
