'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  calculatePlateLoad,
  estimate1RM,
  kgToLb,
  lbToKg,
  roundToNearest,
  type GeneratedProgramDay,
  type WeightUnit,
} from '@hkbarbell/core';
import { DICTIONARY, type Locale } from '@hkbarbell/i18n';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Trophy,
  Layers,
  Copy,
  Download,
  Share2,
  Disc,
  TrendingUp,
  X,
  Check,
  Dumbbell,
  Volume2,
  VolumeX,
  Cloud,
  CloudOff,
  Sparkles,
} from 'lucide-react';
import { EXERCISES, PROGRAM_TEMPLATES } from '@/data/hkData';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from './AuthContext';
import ProgramGeneratorModal from './ProgramGeneratorModal';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function playRestCompleteBeep() {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([180, 80, 180]);
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.22, 0.44].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = idx === 2 ? 1046 : 880;
      gain.gain.setValueAtTime(0.18, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.19);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

export interface LoggedSet {
  id: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  rpe: number;
  e1rmKg: number;
  isWarmup: boolean;
  gear: string[];
  note: string;
  timestamp: string;
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD
  blockLabel: string;
  sets: LoggedSet[];
}

export interface SbdBestKg {
  squat: number;
  bench: number;
  deadlift: number;
}

const STORAGE_KEY = 'hkbarbell_sessions_v3';

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DEFAULT_DATE_FALLBACK = '2026-12-20';

const GEAR_OPTIONS = [
  { id: 'belt', zh: '腰帶', en: 'Belt' },
  { id: 'sleeves', zh: '護膝', en: 'Sleeves' },
  { id: 'straps', zh: '拉力帶', en: 'Straps' },
  { id: 'pause', zh: '比賽停頓', en: 'Comp Pause' },
];

const INITIAL_SESSIONS: WorkoutSession[] = [];

interface CustomExercise {
  id: string;
  nameZh: string;
  nameEn: string;
  tier: 'main' | 'accessory';
  category: 'squat' | 'bench' | 'deadlift' | 'accessory';
  isCustom?: boolean;
}

const CUSTOM_EX_STORAGE_KEY = 'hkbarbell_custom_exercises_v1';

interface Props {
  locale: Locale;
  unit: WeightUnit;
  onSyncSbdBest?: (best: SbdBestKg) => void;
  onTriggerSoftGate?: (reason: { titleZh: string; titleEn: string; descZh: string; descEn: string }) => void;
}

