import React, { useState } from 'react';
import {
  AlertTriangle,
  DoorOpen,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Flame,
  Gamepad2,
  HeartPulse,
  MessageSquare,
  Radio,
  RotateCcw,
  Shield,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import { DANGER_COLORS } from '../game/crimes';
import {
  CommsMessage,
  DistrictInfo,
  FloatingEventNotice,
  HudSnapshot,
  PlayerProgression,
} from '../types/game';

export interface StoryLeadInfo {
  eyebrow: string;
  title: string;
  npcName: string;
  districtName: string;
  distance: number;
}

interface GameHUDProps {
  hud: HudSnapshot;
  progression: PlayerProgression;
  storyLead: StoryLeadInfo | null;
  events: FloatingEventNotice[];
  commsMessage: CommsMessage | null;
  districtBanner: DistrictInfo | null;
  /** big 'new objective' card for a few seconds when a story step starts */
  objective?: { quest: string; step: string; title: string; text: string } | null;
  muted: boolean;
  touchMode: boolean;
  onToggleMute: () => void;
  onToggleTouchMode: () => void;
  onOpenSkills: () => void;
  onOpenShop: () => void;
  onOpenMissions: () => void;
  onOpenPhone: () => void;
  unreadMessages: number;
  onUseDoor: () => void;
  onUseService: () => void;
  onTalkToNearbyNpc: () => void;
  onTriggerAbility: (slot: 'melee' | 'flare' | 'slam' | 'teleport' | 'mending' | 'dash') => void;
  onRespawn: () => void;
  onRequestPointerLock: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  progression,
  storyLead,
  events,
  commsMessage,
  districtBanner,
  objective,
  muted,
  touchMode,
  onToggleMute,
  onToggleTouchMode,
  onOpenSkills,
  onOpenShop,
  onOpenMissions,
  onOpenPhone,
  unreadMessages,
  onUseDoor,
  onUseService,
  onTalkToNearbyNpc,
  onTriggerAbility,
  onRespawn,
  onRequestPointerLock,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [questExpandedMobile, setQuestExpandedMobile] = useState(true);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const energyPct = Math.max(0, Math.min(100, (hud.energy / Math.max(1, hud.maxEnergy)) * 100));
  const showCrimeInstead = touchMode && Boolean(hud.crimes[0]?.active);
  const xpPct = Math.max(0, Math.min(100, (progression.xp / Math.max(1, progression.xpToNext)) * 100));

  const waypointDistance = hud.goalDistance ?? 0;

  const abilities = [
    {
      slot: 'melee' as const,
      key: 'LMB',
      label: 'Strike',
      icon: Zap,
      info: hud.cooldowns.melee,
      accent: 'text-amber-300',
    },
    {
      slot: 'flare' as const,
      key: 'E',
      label: hud.cooldowns.flare.label || '—',
      icon: Flame,
      info: hud.cooldowns.flare,
      accent: 'text-orange-400',
    },
    {
      slot: 'slam' as const,
      key: 'Q',
      label: hud.cooldowns.slam.label || '—',
      icon: Shield,
      info: hud.cooldowns.slam,
      accent: 'text-amber-400',
    },
    {
      slot: 'teleport' as const,
      key: 'C',
      label: hud.cooldowns.teleport.label || '—',
      icon: Sparkles,
      info: hud.cooldowns.teleport,
      accent: 'text-indigo-300',
    },
    {
      slot: 'mending' as const,
      key: 'R',
      label: hud.cooldowns.mending.label || '—',
      icon: HeartPulse,
      info: hud.cooldowns.mending,
      accent: 'text-emerald-400',
    },
    {
      slot: 'dash' as const,
      key: 'Shift',
      label: 'Dash',
      icon: Wind,
      info: hud.cooldowns.dash,
      accent: 'text-cyan-300',
    },
  ];

  const radarSize = touchMode ? 80 : 112;
  const radarCenter = radarSize / 2;
  const radarMaxRadius = radarCenter - 8;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none overflow-hidden">
      {/* 3D Projected Floating Combat Damage / Burn / Heal / Shield Numbers */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {hud.damageNumbers.map((d) => {
          const colorClass =
            d.tone === 'crit'
              ? 'text-amber-300 text-sm sm:text-base font-extrabold'
              : d.tone === 'burn'
                ? 'text-orange-400 text-[11px] sm:text-xs font-bold'
                : d.tone === 'heal'
                  ? 'text-emerald-300 text-xs sm:text-sm font-extrabold'
                  : d.tone === 'shield'
                    ? 'text-sky-300 text-[11px] sm:text-xs font-bold'
                    : 'text-white text-xs sm:text-sm font-bold';
          return (
            <div
              key={d.id}
              style={{ left: `${d.x}%`, top: `${d.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 font-mono-num drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${colorClass}`}
            >
              {d.text}
            </div>
          );
        })}
      </div>

      {/* Subtle Center Aim Reticle (active on mouse lock OR touch gameplay) */}
      {(hud.pointerLocked || touchMode) && !hud.gameOver && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Crosshair className="h-5 w-5 text-white/65 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" />
        </div>
      )}

      {/* ================= TOP-LEFT: HERO VITALS + MOBILE QUICK NAV ================= */}
      <div
        className="pointer-events-auto absolute left-2.5 top-2.5 flex flex-col gap-2 sm:left-4 sm:top-4"
        style={{
          marginTop: 'env(safe-area-inset-top, 0px)',
          marginLeft: 'env(safe-area-inset-left, 0px)',
        }}
      >
        <div className="w-48 rounded-xl border border-white/15 bg-[#090e1a]/90 p-2.5 shadow-xl sm:w-72 sm:p-3.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="min-w-0">
              <div className="truncate font-display text-xs font-bold text-white sm:text-sm">
                {progression.heroProfile.name}
              </div>
              <div className="truncate text-[10px] font-medium text-slate-400 sm:text-[11px]">
                Lv.{progression.level} ·{' '}
                <span style={{ color: hud.currentDistrict.accentHex }}>
                  {hud.currentDistrict.name}
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono-num text-xs font-bold text-amber-400 sm:text-sm">
                ${progression.money.toLocaleString()}
              </div>
              {progression.skillPoints > 0 && (
                <button
                  type="button"
                  onClick={onOpenSkills}
                  className="mt-0.5 rounded bg-cyan-400 px-1.5 py-0.5 font-mono-num text-[9px] font-extrabold text-slate-950 hover:bg-cyan-300 sm:px-2 sm:text-[10px]"
                >
                  +{progression.skillPoints} SP
                </button>
              )}
            </div>
          </div>

          {/* Vitality Bar */}
          <div className="mt-2">
            <div className="flex justify-between text-[9px] font-semibold text-slate-300 sm:text-[10px]">
              <span>HP</span>
              <span className="font-mono-num">
                {hud.hp}/{hud.maxHp}
              </span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800 sm:h-2">
              <div
                className="h-full bg-rose-500 transition-all duration-100"
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          {/* Meta Energy Bar */}
          <div className="mt-1.5">
            <div className="flex justify-between text-[9px] font-semibold text-slate-300 sm:text-[10px]">
              <span>ENERGY</span>
              <span className="font-mono-num">
                {hud.energy}/{hud.maxEnergy}
              </span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
              <div
                className="h-full bg-cyan-400 transition-all duration-100"
                style={{ width: `${energyPct}%` }}
              />
            </div>
          </div>

          {/* XP Bar + Status */}
          <div className="mt-1.5 flex items-center gap-1.5">
            <div className="h-1 flex-1 overflow-hidden rounded-sm bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${xpPct}%` }} />
            </div>
            <span className="font-mono-num text-[9px] text-slate-400 sm:text-[10px]">
              {hud.isFlying ? 'FLY' : `${hud.speed}m/s`}
            </span>
            {hud.comboCount > 0 && (
              <span className="font-mono-num text-[9px] font-bold text-amber-300 sm:text-[10px]">
                {hud.comboCount}x
              </span>
            )}
            {hud.shield > 0 && (
              <span className="font-mono-num text-[9px] font-bold text-sky-300 sm:text-[10px]">🛡{hud.shield}</span>
            )}
            {hud.charge > 0 && (
              <span className="font-mono-num text-[9px] font-bold text-purple-300 sm:text-[10px]">⚡{hud.charge}</span>
            )}
            {hud.buffName && (
              <span className="text-[9px] font-bold text-amber-300 sm:text-[10px]">
                {hud.buffName} {hud.buffLeft}s
              </span>
            )}
          </div>
        </div>

        {/* Mobile Quick Navigation Strip (visible when Touch Controls are active) */}
        {touchMode && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenPhone}
              className={`relative flex h-10 items-center gap-1 rounded-lg border border-emerald-400/50 bg-[#090e1a]/92 px-2.5 text-[11px] font-bold text-emerald-200 shadow-lg active:scale-95 ${
                unreadMessages ? 'phone-buzz' : ''
              }`}
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-300" />
              <span>Phone</span>
              {unreadMessages > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {unreadMessages}
                </span>
              )}
            </button>
            {progression.prologueDone && (
            <button
              type="button"
              onClick={onOpenSkills}
              className="flex h-10 items-center gap-1 rounded-lg border border-cyan-400/45 bg-[#090e1a]/92 px-2.5 text-[11px] font-bold text-cyan-200 shadow-lg active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              <span>Powers</span>
            </button>
            )}
            <button
              type="button"
              onClick={onOpenShop}
              className="flex h-10 items-center gap-1 rounded-lg border border-amber-400/40 bg-[#090e1a]/92 px-2.5 text-[11px] font-bold text-amber-200 shadow-lg active:scale-95"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-amber-300" />
              <span>Shop</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#090e1a]/92 text-slate-200 shadow-lg active:scale-95"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleTouchMode}
              title="Switch to Desktop Keyboard HUD"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-950/60 text-cyan-300 shadow-lg active:scale-95"
            >
              <Gamepad2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* ================= TOP-CENTER: BOSS BAR, COMMS, DISTRICT BANNER ================= */}
      <div
        className="pointer-events-none absolute left-1/2 top-2.5 flex w-[calc(100%-1rem)] max-w-md -translate-x-1/2 flex-col items-center gap-1.5 sm:top-4 sm:max-w-lg sm:gap-2"
        style={{
          marginTop: touchMode ? 'calc(env(safe-area-inset-top, 0px) + 128px)' : 'env(safe-area-inset-top, 0px)',
        }}
      >
        {/* Multi-Phase Boss Health & Telegraph Bar */}
        {hud.boss && (
          <div className="w-full rounded-xl border border-rose-500/50 bg-[#0b111e]/95 px-3.5 py-2.5 shadow-2xl sm:px-4 sm:py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-display text-xs font-bold tracking-wide text-white sm:text-sm">
                  {hud.boss.name}
                </div>
                <div className="truncate text-[10px] text-rose-300 sm:text-[11px]">{hud.boss.title}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono-num text-[11px] font-bold text-slate-200 sm:text-xs">
                  Phase {hud.boss.phase}/{hud.boss.maxPhases}
                </div>
                <div className="font-mono-num text-[10px] text-slate-400 sm:text-[11px]">
                  {hud.boss.hp}/{hud.boss.maxHp}
                </div>
              </div>
            </div>
            <div className="relative mt-1.5 h-2.5 w-full overflow-hidden rounded-sm bg-slate-800 sm:h-3">
              <div
                className={`h-full transition-all duration-150 ${
                  hud.boss.shieldActive ? 'bg-sky-400' : 'bg-gradient-to-r from-rose-600 to-amber-500'
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                }}
              />
            </div>
            {hud.boss.shieldActive && (
              <div className="mt-1 flex items-center justify-center gap-1.5 text-[11px] font-bold text-sky-300">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>
                  SHIELD ACTIVE — SMASH {hud.boss.activePylons} BLUE PYLON
                  {hud.boss.activePylons > 1 ? 'S' : ''}!
                </span>
              </div>
            )}
            {hud.boss.telegraphLabel && (
              <div className="mt-1 flex items-center justify-center gap-1.5 rounded bg-rose-600/25 px-2 py-0.5 text-[11px] font-extrabold text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{hud.boss.telegraphLabel}</span>
              </div>
            )}
          </div>
        )}

        {/* New objective */}
        {objective && !hud.boss && (
          <div key={objective.title} className="w-full animate-[fadeIn_0.4s_ease] rounded-xl [@media(max-height:480px)]:hidden border border-amber-400/60 bg-[#090e1a]/95 px-3.5 py-2 text-center shadow-xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
              New objective · {objective.step}
            </div>
            <div className="font-display text-base font-bold text-white sm:text-lg">{objective.title}</div>
            <p className="text-[11px] leading-snug text-slate-300 sm:text-xs">{objective.text}</p>
          </div>
        )}

        {/* Non-Blocking Radio Comms Dispatch */}
        {commsMessage && (
          <div
            className="w-full rounded-xl border bg-[#090e1a]/95 px-3.5 py-2 shadow-xl sm:px-4 sm:py-2.5"
            style={{ borderColor: `${commsMessage.accent}70` }}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider sm:text-[11px]">
              <Radio className="h-3.5 w-3.5 shrink-0" style={{ color: commsMessage.accent }} />
              <span style={{ color: commsMessage.accent }}>{commsMessage.speaker}</span>
              <span className="truncate text-slate-500">· {commsMessage.role}</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-100 sm:text-xs sm:leading-relaxed">
              “{commsMessage.text}”
            </p>
          </div>
        )}

        {/* District Arrival Banner */}
        {districtBanner && !hud.boss && (
          <div className="rounded-lg border border-white/15 bg-[#090e1a]/90 px-3.5 py-1.5 text-center shadow-lg">
            <div
              className="font-display text-xs font-bold tracking-wide sm:text-sm"
              style={{ color: districtBanner.accentHex }}
            >
              {districtBanner.name}
            </div>
            <div className="text-[11px] font-semibold text-slate-300">
              {districtBanner.kindLabel} · Lv {districtBanner.minLevel}–{districtBanner.maxLevel}
            </div>
            {progression.level < districtBanner.minLevel && (
              <div className="mt-0.5 text-[11px] font-bold text-rose-400">
                {districtBanner.minLevel - progression.level >= 4 ? '☠ Deadly for you' : '⚠ Tough for you'}
              </div>
            )}
          </div>
        )}

        {/* Desktop-only Click-to-Lock Mouse Hint */}
        {!touchMode && !hud.pointerLocked && !hud.gameOver && (
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="pointer-events-auto rounded-lg border border-cyan-400/45 bg-[#090e1a]/90 px-4 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-950/60"
          >
            Click City View to Lock Camera &amp; Aim · [ESC] for Cursor
          </button>
        )}
      </div>

      {/* ================= TOP-RIGHT: RADAR + MULTI-STEP QUEST TRACKER ================= */}
      <div
        className="pointer-events-auto absolute right-2.5 top-2.5 flex flex-col items-end gap-2 sm:right-4 sm:top-4 sm:gap-3"
        style={{
          marginTop: 'env(safe-area-inset-top, 0px)',
          marginRight: 'env(safe-area-inset-right, 0px)',
        }}
      >
        {/* Circular City Radar */}
        <div
          style={{ width: `${radarSize}px`, height: `${radarSize}px` }}
          className="relative overflow-hidden rounded-full border-2 border-white/20 bg-[#090e1a]/90 shadow-xl"
        >
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="h-1/2 w-1/2 rounded-full border border-white/10" />
          </div>
          <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />

          {hud.radarBlips.map((blip, idx) => {
            const cos = Math.cos(hud.cameraYaw);
            const sin = Math.sin(hud.cameraYaw);
            const rx = blip.dx * cos - blip.dz * sin;
            const rz = blip.dx * sin + blip.dz * cos;
            const scale = radarMaxRadius / 80;
            const clampedDist = Math.min(radarMaxRadius, Math.hypot(rx * scale, rz * scale));
            const angle = Math.atan2(rz, rx);
            const px = radarCenter + Math.cos(angle) * clampedDist;
            const py = radarCenter + Math.sin(angle) * clampedDist;

            if (blip.kind === 'crime') {
              return (
                <span
                  key={idx}
                  style={{ left: `${px}px`, top: `${py}px`, backgroundColor: DANGER_COLORS[blip.danger ?? 'fair'] }}
                  className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-black/60"
                />
              );
            }
            const dotClass =
              blip.kind === 'boss'
                ? 'h-2.5 w-2.5 bg-amber-400 border border-rose-500'
                : blip.kind === 'enemy'
                  ? 'h-1.5 w-1.5 sm:h-2 sm:w-2 bg-rose-500'
                  : blip.kind === 'objective'
                    ? 'h-2 w-2 sm:h-2.5 sm:w-2.5 bg-amber-300'
                    : blip.kind === 'npc_main'
                      ? 'h-2 w-2 sm:h-2.5 sm:w-2.5 bg-yellow-400'
                      : 'h-1.5 w-1.5 sm:h-2 sm:w-2 bg-cyan-400';

            return (
              <span
                key={idx}
                style={{ left: `${px}px`, top: `${py}px` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${dotClass}`}
              />
            );
          })}

          <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[8px] font-bold text-slate-400 sm:text-[9px]">
            RADAR
          </div>
        </div>

        {/* Active Multi-Step Quest Card (Tap header to collapse on phones) */}
        {!showCrimeInstead && (
        <div className={`w-44 rounded-xl border bg-[#090e1a]/90 p-2.5 shadow-xl transition-colors sm:w-72 sm:p-3.5 ${objective ? 'border-amber-300 ring-2 ring-amber-400/60' : 'border-white/15'}`}>
          {hud.activeQuest && !hud.activeQuest.completed ? (
            <>
              <button
                type="button"
                onClick={() => setQuestExpandedMobile((v) => !v)}
                className="flex w-full items-center justify-between gap-1.5 text-left"
              >
                <span className="truncate text-[9px] font-bold uppercase tracking-wider text-amber-400 sm:text-[10px]">
                  {objective && <span className="mr-1 rounded bg-amber-400 px-1 text-[8px] text-black sm:text-[9px]">NEW</span>}
                  Step {hud.activeQuest.stepIndex + 1}/{hud.activeQuest.totalSteps}
                </span>
                <span className="flex items-center gap-1 font-mono-num text-[10px] font-bold text-cyan-300 sm:text-[11px]">
                  <span>{waypointDistance}m</span>
                  {touchMode && (
                    questExpandedMobile ? <ChevronUp className="h-3 w-3 text-slate-400" /> : <ChevronDown className="h-3 w-3 text-slate-400" />
                  )}
                </span>
              </button>
              <div className="mt-0.5 truncate font-display text-xs font-bold text-white sm:text-sm">
                {hud.activeQuest.stepTitle}
              </div>
              {(!touchMode || questExpandedMobile) && (
                <>
                  <p className="mt-0.5 hidden text-[11px] leading-snug text-slate-300 sm:block">
                    {hud.activeQuest.instruction}
                  </p>
                  <ul className="mt-1.5 space-y-0.5 sm:mt-2 sm:space-y-1">
                    {hud.activeQuest.objectives.map((obj) => {
                      const done = obj.current >= obj.required;
                      return (
                        <li
                          key={obj.id}
                          className={`flex items-center justify-between gap-1 text-[10px] sm:text-xs ${
                            done ? 'text-emerald-400 line-through' : 'text-slate-100'
                          }`}
                        >
                          <span className="truncate">{obj.label}</span>
                          <span className="shrink-0 font-mono-num font-bold">
                            {obj.current}/{obj.required}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          ) : storyLead ? (
            <button
              type="button"
              onClick={onOpenMissions}
              className="w-full text-left"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[9px] font-bold uppercase tracking-wider text-amber-400 sm:text-[10px]">
                  {storyLead.eyebrow}
                </span>
                <span className="shrink-0 font-mono-num text-[10px] font-bold text-cyan-300 sm:text-[11px]">
                  {storyLead.distance}m
                </span>
              </div>
              <div className="mt-0.5 truncate font-display text-xs font-bold text-white sm:text-sm">
                Speak with {storyLead.npcName}
              </div>
              {!touchMode && (
                <div className="mt-0.5 truncate text-[10px] text-slate-300 sm:text-[11px]">
                  {storyLead.districtName} · Follow gold beacon
                </div>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenMissions}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-400 sm:text-[10px]">
                  New Meridian Saved
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-200 sm:text-xs">
                  Explore or take side contracts
                </div>
              </div>
              <span className="shrink-0 rounded bg-amber-400/20 px-2 py-1 text-[10px] font-bold text-amber-300">
                Story
              </span>
            </button>
          )}
        </div>
        )}

        {/* Nearest / active street crime (phones: only while in progress, replacing the quest card) */}
        {hud.crimes.length > 0 && (!touchMode || showCrimeInstead) && (() => {
          const c = hud.crimes[0];
          const color = DANGER_COLORS[c.danger];
          return (
            <div
              className="w-44 rounded-xl border-2 bg-[#090e1a]/90 px-2.5 py-2 shadow-xl sm:w-72"
              style={{ borderColor: `${color}aa` }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[10px] font-bold uppercase tracking-wider" style={{ color }}>
                  Lv {c.level} · {c.active ? 'In progress' : 'Nearby'}
                </span>
                <span className="font-mono-num text-[10px] font-bold text-cyan-300">
                  {c.active && c.timeLeft !== null ? `${c.timeLeft}s` : `${c.distance}m`}
                </span>
              </div>
              <div className="truncate font-display text-xs font-bold text-white sm:text-sm">{c.title}</div>
              {c.active && (
                <div className="text-[10px] text-slate-300 sm:text-xs">{c.enemiesLeft} left</div>
              )}
            </div>
          );
        })()}

        {/* Transient Reward / Event Notices */}
        <div className="flex flex-col items-end gap-1">
          {events.slice(-2).map((ev) => (
            <div
              key={ev.id}
              className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold shadow sm:px-3 sm:text-xs ${
                ev.tone === 'cash'
                  ? 'border-amber-400/40 bg-[#090e1a]/95 text-amber-300'
                  : ev.tone === 'skill'
                    ? 'border-cyan-400/50 bg-[#090e1a]/95 text-cyan-300'
                    : ev.tone === 'alert'
                      ? 'border-rose-400/50 bg-[#090e1a]/95 text-rose-300'
                      : 'border-emerald-400/40 bg-[#090e1a]/95 text-emerald-300'
              }`}
            >
              {ev.text}
            </div>
          ))}
        </div>
      </div>

      {/* ================= DOOR (ENTER / LEAVE) ================= */}
      {hud.doorPrompt && !hud.gameOver && (
        <div
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 ${
            touchMode ? (hud.nearbyNpc ? 'bottom-60 sm:bottom-52' : 'bottom-44 sm:bottom-36') : hud.nearbyNpc ? 'bottom-48' : 'bottom-32'
          }`}
        >
          <button
            type="button"
            onClick={onUseDoor}
            className="door-pulse flex items-center gap-2.5 rounded-xl border-2 border-yellow-300 bg-yellow-400 px-5 py-3 font-display text-sm font-bold text-slate-950 shadow-2xl active:scale-95"
          >
            <DoorOpen className="h-5 w-5" />
            {hud.doorPrompt.label}
            {!touchMode && <span className="rounded bg-slate-950/20 px-1.5 font-mono-num text-xs">G</span>}
          </button>
        </div>
      )}

      {/* ================= SERVICE INSIDE A PLACE (sleep, shop, eat…) ================= */}
      {!hud.doorPrompt && hud.servicePrompt && !hud.gameOver && (
        <div
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 ${
            touchMode ? (hud.nearbyNpc ? 'bottom-60 sm:bottom-52' : 'bottom-44 sm:bottom-36') : hud.nearbyNpc ? 'bottom-48' : 'bottom-32'
          }`}
        >
          <button
            type="button"
            onClick={onUseService}
            className="door-pulse flex items-center gap-2.5 rounded-xl border-2 border-sky-300 bg-sky-400 px-5 py-3 font-display text-sm font-bold text-slate-950 shadow-2xl active:scale-95"
          >
            <Sparkles className="h-5 w-5" />
            {hud.servicePrompt.label}
            {!touchMode && <span className="rounded bg-slate-950/20 px-1.5 font-mono-num text-xs">G</span>}
          </button>
        </div>
      )}

      {/* diner bonus */}
      {hud.wellFedLeft > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-9 -translate-x-1/2 rounded-full border border-amber-400/60 bg-[#090e1a]/90 px-3 py-1 text-[11px] font-bold text-amber-200">
          🍔 Well fed · +25% XP · {Math.floor(hud.wellFedLeft / 60)}:{String(hud.wellFedLeft % 60).padStart(2, '0')}
        </div>
      )}

      {/* quest items you carry */}
      {hud.items.length > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full border border-emerald-400/60 bg-[#090e1a]/90 px-3 py-1 text-[11px] font-bold text-emerald-200">
          📦 {hud.items.map((i) => i.name).join(', ')}
        </div>
      )}

      {/* ================= CONTEXTUAL TALK TO NPC PROMPT ================= */}
      {hud.nearbyNpc && !hud.gameOver && (
        <div
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 ${
            touchMode ? 'bottom-44 sm:bottom-36' : 'bottom-32'
          }`}
        >
          <button
            type="button"
            onClick={onTalkToNearbyNpc}
            className="flex items-center gap-2.5 rounded-xl border-2 border-amber-400/75 bg-[#090e1a]/95 px-4 py-2.5 text-left shadow-2xl active:scale-95 hover:bg-[#101829] transition-transform sm:gap-3 sm:px-5"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-400 font-mono-num text-xs font-extrabold text-slate-950">
              {touchMode ? <MessageSquare className="h-4 w-4" /> : 'T'}
            </span>
            <div>
              <div className="font-display text-xs font-bold text-white sm:text-sm">
                {hud.nearbyNpc.name}
              </div>
              <div className="text-[10px] text-slate-300 sm:text-[11px]">
                {hud.nearbyNpc.isObjectiveTarget
                  ? 'Story Objective Target'
                  : hud.nearbyNpc.hasStoryBeat
                    ? 'Main Story Chapter'
                    : hud.nearbyNpc.hasSideQuest
                      ? 'Side Contract Available'
                      : hud.nearbyNpc.role}
              </div>
            </div>
          </button>
        </div>
      )}

      {/* ================= DESKTOP BOTTOM COLLAPSIBLE DOCK (hidden in Touch Mode) ================= */}
      {!touchMode && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="mb-1 inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#090e1a]/90 px-2.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            <span>{dockCollapsed ? 'Show Powers' : 'Minimize HUD'}</span>
          </button>

          {!dockCollapsed && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#090e1a]/92 px-3 py-2.5 shadow-2xl">
              {abilities.map((ab) => {
                const Icon = ab.icon;
                const locked = !ab.info.unlocked;
                const onCd = ab.info.readyIn > 0.05;
                return (
                  <button
                    key={ab.slot}
                    type="button"
                    onClick={() => onTriggerAbility(ab.slot)}
                    className={`relative flex h-14 w-14 flex-col items-center justify-center rounded-lg border transition-colors ${
                      locked
                        ? 'border-white/10 bg-slate-900/80 text-slate-500'
                        : onCd
                          ? 'border-white/15 bg-slate-900 text-slate-400'
                          : 'border-white/20 bg-[#121c30] text-white hover:border-cyan-400'
                    }`}
                  >
                    <span className="absolute left-1 top-0.5 font-mono-num text-[9px] font-bold text-slate-400">
                      {ab.key}
                    </span>
                    <Icon className={`h-4 w-4 ${locked ? 'text-slate-600' : ab.accent}`} style={!locked && ab.info.color ? { color: ab.info.color } : undefined} />
                    <span className="mt-1 text-[10px] font-semibold">{ab.label}</span>
                    {onCd && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-950/75 font-mono-num text-xs font-bold text-white">
                        {ab.info.readyIn.toFixed(1)}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="mx-1 h-10 w-px bg-white/10" />

              <button
                type="button"
                onClick={onOpenSkills}
                className="flex h-14 flex-col items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 text-cyan-200 hover:bg-cyan-950/60 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-cyan-300" />
                <span className="mt-1 text-[10px] font-bold">Powers [K]</span>
              </button>

              <button
                type="button"
                onClick={onOpenShop}
                className="flex h-14 flex-col items-center justify-center rounded-lg border border-amber-400/35 bg-amber-950/25 px-3 text-amber-200 hover:bg-amber-950/50 transition-colors"
              >
                <ShoppingBag className="h-4 w-4 text-amber-300" />
                <span className="mt-1 text-[10px] font-bold">Armory [B]</span>
              </button>

              <button
                type="button"
                onClick={onOpenMissions}
                className="flex h-14 flex-col items-center justify-center rounded-lg border border-white/15 bg-white/5 px-3 text-slate-200 hover:bg-white/10 transition-colors"
              >
                <Compass className="h-4 w-4 text-emerald-300" />
                <span className="mt-1 text-[10px] font-bold">Journal [M]</span>
              </button>

              <button
                type="button"
                onClick={onOpenPhone}
                className="relative flex h-14 flex-col items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-950/25 px-3 text-emerald-200 hover:bg-emerald-950/50 transition-colors"
              >
                <Smartphone className="h-4 w-4 text-emerald-300" />
                <span className="mt-1 text-[10px] font-bold">Phone [P]</span>
                {unreadMessages > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {unreadMessages}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex h-14 w-11 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={onToggleTouchMode}
                title="Enable On-Screen Touch Gamepad"
                className="flex h-14 w-11 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-cyan-300"
              >
                <Gamepad2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================= KNOCKOUT / RESPAWN OVERLAY ================= */}
      {hud.gameOver && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-[#0b111e] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-extrabold text-white">Knocked out</h2>
            {hud.activeQuest && hud.activeQuest.recommendedLevel > progression.level ? (
              <>
                <p className="mt-3 font-display text-4xl font-extrabold text-rose-400">
                  Lv {progression.level} <span className="text-slate-500">/</span> {hud.activeQuest.recommendedLevel}
                </p>
                <p className="mt-2 text-sm text-slate-300">
                  Too strong for you. Stop street crimes to level up, then try again.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-300">Spend your points on Powers and get back out there.</p>
            )}
            <button
              type="button"
              onClick={onRespawn}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-6 py-3 font-display text-sm font-bold text-slate-950 hover:bg-cyan-300"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Get back up</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
