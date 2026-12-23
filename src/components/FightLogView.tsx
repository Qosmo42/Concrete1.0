import { useMemo, useState } from "react";
import { Check, Flame, Trash2 } from "lucide-react";
import type { FightActivityType, FightSession } from "../types";
import { formatShortDate, makeId } from "../lib/date";
import { parseNum } from "../lib/macros";
import { FIGHT_ACTIVITIES, fightActivityLabel } from "../lib/planner";

interface FightLogViewProps {
  selectedDate: string;
  fightSessions: FightSession[];
  onAddFightSession: (session: FightSession) => void;
  onDeleteFightSession: (id: string) => void;
}

export function FightLogView({
  selectedDate,
  fightSessions,
  onAddFightSession,
  onDeleteFightSession,
}: FightLogViewProps) {
  const [activity, setActivity] = useState<FightActivityType>("sparring");
  const [durationText, setDurationText] = useState("45");
  const [rounds, setRounds] = useState("");
  const [rpe, setRpe] = useState(8);
  const [notes, setNotes] = useState("");

  const durationMin = Math.max(0, parseNum(durationText) || 0);

  const daySessions = useMemo(
    () =>
      fightSessions
        .filter((f) => f.date === selectedDate)
        .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
    [fightSessions, selectedDate]
  );

  const recentHistory = useMemo(
    () =>
      [...fightSessions]
        .sort((a, b) => b.date.localeCompare(a.date) || b.loggedAt.localeCompare(a.loggedAt))
        .slice(0, 12),
    [fightSessions]
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (durationMin <= 0) return;
    onAddFightSession({
      id: makeId("fgt"),
      date: selectedDate,
      activity,
      durationMin,
      rounds: rounds.trim() || undefined,
      rpe,
      notes: notes.trim() || undefined,
      loggedAt: new Date().toISOString(),
    });
    setRounds("");
    setNotes("");
  }

  return (
    <div className="space-y-4">
      {/* Quick Logger Form */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-3.5 rounded-2xl border border-[#E2E5E0] bg-white p-4"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EC] text-[#E64815]">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#0E1111]">
              Log Fight &amp; Conditioning
            </h2>
            <div className="text-[11px] text-[#5A6260]">
              Sparring, bag work, grappling, conditioning &amp; cardio
            </div>
          </div>
        </div>

        {/* Activity Chips */}
        <div className="flex flex-wrap gap-1.5">
          {FIGHT_ACTIVITIES.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setActivity(a.id)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                activity === a.id
                  ? "bg-[#111414] text-white"
                  : "border border-[#E2E5E0] bg-[#F5F6F4] text-[#0E1111]"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        {/* Duration & Rounds */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
              Duration (min)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={durationText}
              onChange={(e) => setDurationText(e.target.value)}
              placeholder="45"
              className="w-full rounded-xl border border-[#D4D9D3] bg-[#F9FAF8] px-3 py-2.5 font-mono-num text-sm font-semibold text-[#0E1111] focus:border-[#E64815] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
              Rounds (optional)
            </label>
            <input
              type="text"
              value={rounds}
              onChange={(e) => setRounds(e.target.value)}
              placeholder="e.g. 6 × 3m"
              className="w-full rounded-xl border border-[#D4D9D3] bg-[#F9FAF8] px-3 py-2.5 font-mono-num text-sm font-semibold text-[#0E1111] placeholder:font-sans placeholder:font-normal focus:border-[#E64815] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Intensity / RPE 1-10 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
              Intensity / RPE
            </span>
            <span className="font-mono-num text-xs font-bold text-[#E64815]">{rpe} / 10</span>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setRpe(val)}
                className={`rounded-lg py-2 font-mono-num text-xs font-bold ${
                  rpe === val
                    ? "bg-[#E64815] text-white"
                    : "border border-[#E2E5E0] bg-[#F5F6F4] text-[#5A6260]"
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Notes */}
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
            Notes (optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Hard boxing rounds, felt sharp"
            className="w-full rounded-xl border border-[#D4D9D3] bg-[#F9FAF8] px-3 py-2 text-sm text-[#0E1111] focus:border-[#E64815] focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={durationMin <= 0}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40"
        >
          <Check className="h-4 w-4" />
          Log {fightActivityLabel(activity)} ({durationMin} min)
        </button>
      </form>

      {/* Logged on Selected Date */}
      {daySessions.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#5A6260]">
            Logged on {formatShortDate(selectedDate)} ({daySessions.length})
          </h3>
          <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-2xl border border-[#E2E5E0] bg-white">
            {daySessions.map((s) => (
              <div key={s.id} className="flex items-start justify-between gap-2 px-3.5 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#0E1111]">
                      {fightActivityLabel(s.activity)}
                    </span>
                    <span className="rounded-md bg-[#FFF1EC] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#C23B0E]">
                      RPE {s.rpe}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono-num text-xs text-[#5A6260]">
                    {s.durationMin} min{s.rounds ? ` · ${s.rounds}` : ""}
                  </div>
                  {s.notes && <p className="mt-1 text-xs text-[#5A6260]">{s.notes}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteFightSession(s.id)}
                  aria-label={`Delete ${fightActivityLabel(s.activity)}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5A6260] active:text-[#C81E1E]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Fight History */}
      {recentHistory.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#5A6260]">
            Recent Fight &amp; Conditioning ({recentHistory.length})
          </h3>
          <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-2xl border border-[#E2E5E0] bg-white">
            {recentHistory.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xs font-semibold text-[#5A6260]">
                      {formatShortDate(s.date)}
                    </span>
                    <span className="truncate text-sm font-semibold text-[#0E1111]">
                      {fightActivityLabel(s.activity)}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] text-[#5A6260]">
                    {s.durationMin}m{s.rounds ? ` · ${s.rounds}` : ""} · RPE {s.rpe}/10
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteFightSession(s.id)}
                  aria-label="Delete session"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7D8582] active:text-[#C81E1E]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
