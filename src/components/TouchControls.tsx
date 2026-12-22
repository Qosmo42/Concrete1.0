import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  Footprints,
  Feather,
  Flame,
  HeartPulse,
  Shield,
  Sparkles,
  Wind,
  Zap,
} from 'lucide-react';
import { HudSnapshot } from '../types/game';

interface TouchControlsProps {
  hud: HudSnapshot;
  flightUnlocked: boolean;
  onMove: (x: number, y: number) => void;
  onJumpChange: (held: boolean) => void;
  onDescendChange: (held: boolean) => void;
  onAttackHoldChange: (held: boolean) => void;
  onTriggerAbility: (slot: 'melee' | 'flare' | 'slam' | 'teleport' | 'mending' | 'dash') => void;
  onToggleFlight: () => void;
  onToggleWalk: () => void;
  onToggleLock: () => void;
}

const MAX_STICK_RADIUS = 44;

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  flightUnlocked,
  onMove,
  onJumpChange,
  onDescendChange,
  onAttackHoldChange,
  onTriggerAbility,
  onToggleFlight,
  onToggleWalk,
  onToggleLock,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickBase, setStickBase] = useState<{ x: number; y: number } | null>(null);
  const baseRef = useRef<{ x: number; y: number } | null>(null);
  const [attackPressed, setAttackPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const cx = base.x;
    const cy = base.y;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_STICK_RADIUS) {
      dx = (dx / dist) * MAX_STICK_RADIUS;
      dy = (dy / dist) * MAX_STICK_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    // Normalize: x = right (+1) / left (-1), y = forward (+1) / back (-1)
    onMove(dx / MAX_STICK_RADIUS, -dy / MAX_STICK_RADIUS);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const zone = e.currentTarget.getBoundingClientRect();
    baseRef.current = { x: e.clientX, y: e.clientY };
    setStickBase({ x: e.clientX - zone.left, y: e.clientY - zone.top });
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerId.current = null;
    baseRef.current = null;
    setStickBase(null);
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const renderSkillButton = (
    slot: 'flare' | 'slam' | 'teleport' | 'mending' | 'dash',
    label: string,
    Icon: React.FC<{ className?: string; style?: React.CSSProperties }>,
    accentClass: string,
    posClass: string,
  ) => {
    const info = hud.cooldowns[slot];
    if (slot !== 'dash' && !info.unlocked) return null;
    const locked = !info.unlocked;
    const onCd = info.readyIn > 0.05;
    return (
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onTriggerAbility(slot);
        }}
        className={`touch-control absolute flex h-12 w-12 flex-col items-center justify-center rounded-full border shadow-lg active:scale-95 transition-transform ${posClass} ${
          locked
            ? 'border-white/15 bg-[#090e1a]/65 text-slate-500'
            : onCd
              ? 'border-white/20 bg-[#090e1a]/80 text-slate-400'
              : 'border-white/30 bg-[#0b1324]/88 text-white'
        }`}
      >
        {locked && slot !== 'dash' ? (
          <span className="text-[9px] font-bold leading-none text-slate-600">—</span>
        ) : (
          <>
            <Icon className={`h-4 w-4 ${locked ? 'text-slate-600' : accentClass}`} style={info.color ? { color: info.color } : undefined} />
            <span className="mt-0.5 max-w-[44px] truncate text-[9px] font-bold leading-none">{info.label || label}</span>
          </>
        )}
        {info.charges !== undefined && info.charges > 0 && (
          <span className="absolute -right-0.5 -top-0.5 rounded-full bg-indigo-500 px-1 text-[9px] font-bold text-white">{info.charges}</span>
        )}
        {onCd && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-950/75 font-mono-num text-xs font-bold text-white">
            {info.readyIn.toFixed(1)}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-25">
      {/* ================= LEFT THUMB: FLOATING JOYSTICK (touch anywhere bottom-left) ================= */}
      <div
        ref={stickRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        className="touch-control pointer-events-auto absolute bottom-0 left-0 h-[55%] w-[45%]"
      >
        {stickBase ? (
          <div
            className="pointer-events-none absolute flex h-32 w-32 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/25 bg-[#090e1a]/50"
            style={{ left: stickBase.x, top: stickBase.y }}
          >
            <div
              style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
              className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-cyan-300/80 bg-[#132038]/95 shadow-lg"
            >
              <span className="h-3 w-3 rounded-full bg-cyan-400" />
            </div>
          </div>
        ) : (
          <div
            className="pointer-events-none absolute bottom-5 left-5 flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-white/20"
            style={{
              marginBottom: 'env(safe-area-inset-bottom, 0px)',
              marginLeft: 'env(safe-area-inset-left, 0px)',
            }}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300/70">Move</span>
          </div>
        )}
      </div>

      {/* Walk/Run and Lock-on toggles, above the stick */}
      <div
        className="pointer-events-auto absolute bottom-[150px] left-3 flex flex-col gap-1.5 [@media(max-height:480px)]:bottom-3 [@media(max-height:480px)]:left-[148px]"
        style={{ marginLeft: 'env(safe-area-inset-left, 0px)' }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleWalk();
          }}
          className={`touch-control flex h-9 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold shadow-lg ${
            hud.walkMode ? 'border-emerald-300 bg-emerald-500/30 text-white' : 'border-white/25 bg-[#0b1324]/88 text-slate-200'
          }`}
        >
          <Footprints className="h-3.5 w-3.5" />
          {hud.walkMode ? 'Walk' : 'Run'}
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleLock();
          }}
          className={`touch-control flex h-9 max-w-[150px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold shadow-lg ${
            hud.lockTarget
              ? 'border-rose-300 bg-rose-500/35 text-white'
              : hud.lockEnabled
                ? 'border-white/25 bg-[#0b1324]/88 text-slate-200'
                : 'border-white/15 bg-[#0b1324]/70 text-slate-500'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{hud.lockTarget ? hud.lockTarget : hud.lockEnabled ? 'Lock: auto' : 'Lock: off'}</span>
        </button>
      </div>

      {/* ================= RIGHT THUMB: ACTION-RPG COMBAT ARC ================= */}
      <div
        className="pointer-events-auto absolute bottom-4 right-4 h-52 w-52"
        style={{
          marginBottom: 'env(safe-area-inset-bottom, 0px)',
          marginRight: 'env(safe-area-inset-right, 0px)',
        }}
      >
        {/* Primary Large STRIKE Button (Tap or Hold for 3-Hit Combo) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            setAttackPressed(true);
            onAttackHoldChange(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setAttackPressed(false);
            onAttackHoldChange(false);
          }}
          onPointerCancel={() => {
            setAttackPressed(false);
            onAttackHoldChange(false);
          }}
          onPointerLeave={() => {
            if (attackPressed) {
              setAttackPressed(false);
              onAttackHoldChange(false);
            }
          }}
          className={`touch-control absolute bottom-2 right-2 flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border-2 shadow-2xl transition-transform ${
            attackPressed
              ? 'scale-92 border-amber-300 bg-amber-500/35 text-white'
              : 'border-amber-400/75 bg-[#121c30]/92 text-amber-300'
          }`}
        >
          <Zap className="h-6 w-6" />
          <span className="mt-0.5 font-display text-[10px] font-extrabold uppercase tracking-wide text-white">
            Strike
          </span>
        </button>

        {/* JUMP / ASCEND Button */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            setJumpPressed(true);
            onJumpChange(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setJumpPressed(false);
            onJumpChange(false);
          }}
          onPointerCancel={() => {
            setJumpPressed(false);
            onJumpChange(false);
          }}
          className={`touch-control absolute bottom-24 right-2 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 shadow-lg transition-transform ${
            jumpPressed
              ? 'scale-92 border-cyan-300 bg-cyan-500/35 text-white'
              : 'border-cyan-400/60 bg-[#0b1324]/88 text-cyan-300'
          }`}
        >
          <ArrowUp className="h-5 w-5" />
          <span className="text-[9px] font-bold leading-none text-white">
            {hud.isFlying ? 'Up' : 'Jump'}
          </span>
        </button>

        {/* Outer Skill Arc around Strike */}
        {renderSkillButton('dash', 'Dash', Wind, 'text-cyan-300', 'bottom-3 right-[92px]')}
        {renderSkillButton('flare', 'Power', Sparkles, 'text-orange-400', 'bottom-[68px] right-[92px]')}
        {renderSkillButton('slam', 'Power', Sparkles, 'text-amber-400', 'bottom-[122px] right-[72px]')}
        {renderSkillButton('teleport', 'Power', Sparkles, 'text-indigo-300', 'bottom-[156px] right-[20px]')}
        {renderSkillButton('mending', 'Power', Sparkles, 'text-emerald-400', 'bottom-[74px] right-[148px]')}

        {/* Flight Toggle (when Skybound Flight R2+ is unlocked) */}
        {flightUnlocked && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onToggleFlight();
            }}
            className={`touch-control absolute bottom-[132px] right-[132px] flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 shadow-lg ${
              hud.isFlying
                ? 'border-cyan-300 bg-cyan-400 text-slate-950'
                : 'border-cyan-400/60 bg-[#0b1324]/88 text-cyan-300'
            }`}
          >
            <Feather className="h-4 w-4" />
            <span className="mt-0.5 text-[9px] font-extrabold leading-none">
              {hud.isFlying ? 'Land' : 'Fly'}
            </span>
          </button>
        )}

        {/* Flight Descend Button (only while actively flying) */}
        {hud.isFlying && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onDescendChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onDescendChange(false);
            }}
            onPointerCancel={() => onDescendChange(false)}
            className="touch-control absolute bottom-3 right-[148px] flex h-12 w-12 flex-col items-center justify-center rounded-full border border-sky-300/60 bg-[#0b1324]/90 text-sky-300 shadow-lg"
          >
            <ArrowDown className="h-4 w-4" />
            <span className="text-[9px] font-bold leading-none text-white">Down</span>
          </button>
        )}
      </div>
    </div>
  );
};