export default function TrainingModule({ locale, unit, onSyncSbdBest, onTriggerSoftGate }: Props) {
  const { user } = useAuth();
  const t = DICTIONARY[locale];
  const isZh = locale === 'zh-HK';

  const [sessions, setSessions] = useState<WorkoutSession[]>(INITIAL_SESSIONS);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced'>('local');
  const [viewMode, setViewMode] = useState<'calendar' | 'day'>('calendar');
  const [todayStr, setTodayStr] = useState<string>(DEFAULT_DATE_FALLBACK);
  const [selectedDate, setSelectedDate] = useState<string>(DEFAULT_DATE_FALLBACK);
  const [calYear, setCalYear] = useState<number>(2026);
  const [calMonth, setCalMonth] = useState<number>(11);
  const [hydrated, setHydrated] = useState(false);

  // Program generator modal state
  const [showProgramGen, setShowProgramGen] = useState<boolean>(false);

  // Custom exercise modal state
  const [showExModal, setShowExModal] = useState<boolean>(false);
  const [newExName, setNewExName] = useState<string>('');
  const [newExTier, setNewExTier] = useState<'main' | 'accessory'>('main');
  const [newExCat, setNewExCat] = useState<'squat' | 'bench' | 'deadlift'>('squat');

  // Day view UI state
  const [showTemplates, setShowTemplates] = useState<boolean>(false);
  const [exerciseId, setExerciseId] = useState<string>('comp-squat');
  const [weightInput, setWeightInput] = useState<number>(185);
  const [reps, setReps] = useState<number>(1);
  const [rpe, setRpe] = useState<number>(8);
  const [isWarmup, setIsWarmup] = useState<boolean>(false);
  const [selectedGear, setSelectedGear] = useState<string[]>(['belt', 'sleeves']);
  const [noteInput, setNoteInput] = useState<string>('');
  const [backoffDropPct, setBackoffDropPct] = useState<number>(12);

  // Plate modal & confirmation
  const [plateModalKg, setPlateModalKg] = useState<number | null>(null);
  const [plateModalCollars, setPlateModalCollars] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  // Rest timer state
  const [timerSeconds, setTimerSeconds] = useState<number>(180);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerSoundEnabled, setTimerSoundEnabled] = useState<boolean>(true);

  const isCloudUser = Boolean(getSupabaseClient() && user && !user.id.startsWith('demo-'));

  useEffect(() => {
    const now = new Date();
    const realToday = getLocalTodayStr();
    setTodayStr(realToday);
    setSelectedDate(realToday);
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WorkoutSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSessions(parsed);
        }
      }
      const savedEx = localStorage.getItem(CUSTOM_EX_STORAGE_KEY);
      if (savedEx) {
        const parsedEx = JSON.parse(savedEx) as CustomExercise[];
        if (Array.isArray(parsedEx)) setCustomExercises(parsedEx);
      }
    } catch {
      // ignore
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
      localStorage.setItem(CUSTOM_EX_STORAGE_KEY, JSON.stringify(customExercises));
    } catch {
      // ignore
    }
  }, [sessions, customExercises, hydrated]);

  // Pull & merge Supabase cloud workout_sets + custom_exercises when signed in
  useEffect(() => {
    if (!hydrated) return;
    const supabase = getSupabaseClient();
    if (!supabase || !user || user.id.startsWith('demo-')) {
      setSyncStatus('local');
      return;
    }

    let cancelled = false;
    const syncFromCloud = async () => {
      setSyncStatus('syncing');
      try {
        const [{ data: exRows }, { data: setRows }] = await Promise.all([
          supabase.from('custom_exercises').select('*').eq('user_id', user.id).order('created_at', { ascending: true }),
          supabase
            .from('workout_sets')
            .select('*')
            .eq('user_id', user.id)
            .order('workout_date', { ascending: false })
            .order('created_at', { ascending: false }),
        ]);

        if (cancelled) return;

        // 1. Merge custom_exercises
        const cloudExercises: CustomExercise[] = (exRows || []).map((row) => ({
          id: row.id,
          nameZh: row.name_zh,
          nameEn: row.name_en,
          tier: row.category === 'main' ? 'main' : 'accessory',
          category: row.sbd_link === 'none' ? 'accessory' : row.sbd_link,
          isCustom: true,
        }));
        const cloudExIds = new Set(cloudExercises.map((e) => e.id));
        const localUnsyncedEx = customExercises.filter((e) => !cloudExIds.has(e.id));
        if (localUnsyncedEx.length > 0) {
          const normalizedEx = localUnsyncedEx.map((e) => ({ ...e, id: isUuid(e.id) ? e.id : newUuid() }));
          await supabase.from('custom_exercises').upsert(
            normalizedEx.map((e) => ({
              id: e.id,
              user_id: user.id,
              name_zh: e.nameZh,
              name_en: e.nameEn,
              category: e.tier,
              sbd_link: e.category === 'accessory' ? 'none' : e.category,
            })),
          );
          if (!cancelled) setCustomExercises([...cloudExercises, ...normalizedEx]);
        } else if (cloudExercises.length > 0) {
          setCustomExercises(cloudExercises);
        }

        // 2. Merge workout_sets grouped by workout_date
        const cloudSetIds = new Set((setRows || []).map((r) => r.id));
        const byDate = new Map<string, LoggedSet[]>();
        for (const r of setRows || []) {
          const dateStr = String(r.workout_date).slice(0, 10);
          const created = r.created_at ? new Date(r.created_at) : null;
          const ts = created
            ? `${String(created.getHours()).padStart(2, '0')}:${String(created.getMinutes()).padStart(2, '0')}`
            : '00:00';
          const wKg = Number(r.weight_kg) || 0;
          const repsVal = Number(r.reps) || 1;
          const rpeVal = Number(r.rpe) || 8;
          const item: LoggedSet = {
            id: r.id,
            exerciseId: r.exercise_id,
            weightKg: wKg,
            reps: repsVal,
            rpe: rpeVal,
            e1rmKg: estimate1RM(wKg, repsVal, rpeVal),
            isWarmup: Boolean(r.is_warmup),
            gear: Array.isArray(r.gear) ? r.gear : [],
            note: r.notes || '',
            timestamp: ts,
          };
          const arr = byDate.get(dateStr) || [];
          arr.push(item);
          byDate.set(dateStr, arr);
        }

        // Push any local-only sets (logged offline before sign-in) up to cloud
        const localToPush: Array<Record<string, unknown>> = [];
        for (const sess of sessions) {
          for (const s of sess.sets) {
            if (!cloudSetIds.has(s.id)) {
              const uid = isUuid(s.id) ? s.id : newUuid();
              const exMeta = [...EXERCISES, ...cloudExercises].find((e) => e.id === s.exerciseId);
              localToPush.push({
                id: uid,
                user_id: user.id,
                workout_date: sess.date,
                exercise_id: s.exerciseId,
                exercise_name: exMeta ? exMeta.nameZh : s.exerciseId,
                lift_group: exMeta ? exMeta.category : 'accessory',
                category: exMeta && exMeta.category !== 'accessory' ? 'main' : 'accessory',
                is_warmup: s.isWarmup,
                weight_kg: s.weightKg,
                reps: s.reps,
                rpe: s.rpe,
                gear: s.gear,
                notes: s.note,
              });
              const arr = byDate.get(sess.date) || [];
              arr.push({ ...s, id: uid });
              byDate.set(sess.date, arr);
            }
          }
        }
        if (localToPush.length > 0) {
          await supabase.from('workout_sets').upsert(localToPush);
        }

        if (!cancelled) {
          const mergedSessions: WorkoutSession[] = Array.from(byDate.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([date, sets]) => ({
              id: `sess-${date}`,
              date,
              blockLabel: `${date.slice(5)} ${isZh ? '訓練' : 'Session'}`,
              sets,
            }));
          setSessions(mergedSessions);
          setSyncStatus('synced');
        }
      } catch {
        if (!cancelled) setSyncStatus('local');
      }
    };

    syncFromCloud();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, hydrated]);

  const allExercises = useMemo<CustomExercise[]>(() => {
    const builtIn: CustomExercise[] = EXERCISES.map((e) => ({
      ...e,
      tier: e.category === 'accessory' ? 'accessory' : 'main',
      isCustom: false,
    }));
    return [...builtIn, ...customExercises];
  }, [customExercises]);

  const mainExercises = useMemo(() => allExercises.filter((e) => e.tier === 'main'), [allExercises]);
  const accessoryExercises = useMemo(() => allExercises.filter((e) => e.tier === 'accessory'), [allExercises]);

  const syncUpsertSets = (dateStr: string, setsToSync: LoggedSet[]) => {
    const supabase = getSupabaseClient();
    if (!supabase || !user || user.id.startsWith('demo-')) return;
    const rows = setsToSync.map((s) => {
      const exMeta = allExercises.find((e) => e.id === s.exerciseId);
      return {
        id: s.id,
        user_id: user.id,
        workout_date: dateStr,
        exercise_id: s.exerciseId,
        exercise_name: exMeta ? exMeta.nameZh : s.exerciseId,
        lift_group: exMeta ? exMeta.category : 'accessory',
        category: exMeta ? exMeta.tier : 'accessory',
        is_warmup: s.isWarmup,
        weight_kg: s.weightKg,
        reps: s.reps,
        rpe: s.rpe,
        gear: s.gear,
        notes: s.note,
      };
    });
    setSyncStatus('syncing');
    supabase
      .from('workout_sets')
      .upsert(rows)
      .then(() => setSyncStatus('synced'));
  };

  const handleAddCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newExName.trim();
    if (!trimmed) return;
    const created: CustomExercise = {
      id: newUuid(),
      nameZh: trimmed,
      nameEn: trimmed,
      tier: newExTier,
      category: newExTier === 'main' ? newExCat : 'accessory',
      isCustom: true,
    };
    setCustomExercises((prev) => [...prev, created]);
    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-')) {
      setSyncStatus('syncing');
      supabase
        .from('custom_exercises')
        .upsert({
          id: created.id,
          user_id: user.id,
          name_zh: created.nameZh,
          name_en: created.nameEn,
          category: created.tier,
          sbd_link: created.category === 'accessory' ? 'none' : created.category,
        })
        .then(() => setSyncStatus('synced'));
    }
    setExerciseId(created.id);
    setNewExName('');
    setShowExModal(false);
    showToast(isZh ? `已新增${newExTier === 'main' ? '主項' : '輔助項'}：${trimmed}` : `Added: ${trimmed}`);
  };

  const handleDeleteCustomExercise = (id: string) => {
    setCustomExercises((prev) => prev.filter((x) => x.id !== id));
    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-') && isUuid(id)) {
      supabase.from('custom_exercises').delete().eq('id', id).eq('user_id', user.id).then(() => {});
    }
    if (exerciseId === id) setExerciseId('comp-squat');
  };

  const allTimeSbdBest = useMemo<SbdBestKg>(() => {
    let squat = 0;
    let bench = 0;
    let deadlift = 0;
    for (const sess of sessions) {
      for (const s of sess.sets) {
        if (s.isWarmup) continue;
        const ex = allExercises.find((e) => e.id === s.exerciseId);
        if (ex?.category === 'squat') squat = Math.max(squat, s.e1rmKg);
        if (ex?.category === 'bench') bench = Math.max(bench, s.e1rmKg);
        if (ex?.category === 'deadlift') deadlift = Math.max(deadlift, s.e1rmKg);
      }
    }
    return {
      squat: roundToNearest(squat || 200, 2.5),
      bench: roundToNearest(bench || 130, 2.5),
      deadlift: roundToNearest(deadlift || 240, 2.5),
    };
  }, [sessions]);

  useEffect(() => {
    onSyncSbdBest?.(allTimeSbdBest);
  }, [allTimeSbdBest, onSyncSbdBest]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (timerSoundEnabled) playRestCompleteBeep();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning, timerSoundEnabled]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2400);
  };

  const sessionByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession>();
    for (const s of sessions) map.set(s.date, s);
    return map;
  }, [sessions]);

  const activeSession: WorkoutSession = useMemo(() => {
    return (
      sessionByDate.get(selectedDate) ?? {
        id: `sess-${selectedDate}`,
        date: selectedDate,
        blockLabel: `${selectedDate} ${isZh ? '訓練' : 'Session'}`,
        sets: [],
      }
    );
  }, [sessionByDate, selectedDate, isZh]);

  const displayWeight = (kg: number) =>
    unit === 'kg' ? `${Number(kg.toFixed(1))} kg` : `${Number(kgToLb(kg).toFixed(1))} lb`;

  const currentWeightKg = unit === 'kg' ? weightInput : lbToKg(weightInput);
  const previewE1rmKg = estimate1RM(currentWeightKg, reps, rpe);

  const openDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    setConfirmDeleteDate(null);
    setShowTemplates(false);
    setViewMode('day');
  };

  const updateSelectedDateSets = (updater: (prev: LoggedSet[]) => LoggedSet[]) => {
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.date === selectedDate);
      if (idx === -1) {
        const nextSets = updater([]);
        const created: WorkoutSession = {
          id: `sess-${selectedDate}-${Date.now()}`,
          date: selectedDate,
          blockLabel: `${selectedDate.slice(5)} ${isZh ? '訓練' : 'Session'}`,
          sets: nextSets,
        };
        return [created, ...prev].sort((a, b) => b.date.localeCompare(a.date));
      }
      return prev.map((s) => (s.date === selectedDate ? { ...s, sets: updater(s.sets) } : s));
    });
  };

  const nowTime = () => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };

  const handleLogSet = () => {
    if (currentWeightKg <= 0 || reps <= 0) return;
    const newSet: LoggedSet = {
      id: newUuid(),
      exerciseId,
      weightKg: Number(currentWeightKg.toFixed(2)),
      reps,
      rpe,
      e1rmKg: estimate1RM(currentWeightKg, reps, rpe),
      isWarmup,
      gear: [...selectedGear],
      note: noteInput.trim(),
      timestamp: nowTime(),
    };
    updateSelectedDateSets((prev) => [newSet, ...prev]);
    syncUpsertSets(selectedDate, [newSet]);
    setNoteInput('');
    if (!isWarmup) {
      setTimerSeconds(180);
      setTimerRunning(true);
    }
    if (!user) {
      onTriggerSoftGate?.({
        titleZh: '已記低第 1 組！3 秒開戶永久雲端同步',
        titleEn: 'First Set Logged! Sync to Cloud in 3s',
        descZh: '你目前喺本機離線試用（IG 瀏覽器關頁容易遺失紀錄）。3 秒免費開戶即可自動備份所有訓練日誌，換機／用 Safari 隨時睇返！',
        descEn: 'Offline logs in IG browser can be lost on close. Create a free account in 3s to sync all sets to the cloud.',
      });
    }
  };

  const handleApplyProgramSchedule = (
    days: GeneratedProgramDay[],
    meta: { programNameZh: string; programNameEn: string; mode: 'merge' | 'replace' },
  ) => {
    if (days.length === 0) return;
    const ts = nowTime();
    const generatedByDate = new Map<string, { blockLabel: string; sets: LoggedSet[] }>();
    const cloudBatchRows: Array<{ dateStr: string; sets: LoggedSet[] }> = [];

    for (const day of days) {
      const mappedSets: LoggedSet[] = day.sets.map((s) => ({
        id: newUuid(),
        exerciseId: s.exerciseId,
        weightKg: s.weightKg,
        reps: s.reps,
        rpe: s.rpe,
        e1rmKg: estimate1RM(s.weightKg, s.reps, s.rpe),
        isWarmup: s.isWarmup,
        gear: [...s.gear],
        note: isZh ? s.noteZh : s.noteEn,
        timestamp: ts,
      }));
      generatedByDate.set(day.date, {
        blockLabel: isZh ? day.dayTitleZh : day.dayTitleEn,
        sets: mappedSets,
      });
      cloudBatchRows.push({ dateStr: day.date, sets: mappedSets });
    }

    setSessions((prev) => {
      const map = new Map<string, WorkoutSession>();
      for (const s of prev) map.set(s.date, s);

      for (const [dateStr, incoming] of generatedByDate.entries()) {
        const existing = map.get(dateStr);
        if (!existing || meta.mode === 'replace') {
          map.set(dateStr, {
            id: `sess-${dateStr}`,
            date: dateStr,
            blockLabel: incoming.blockLabel,
            sets: incoming.sets,
          });
        } else {
          map.set(dateStr, {
            ...existing,
            blockLabel: incoming.blockLabel,
            sets: [...incoming.sets, ...existing.sets],
          });
        }
      }

      return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
    });

    // Batch sync all generated dates to Supabase if logged in
    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-')) {
      setSyncStatus('syncing');
      const datesToReplace = Array.from(generatedByDate.keys());
      const rowsToUpsert = cloudBatchRows.flatMap(({ dateStr, sets }) =>
        sets.map((s) => {
          const exMeta = allExercises.find((e) => e.id === s.exerciseId);
          return {
            id: s.id,
            user_id: user.id,
            workout_date: dateStr,
            exercise_id: s.exerciseId,
            exercise_name: exMeta ? exMeta.nameZh : s.exerciseId,
            lift_group: exMeta ? exMeta.category : 'accessory',
            category: exMeta ? exMeta.tier : 'accessory',
            is_warmup: s.isWarmup,
            weight_kg: s.weightKg,
            reps: s.reps,
            rpe: s.rpe,
            gear: s.gear,
            notes: s.note,
          };
        }),
      );
      const runSync = async () => {
        if (meta.mode === 'replace' && datesToReplace.length > 0) {
          await supabase
            .from('workout_sets')
            .delete()
            .eq('user_id', user.id)
            .in('workout_date', datesToReplace);
        }
        if (rowsToUpsert.length > 0) {
          await supabase.from('workout_sets').upsert(rowsToUpsert);
        }
      };
      runSync()
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('local'));
    }

    // Jump calendar view to the first generated day's month
    const firstDateParts = days[0].date.split('-').map(Number);
    if (firstDateParts.length === 3) {
      setCalYear(firstDateParts[0]);
      setCalMonth(firstDateParts[1] - 1);
    }

    setShowProgramGen(false);
    showToast(
      isZh
        ? `✓ 已生成「${meta.programNameZh}」並填滿未來 ${days.length} 個訓練日！`
        : `✓ Generated "${meta.programNameEn}" across ${days.length} training days!`,
    );

    if (!user) {
      onTriggerSoftGate?.({
        titleZh: `已幫你排好 ${days.length} 日健力課表！3 秒開戶永久雲端保存`,
        titleEn: `${days.length}-Day Program Filled! Save to Cloud in 3s`,
        descZh: '未登入狀態下課表只存喺本機（IG 瀏覽器關頁易遺失）。3 秒免費開戶即永久同步全部課表到雲端，每次入 Gym 直接跟住舉！',
        descEn: 'Offline programs in IG browser can be lost. Create a free account in 3s to sync your full training block to the cloud.',
      });
    }
  };

  const handleDuplicateSet = (setToCopy: LoggedSet) => {
    const copy: LoggedSet = {
      ...setToCopy,
      id: newUuid(),
      timestamp: nowTime(),
    };
    updateSelectedDateSets((prev) => [copy, ...prev]);
    syncUpsertSets(selectedDate, [copy]);
    if (!copy.isWarmup) {
      setTimerSeconds(180);
      setTimerRunning(true);
    }
    showToast(isZh ? '已複製上一組' : 'Set duplicated');
  };

  const handleDeleteSet = (setId: string) => {
    updateSelectedDateSets((prev) => prev.filter((x) => x.id !== setId));
    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-') && isUuid(setId)) {
      setSyncStatus('syncing');
      supabase
        .from('workout_sets')
        .delete()
        .eq('id', setId)
        .eq('user_id', user.id)
        .then(() => setSyncStatus('synced'));
    }
  };

  const handleGenerateBackoff = () => {
    const baseKg = currentWeightKg > 20 ? currentWeightKg : 160;
    const backoffKg = Math.max(20, roundToNearest(baseKg * (1 - backoffDropPct / 100), 2.5));
    setWeightInput(unit === 'kg' ? backoffKg : Number(kgToLb(backoffKg).toFixed(1)));
    setReps((r) => (r <= 2 ? 4 : r));
    setRpe(7.5);
    setIsWarmup(false);
    setNoteInput(`Back-off -${backoffDropPct}%`);
    showToast(
      isZh
        ? `已套用 Back-off (-${backoffDropPct}%)：${displayWeight(backoffKg)}`
        : `Back-off (-${backoffDropPct}%): ${displayWeight(backoffKg)}`,
    );
  };

  const handleDeleteDay = () => {
    if (confirmDeleteDate !== selectedDate) {
      setConfirmDeleteDate(selectedDate);
      return;
    }
    const targetDate = selectedDate;
    setSessions((prev) => prev.filter((s) => s.date !== targetDate));
    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-')) {
      setSyncStatus('syncing');
      supabase
        .from('workout_sets')
        .delete()
        .eq('user_id', user.id)
        .eq('workout_date', targetDate)
        .then(() => setSyncStatus('synced'));
    }
    setConfirmDeleteDate(null);
    setViewMode('calendar');
    showToast(isZh ? `已刪除 ${targetDate} 訓練紀錄` : `Deleted ${targetDate}`);
  };

  const handleApplyTemplate = (templateId: string) => {
    const tpl = PROGRAM_TEMPLATES.find((p) => p.id === templateId);
    if (!tpl) return;
    const ts = nowTime();
    const generated: LoggedSet[] = tpl.sets.map((s) => ({
      id: newUuid(),
      exerciseId: s.exerciseId,
      weightKg: s.weightKg,
      reps: s.reps,
      rpe: s.rpe,
      e1rmKg: estimate1RM(s.weightKg, s.reps, s.rpe),
      isWarmup: false,
      gear: ['belt'],
      note: isZh ? tpl.nameZh : tpl.nameEn,
      timestamp: ts,
    }));
    updateSelectedDateSets((prev) => [...generated, ...prev]);
    syncUpsertSets(selectedDate, generated);
    setShowTemplates(false);
    showToast(isZh ? '已載入課表範本' : 'Template loaded');
  };

  const getExerciseName = (id: string) => {
    const found = allExercises.find((e) => e.id === id);
    return found ? (isZh ? found.nameZh : found.nameEn) : id;
  };

  const handleCopyCoachSummary = async () => {
    const lines = [
      `[${activeSession.blockLabel} | ${activeSession.date}] HKBarbell 訓練報告`,
      ...activeSession.sets
        .slice()
        .reverse()
        .map((s) => {
          const tag = s.isWarmup ? '[熱身W] ' : '';
          const gearStr = s.gear.length ? ` (${s.gear.join(',')})` : '';
          const noteStr = s.note ? ` — ${s.note}` : '';
          return `- ${tag}${getExerciseName(s.exerciseId)}: ${s.weightKg}kg × ${s.reps} @RPE ${s.rpe} (e1RM ${s.e1rmKg}kg)${gearStr}${noteStr}`;
        }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast(isZh ? '已複製訓練摘要，可直接貼上給教練！' : 'Copied coach summary!');
    } catch {
      showToast(isZh ? '請使用 CSV 下載匯出' : 'Use CSV download');
    }
  };

  const handleExportCsv = () => {
    const header = 'Date,Block,Exercise,Type,Weight_KG,Reps,RPE,e1RM_KG,Gear,Note';
    const rows: string[] = [];
    for (const sess of sessions) {
      for (const s of sess.sets) {
        rows.push(
          [
            sess.date,
            `"${sess.blockLabel}"`,
            `"${getExerciseName(s.exerciseId)}"`,
            s.isWarmup ? 'Warmup' : 'Working',
            s.weightKg,
            s.reps,
            s.rpe,
            s.e1rmKg,
            `"${s.gear.join(';')}"`,
            `"${(s.note || '').replace(/"/g, '""')}"`,
          ].join(','),
        );
      }
    }
    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hkbarbell-training-log.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isZh ? '已下載 CSV 訓練紀錄' : 'CSV exported');
  };

  // Previous best for selected exercise (strictly before selectedDate or other session)
  const previousBest = useMemo(() => {
    for (const sess of sessions) {
      if (sess.date === selectedDate) continue;
      const matches = sess.sets.filter((s) => s.exerciseId === exerciseId && !s.isWarmup);
      if (matches.length > 0) {
        const best = matches.reduce((a, b) => (b.e1rmKg > a.e1rmKg ? b : a));
        return { date: sess.date, set: best };
      }
    }
    return null;
  }, [sessions, selectedDate, exerciseId]);

  // Day stats
  const dayStats = useMemo(() => {
    const working = activeSession.sets.filter((s) => !s.isWarmup);
    const volumeKg = working.reduce((sum, s) => sum + s.weightKg * s.reps, 0);
    const avgRpe = working.length > 0 ? working.reduce((sum, s) => sum + s.rpe, 0) / working.length : 0;
    const bestE1rmByEx: Record<string, number> = {};
    for (const s of working) {
      bestE1rmByEx[s.exerciseId] = Math.max(bestE1rmByEx[s.exerciseId] ?? 0, s.e1rmKg);
    }
    return { volumeKg, workingCount: working.length, avgRpe, bestE1rmByEx };
  }, [activeSession.sets]);

  // Month calendar cells (Monday-first grid)
  const calendarGrid = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const startOffset = (firstDay.getUTCDay() + 6) % 7; // 0 = Monday ... 6 = Sunday
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${calYear}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [calYear, calMonth]);

  // Monthly stats
  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const monthStats = useMemo(() => {
    let trainedDays = 0;
    let sbdDays = 0;
    let monthVolKg = 0;
    for (const sess of sessions) {
      if (!sess.date.startsWith(monthPrefix) || sess.sets.length === 0) continue;
      trainedDays++;
      const cats = new Set<string>();
      for (const s of sess.sets) {
        const ex = allExercises.find((e) => e.id === s.exerciseId);
        if (ex) cats.add(ex.category);
        if (!s.isWarmup) monthVolKg += s.weightKg * s.reps;
      }
      if (cats.has('squat') && cats.has('bench') && cats.has('deadlift')) sbdDays++;
    }
    return { trainedDays, sbdDays, monthVolKg };
  }, [sessions, monthPrefix]);

  const trendPoints = useMemo(() => {
    return sessions
      .filter((s) => s.sets.length > 0)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-8)
      .map((sess) => {
        const bestByCat = (cat: 'squat' | 'bench' | 'deadlift') => {
          let max = 0;
          for (const s of sess.sets) {
            if (s.isWarmup) continue;
            const ex = allExercises.find((e) => e.id === s.exerciseId);
            if (ex?.category === cat) max = Math.max(max, s.e1rmKg);
          }
          return max || null;
        };
        return {
          label: sess.date.slice(5),
          squat: bestByCat('squat'),
          bench: bestByCat('bench'),
          deadlift: bestByCat('deadlift'),
        };
      });
  }, [sessions]);

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const toggleGear = (id: string) =>
    setSelectedGear((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(d.getUTCFullYear());
    setCalMonth(d.getUTCMonth());
  };

  // =========================================================================
  // LAYER 1: CALENDAR OVERVIEW
  // =========================================================================
  if (viewMode === 'calendar') {
    const weekHeaders = isZh ? ['一', '二', '三', '四', '五', '六', '日'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-white">{t.train.title}</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isCloudUser
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-white/5 text-[#9aa3b2]'
                }`}
              >
                {isCloudUser ? <Cloud className="h-3 w-3" /> : <CloudOff className="h-3 w-3" />}
                {syncStatus === 'syncing'
                  ? isZh
                    ? '雲端同步中...'
                    : 'Syncing...'
                  : syncStatus === 'synced'
                    ? isZh
                      ? '雲端已同步'
                      : 'Cloud Synced'
                    : isZh
                      ? '本機離線儲存'
                      : 'Local Offline'}
              </span>
            </div>
            <p className="mt-1 text-sm text-[#9aa3b2]">
              {isZh ? '點擊日曆日期進入記錄，當日完成訓練自動變綠格' : 'Tap any date to log sets — trained days turn green'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="btn-open-program-gen"
              onClick={() => setShowProgramGen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              {isZh ? '一鍵生成健力課表' : 'Auto-Generate Program'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => openDate(todayStr)}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              <Dumbbell className="h-3.5 w-3.5" />
              {isZh ? `今日開操 (${todayStr.slice(5)})` : `Train Today (${todayStr.slice(5)})`}
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300">
            <Check className="h-3.5 w-3.5" />
            {toastMsg}
          </div>
        )}

        {/* First-time Empty State Quick-Start CTA */}
        {sessions.length === 0 && (
          <div className="rounded-xl border border-red-500/30 bg-gradient-to-r from-red-600/15 via-[#171b22] to-[#171b22] p-4 space-y-3">
            <div>
              <div className="text-sm font-bold text-white">
                {isZh ? '30 秒開始記錄，或一鍵生成 3–6 週經典健力課表' : 'Start Logging or Auto-Fill a 3–6 Week Program'}
              </div>
              <p className="mt-0.5 text-xs text-[#9aa3b2]">
                {isZh
                  ? '輸入 1RM 自動生成 Candito 6W、5/3/1、Smolov Jr 或賽前 Peaking 填滿日曆；亦可即時記錄今日 SBD。'
                  : 'Generate Candito 6W, 5/3/1, Smolov Jr or Meet Peaking directly onto your calendar, or log today right away.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowProgramGen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                {isZh ? '✨ 一鍵生成健力課表（自動填日曆）' : '✨ Auto-Generate Classic Program'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExerciseId('comp-squat');
                  openDate(todayStr);
                }}
                className="btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                {isZh ? '今日開操：比賽深蹲' : 'Start Squat Today'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExerciseId('comp-bench');
                  openDate(todayStr);
                }}
                className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                {isZh ? '今日開操：比賽臥推' : 'Start Bench Today'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExerciseId('comp-deadlift');
                  openDate(todayStr);
                }}
                className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                {isZh ? '今日開操：比賽硬舉' : 'Start Deadlift Today'}
              </button>
            </div>
          </div>
        )}

        {/* Calendar Card */}
        <div className="surface-card rounded-xl p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="btn-secondary rounded-lg p-2"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="font-mono-num text-base font-bold text-white">
              {isZh ? `${calYear} 年 ${calMonth + 1} 月` : `${calYear}-${String(calMonth + 1).padStart(2, '0')}`}
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="btn-secondary rounded-lg p-2"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[#9aa3b2]">
            {weekHeaders.map((w, i) => (
              <div key={i} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarGrid.map((cell, idx) => {
              if (!cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
              }
              const sess = sessionByDate.get(cell.dateStr);
              const hasWorkout = Boolean(sess && sess.sets.length > 0);
              const isToday = cell.dateStr === todayStr;

              const cats = new Set<string>();
              if (sess) {
                for (const s of sess.sets) {
                  const ex = allExercises.find((e) => e.id === s.exerciseId);
                  if (ex) cats.add(ex.category);
                }
              }
              const hasSq = cats.has('squat');
              const hasBp = cats.has('bench');
              const hasDl = cats.has('deadlift');
              const isSbdDay = hasSq && hasBp && hasDl;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => openDate(cell.dateStr!)}
                  className={`relative flex h-14 flex-col items-center justify-between rounded-xl border p-1.5 transition sm:h-16 ${
                    hasWorkout
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-white hover:bg-emerald-500/30'
                      : 'border-white/8 bg-[#0f1217] text-[#9aa3b2] hover:border-white/25 hover:text-white'
                  } ${isToday ? 'ring-2 ring-red-500/80' : ''}`}
                >
                  {isSbdDay && (
                    <span className="absolute right-1 top-1 rounded bg-emerald-400/25 px-1 text-[8px] font-extrabold tracking-tight text-emerald-200">
                      SBD
                    </span>
                  )}
                  <span className="font-mono-num text-xs font-bold sm:text-sm">{cell.dayNum}</span>
                  {/* S/B/D micro dots */}
                  <div className="flex h-2 items-center justify-center gap-1">
                    {hasSq && <span className="h-1.5 w-1.5 rounded-full bg-red-500" title="Squat" />}
                    {hasBp && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" title="Bench" />}
                    {hasDl && <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" title="Deadlift" />}
                    {hasWorkout && !hasSq && !hasBp && !hasDl && (
                      <span className="h-1.5 w-1.5 rounded-full bg-white/80" title="Accessory" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-white/5 pt-3 text-xs text-[#9aa3b2]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-emerald-500/60 bg-emerald-500/25" />
              {isZh ? '已訓練' : 'Trained'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              {t.common.squat}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              {t.common.bench}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-yellow-400" />
              {t.common.deadlift}
            </span>
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
              SBD = {isZh ? '三項全練' : 'All 3 Lifts'}
            </span>
          </div>
        </div>

        {/* Monthly Summary Strip */}
        <div className="grid grid-cols-3 gap-3">
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">{isZh ? '本月出勤日數' : 'Days Trained'}</div>
            <div className="font-mono-num mt-1 text-xl font-bold text-emerald-400">
              {monthStats.trainedDays}{' '}
              <span className="text-xs font-normal text-[#9aa3b2]">
                ({monthStats.sbdDays} SBD)
              </span>
            </div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">{isZh ? '本月有效訓練量' : 'Month Volume'}</div>
            <div className="font-mono-num mt-1 text-xl font-bold text-white">
              {unit === 'kg'
                ? `${Math.round(monthStats.monthVolKg).toLocaleString()} kg`
                : `${Math.round(kgToLb(monthStats.monthVolKg)).toLocaleString()} lb`}
            </div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">{isZh ? '最佳 SBD (已同步)' : 'Best SBD (Synced)'}</div>
            <div className="font-mono-num mt-1 text-xs font-bold leading-relaxed sm:text-sm">
              <span className="text-red-400">{allTimeSbdBest.squat}</span> /{' '}
              <span className="text-blue-400">{allTimeSbdBest.bench}</span> /{' '}
              <span className="text-yellow-400">{allTimeSbdBest.deadlift}</span>
            </div>
          </div>
        </div>

        {/* SBD Trend Chart */}
        <div className="surface-card rounded-xl p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-red-500" />
              <h2 className="text-base font-semibold text-white">
                {isZh ? 'SBD 預估 1RM 週期趨勢圖' : 'SBD Est. 1RM Progression'}
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-red-400">● {t.common.squat}</span>
              <span className="text-blue-400">● {t.common.bench}</span>
              <span className="text-yellow-400">● {t.common.deadlift}</span>
            </div>
          </div>
          <SbdTrendChart points={trendPoints} />
        </div>

        {/* Classic Powerlifting Multi-Week Program Generator Modal */}
        {showProgramGen && (
          <ProgramGeneratorModal
            locale={locale}
            unit={unit}
            defaultStartDate={todayStr}
            defaultSbdKg={allTimeSbdBest}
            onClose={() => setShowProgramGen(false)}
            onApplySchedule={handleApplyProgramSchedule}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // LAYER 2: FOCUSED DAILY WORKOUT DETAIL
  // =========================================================================
  return (
    <div className="space-y-4">
      {/* Top Bar: Back to Calendar + Day Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isZh ? '返回日曆' : 'Calendar'}
          </button>
          <div>
            <h1 className="font-mono-num text-lg font-bold text-white">{selectedDate}</h1>
            <div className="text-xs text-[#9aa3b2]">{activeSession.blockLabel}</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setShowTemplates((v) => !v)}
            className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
          >
            <Layers className="h-3.5 w-3.5 text-blue-400" />
            {isZh ? '課表範本' : 'Templates'}
          </button>
          <button
            type="button"
            onClick={handleCopyCoachSummary}
            className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
          >
            <Share2 className="h-3.5 w-3.5" />
            {isZh ? '給教練' : 'Coach'}
          </button>
          {activeSession.sets.length > 0 && (
            <button
              type="button"
              onClick={handleDeleteDay}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                confirmDeleteDate === selectedDate
                  ? 'bg-red-600 text-white'
                  : 'btn-secondary text-[#9aa3b2] hover:text-red-400'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmDeleteDate === selectedDate
                ? isZh
                  ? '確認刪除？'
                  : 'Confirm?'
                : isZh
                  ? '刪除本日'
                  : 'Delete'}
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300">
          <Check className="h-3.5 w-3.5" />
          {toastMsg}
        </div>
      )}

      {/* Collapsible Templates Drawer */}
      {showTemplates && (
        <div className="surface-card rounded-xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">{t.train.programs}</h2>
            <button
              type="button"
              onClick={() => setShowTemplates(false)}
              className="text-xs text-[#9aa3b2] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {PROGRAM_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="surface-inset flex flex-col justify-between rounded-lg p-3">
                <div>
                  <div className="text-xs font-bold text-white">{isZh ? tpl.nameZh : tpl.nameEn}</div>
                  <div className="mt-1 text-[11px] text-[#9aa3b2]">{isZh ? tpl.descZh : tpl.descEn}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate(tpl.id)}
                  className="btn-secondary mt-3 w-full rounded-md py-1.5 text-xs font-semibold"
                >
                  {t.train.applyProgram}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact Slim Rest Timer Bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Clock className="h-4 w-4 text-red-500" />
          <span
            className={`font-mono-num text-xl font-bold ${
              timerSeconds === 0 ? 'text-red-500' : 'text-white'
            }`}
          >
            {formatTimer(timerSeconds)}
          </span>
          <div className="hidden gap-1 sm:flex">
            {[120, 180, 300].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  setTimerSeconds(sec);
                  setTimerRunning(false);
                }}
                className="btn-secondary font-mono-num rounded px-2 py-0.5 text-[11px]"
              >
                {sec / 60}:00
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTimerSeconds((s) => s + 30)}
              className="btn-secondary font-mono-num rounded px-2 py-0.5 text-[11px]"
            >
              +30s
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTimerRunning((r) => !r)}
            className="btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
          >
            {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {timerRunning ? t.train.pause : t.train.start}
          </button>
          <button
            type="button"
            onClick={() => setTimerSoundEnabled((v) => !v)}
            className={`btn-secondary rounded-lg p-1.5 ${timerSoundEnabled ? 'text-white' : 'text-[#6b7485]'}`}
            title={isZh ? (timerSoundEnabled ? '提示音已開啟' : '提示音已靜音') : timerSoundEnabled ? 'Sound On' : 'Muted'}
            aria-label="Toggle timer sound"
          >
            {timerSoundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setTimerSeconds(180);
            }}
            className="btn-secondary rounded-lg p-1.5"
            aria-label="Reset timer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Focused Set Logger */}
      <div className="surface-card space-y-3.5 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-white">{t.train.logSet}</h2>
            <div className="flex rounded-lg border border-white/10 bg-[#0f1217] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setIsWarmup(false)}
                className={`rounded-md px-2.5 py-1 ${!isWarmup ? 'bg-red-600 text-white' : 'text-[#9aa3b2]'}`}
              >
                {isZh ? '工作組' : 'Working'}
              </button>
              <button
                type="button"
                onClick={() => setIsWarmup(true)}
                className={`rounded-md px-2.5 py-1 ${isWarmup ? 'bg-amber-500 text-black' : 'text-[#9aa3b2]'}`}
              >
                {isZh ? '熱身 W' : 'Warm W'}
              </button>
            </div>
          </div>
          <span className="font-mono-num rounded-md bg-white/5 px-2.5 py-1 text-xs text-[#9aa3b2]">
            {t.common.e1rm}: <strong className="text-white">{displayWeight(previewE1rmKg)}</strong>
          </span>
        </div>

        {previousBest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-1.5 text-xs">
            <span className="text-blue-300">
              {isZh ? '上次最佳' : 'Last Best'} ({previousBest.date.slice(5)}):{' '}
              <strong className="font-mono-num text-white">
                {displayWeight(previousBest.set.weightKg)} × {previousBest.set.reps} @{previousBest.set.rpe}
              </strong>
            </span>
            <span className="font-mono-num text-blue-200">e1RM {displayWeight(previousBest.set.e1rmKg)}</span>
          </div>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-[#9aa3b2]">
            <span>{t.train.exercise}</span>
            <button
              type="button"
              onClick={() => setShowExModal(true)}
              className="inline-flex items-center gap-1 font-semibold text-red-400 hover:text-red-300"
            >
              <Plus className="h-3.5 w-3.5" />
              {isZh ? '自訂動作' : 'Custom Exercise'}
            </button>
          </div>
          <select
            value={exerciseId}
            onChange={(e) => setExerciseId(e.target.value)}
            className="input-iron w-full rounded-lg px-3 py-2.5 text-sm font-medium"
          >
            <optgroup label={isZh ? '── 主項 (Main Lifts) ──' : '── Main Lifts ──'} className="bg-[#15181e]">
              {mainExercises.map((ex) => (
                <option key={ex.id} value={ex.id} className="bg-[#15181e]">
                  {isZh ? ex.nameZh : ex.nameEn}
                </option>
              ))}
            </optgroup>
            <optgroup label={isZh ? '── 輔助項 (Accessories) ──' : '── Accessories ──'} className="bg-[#15181e]">
              {accessoryExercises.map((ex) => (
                <option key={ex.id} value={ex.id} className="bg-[#15181e]">
                  {isZh ? ex.nameZh : ex.nameEn}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-[#9aa3b2]">
            <span>
              {t.common.weight} ({unit.toUpperCase()})
            </span>
            <button
              type="button"
              onClick={() => setPlateModalKg(currentWeightKg)}
              className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300"
            >
              <Disc className="h-3.5 w-3.5" />
              {isZh ? '查看槓片配重' : 'View Plates'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWeightInput((w) => Math.max(0, Number((w - 2.5).toFixed(1))))}
              className="btn-secondary font-mono-num rounded-lg px-3.5 py-2.5 text-sm font-semibold"
            >
              -2.5
            </button>
            <input
              type="number"
              step="2.5"
              min="0"
              value={weightInput}
              onChange={(e) => setWeightInput(Number(e.target.value))}
              className="input-iron font-mono-num w-full rounded-lg px-3 py-2.5 text-center text-lg font-bold"
            />
            <button
              type="button"
              onClick={() => setWeightInput((w) => Number((w + 2.5).toFixed(1)))}
              className="btn-secondary font-mono-num rounded-lg px-3.5 py-2.5 text-sm font-semibold"
            >
              +2.5
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <input
            type="number"
            min="1"
            max="20"
            value={reps}
            onChange={(e) => setReps(Math.max(1, Number(e.target.value)))}
            aria-label="Reps"
            className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-center text-base font-bold"
          />
          <select
            value={rpe}
            onChange={(e) => setRpe(Number(e.target.value))}
            aria-label="RPE"
            className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-center text-base font-bold"
          >
            {[6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => (
              <option key={v} value={v} className="bg-[#15181e]">
                RPE {v}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {GEAR_OPTIONS.map((g) => {
            const active = selectedGear.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggleGear(g.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? 'border-red-500/60 bg-red-600/20 text-white'
                    : 'border-white/10 bg-[#0f1217] text-[#9aa3b2]'
                }`}
              >
                {isZh ? g.zh : g.en}
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder={isZh ? '技術備註（例：落底穩、停頓足 1 秒）' : 'Tech note (e.g. solid pause)'}
          className="input-iron w-full rounded-lg px-3 py-2 text-xs"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleLogSet}
            className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            {t.train.logSet}
          </button>
          <div className="flex items-center overflow-hidden rounded-lg border border-white/10 bg-[#0f1217]">
            <select
              value={backoffDropPct}
              onChange={(e) => setBackoffDropPct(Number(e.target.value))}
              className="font-mono-num bg-transparent px-2 py-2 text-xs font-bold text-[#9aa3b2] outline-none"
            >
              {[10, 12, 15].map((p) => (
                <option key={p} value={p} className="bg-[#15181e]">
                  -{p}%
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleGenerateBackoff}
              className="border-l border-white/10 bg-[#1c2028] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#232833]"
            >
              Back-off
            </button>
          </div>
        </div>
      </div>

      {/* Day's Logged Sets */}
      <div className="surface-card rounded-xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            {isZh ? '當日組數' : 'Sets Logged'} ({activeSession.sets.length})
          </h2>
          <div className="font-mono-num flex gap-3 text-xs text-[#9aa3b2]">
            <span>
              {isZh ? '有效量' : 'Vol'}: <strong className="text-white">{Math.round(dayStats.volumeKg)}kg</strong>
            </span>
            <span>
              {isZh ? '平均 RPE' : 'Avg RPE'}:{' '}
              <strong className="text-blue-400">{dayStats.avgRpe ? dayStats.avgRpe.toFixed(1) : '—'}</strong>
            </span>
          </div>
        </div>

        {activeSession.sets.length === 0 ? (
          <div className="surface-inset rounded-lg py-8 text-center text-sm text-[#6b7485]">
            {t.train.noSets}
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {activeSession.sets.map((s) => {
              const isBest = !s.isWarmup && dayStats.bestE1rmByEx[s.exerciseId] === s.e1rmKg;
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {s.isWarmup && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                          W
                        </span>
                      )}
                      <span className="text-sm font-semibold text-white">{getExerciseName(s.exerciseId)}</span>
                      {isBest && (
                        <span className="inline-flex items-center gap-1 rounded bg-yellow-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-yellow-400">
                          <Trophy className="h-3 w-3" />
                          PR
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#9aa3b2]">
                      <span className="font-mono-num">
                        {s.timestamp} · e1RM {displayWeight(s.e1rmKg)}
                      </span>
                      {s.gear.map((gId) => {
                        const found = GEAR_OPTIONS.find((x) => x.id === gId);
                        return (
                          <span
                            key={gId}
                            className="rounded border border-white/10 bg-[#0f1217] px-1.5 py-0.5 text-[10px]"
                          >
                            {found ? (isZh ? found.zh : found.en) : gId}
                          </span>
                        );
                      })}
                      {s.note && <span className="text-[#c7cfdc]">「{s.note}」</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlateModalKg(s.weightKg)}
                      className="font-mono-num rounded-lg border border-white/10 bg-[#0f1217] px-2.5 py-1 text-xs font-bold text-white hover:border-blue-500/50"
                    >
                      {displayWeight(s.weightKg)} × {s.reps}{' '}
                      <span className="font-normal text-[#9aa3b2]">@{s.rpe}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateSet(s)}
                      className="rounded-md p-1.5 text-[#9aa3b2] hover:bg-white/10 hover:text-white"
                      title={isZh ? '複製此組' : 'Duplicate'}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSet(s.id)}
                      className="rounded-md p-1.5 text-[#6b7485] hover:bg-red-500/10 hover:text-red-400"
                      aria-label="Delete set"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Exercise Modal */}
      {showExModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-card w-full max-w-md space-y-4 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {isZh ? '自訂訓練動作' : 'Custom Exercises'}
              </h3>
              <button
                type="button"
                onClick={() => setShowExModal(false)}
                className="rounded p-1 text-[#9aa3b2] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomExercise} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#9aa3b2]">
                  {isZh ? '動作名稱' : 'Exercise Name'}
                </label>
                <input
                  required
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  placeholder={isZh ? '例：前蹲 Front Squat、面拉 Face Pull' : 'e.g. Front Squat, Face Pull'}
                  className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#9aa3b2]">
                  {isZh ? '動作分類' : 'Classification'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewExTier('main')}
                    className={`rounded-lg py-2 text-xs font-bold ${
                      newExTier === 'main' ? 'bg-red-600 text-white' : 'btn-secondary'
                    }`}
                  >
                    {isZh ? '主項 (Main Lift)' : 'Main Lift'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewExTier('accessory')}
                    className={`rounded-lg py-2 text-xs font-bold ${
                      newExTier === 'accessory' ? 'bg-blue-600 text-white' : 'btn-secondary'
                    }`}
                  >
                    {isZh ? '輔助項 (Accessory)' : 'Accessory'}
                  </button>
                </div>
              </div>

              {newExTier === 'main' && (
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">
                    {isZh ? '歸屬三項（連動日曆色點與趨勢圖）' : 'Linked SBD Lift (Calendar dot & trend)'}
                  </label>
                  <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
                    {(
                      [
                        { id: 'squat', label: t.common.squat, dot: 'bg-red-500' },
                        { id: 'bench', label: t.common.bench, dot: 'bg-blue-500' },
                        { id: 'deadlift', label: t.common.deadlift, dot: 'bg-yellow-400' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNewExCat(c.id)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 ${
                          newExCat === c.id
                            ? 'border-white bg-white/10 text-white'
                            : 'border-white/10 bg-[#0f1217] text-[#9aa3b2]'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${c.dot}`} />
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button type="submit" className="btn-primary w-full rounded-lg py-2.5 text-xs font-semibold">
                + {isZh ? '新增動作' : 'Add Exercise'}
              </button>
            </form>

            {customExercises.length > 0 && (
              <div className="border-t border-white/10 pt-3">
                <div className="mb-2 text-xs font-semibold text-[#9aa3b2]">
                  {isZh ? '已自訂動作' : 'Your Custom Exercises'} ({customExercises.length})
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {customExercises.map((cx) => (
                    <div
                      key={cx.id}
                      className="surface-inset flex items-center justify-between rounded-lg px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            cx.tier === 'main'
                              ? 'bg-red-600/20 text-red-400'
                              : 'bg-blue-600/20 text-blue-400'
                          }`}
                        >
                          {cx.tier === 'main' ? (isZh ? '主項' : 'Main') : isZh ? '輔助' : 'Acc'}
                        </span>
                        <span className="font-medium text-white">{cx.nameZh}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomExercise(cx.id)}
                        className="text-[#6b7485] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Plate Modal */}
      {plateModalKg !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-card w-full max-w-lg rounded-xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {isZh ? 'IPF 校準槓片速查' : 'Quick Plate Loader'} ·{' '}
                <span className="font-mono-num text-red-400">{plateModalKg} kg</span>
              </h3>
              <button
                type="button"
                onClick={() => setPlateModalKg(null)}
                className="rounded p-1 text-[#9aa3b2] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs text-[#d4dae4]">
              <input
                type="checkbox"
                checked={plateModalCollars}
                onChange={(e) => setPlateModalCollars(e.target.checked)}
                className="h-4 w-4 accent-red-600"
              />
              {isZh ? '包含 2.5kg × 2 比賽鎖扣 (+5 kg)' : 'Include 2.5kg Competition Collars (+5 kg)'}
            </label>
            {(() => {
              const res = calculatePlateLoad(plateModalKg, {
                barWeightKg: 20,
                includeCompetitionCollars: plateModalCollars,
              });
              return (
                <div className="surface-inset rounded-xl p-5">
                  <div className="flex min-h-[120px] items-center justify-center overflow-x-auto">
                    <div className="h-3 w-12 rounded-l bg-gradient-to-b from-zinc-400 to-zinc-600" />
                    <div className="h-8 w-2.5 rounded-sm bg-gradient-to-b from-zinc-300 to-zinc-500" />
                    <div className="flex items-center gap-[3px] px-[2px]">
                      {res.perSideFlat.map((p, i) => (
                        <div
                          key={`${p.weightKg}-${i}`}
                          style={{
                            backgroundColor: p.colorHex,
                            color: p.textColorHex,
                            height: `${Math.round(p.diameterRatio * 110)}px`,
                            width: `${p.thicknessPx}px`,
                          }}
                          className="font-mono-num flex items-center justify-center rounded-[2px] border border-black/30 text-[10px] font-bold"
                        >
                          <span className="-rotate-90">{p.label}</span>
                        </div>
                      ))}
                      {plateModalCollars && (
                        <div className="font-mono-num flex h-10 w-5 items-center justify-center rounded-[2px] bg-zinc-700 text-[9px] font-bold text-white">
                          <span className="-rotate-90">2.5</span>
                        </div>
                      )}
                    </div>
                    <div className="h-4 w-12 rounded-r bg-gradient-to-b from-zinc-400 to-zinc-600" />
                  </div>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {res.perSide.map(({ plate, count }) => (
                      <span
                        key={plate.weightKg}
                        className="font-mono-num inline-flex items-center gap-1.5 rounded bg-[#171b22] px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: plate.colorHex }} />
                        {plate.label}kg × {count}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

function SbdTrendChart({
  points,
}: {
  points: Array<{ label: string; squat: number | null; bench: number | null; deadlift: number | null }>;
}) {
  const allVals = points
    .flatMap((p) => [p.squat, p.bench, p.deadlift])
    .filter((v): v is number => v !== null && v > 0);
  if (allVals.length === 0) return null;

  const minV = Math.max(0, Math.floor((Math.min(...allVals) - 20) / 10) * 10);
  const maxV = Math.ceil((Math.max(...allVals) + 20) / 10) * 10;
  const W = 560;
  const H = 175;
  const padL = 44;
  const padR = 20;
  const padT = 16;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yFor = (v: number) => padT + plotH - ((v - minV) / Math.max(1, maxV - minV)) * plotH;

  const series = [
    { key: 'squat' as const, color: '#dc2626' },
    { key: 'bench' as const, color: '#2563eb' },
    { key: 'deadlift' as const, color: '#eab308' },
  ];

  return (
    <div className="surface-inset overflow-x-auto rounded-xl p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full min-w-[340px]">
        {[0, 0.5, 1].map((frac) => {
          const val = Math.round(minV + frac * (maxV - minV));
          const y = yFor(val);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#9aa3b2" fontSize="11">
                {val}
              </text>
            </g>
          );
        })}
        {points.map((p, i) => (
          <text key={p.label + i} x={xFor(i)} y={H - 8} textAnchor="middle" fill="#9aa3b2" fontSize="11">
            {p.label}
          </text>
        ))}
        {series.map(({ key, color }) => {
          const coords = points
            .map((p, i) => (p[key] !== null ? { x: xFor(i), y: yFor(p[key] as number) } : null))
            .filter((c): c is { x: number; y: number } => c !== null);
          const d = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
          return (
            <g key={key}>
              {d && <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />}
              {coords.map((c, idx) => (
                <circle key={idx} cx={c.x} cy={c.y} r="4" fill={color} stroke="#0f1217" strokeWidth="1.5" />
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
