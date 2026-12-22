import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { HeroBuild, HeroProfile } from '../types/game';
import { STRAINS, StrainId, TomeId, tomesOfStrain } from '../data/tomes';
import { HeroLookEditor } from './HeroLookEditor';

export interface OriginChoice {
  profile: HeroProfile;
  strain: StrainId;
  tome: TomeId;
}

interface OriginModalProps {
  initialProfile: HeroProfile;
  onPreviewChange: (choice: OriginChoice) => void;
  onConfirm: (choice: OriginChoice) => void;
}

const firstTome = (s: StrainId) => tomesOfStrain(s).find((t) => t.available)!.id;

const BUILDS: { id: HeroBuild; label: string }[] = [
  { id: 'slim', label: 'Agile' },
  { id: 'athletic', label: 'Athletic' },
  { id: 'heavy', label: 'Heavy' },
];
const SKIN_TONES = ['#f3cfb6', '#e6b89c', '#c68b65', '#8d5524', '#5c3818'];
const HAIR_COLORS = ['#1e293b', '#451a03', '#b45309', '#e2e8f0', '#991b1b'];

const STEPS = ['Your strain', 'Your first tome', 'Who are you?'];

export const OriginModal: React.FC<OriginModalProps> = ({ initialProfile, onPreviewChange, onConfirm }) => {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<HeroProfile>({ ...initialProfile, strain: 'physical' });
  const [strainId, setStrainId] = useState<StrainId>('physical');
  const [power, setPower] = useState<TomeId>(firstTome('physical'));

  const strain = STRAINS.find((s) => s.id === strainId) ?? STRAINS[0];

  const push = (nextProfile: HeroProfile, nextStrain: StrainId, nextTome: TomeId) => {
    setProfile(nextProfile);
    setStrainId(nextStrain);
    setPower(nextTome);
    onPreviewChange({ profile: nextProfile, strain: nextStrain, tome: nextTome });
  };

  const chooseStrain = (id: StrainId) => {
    const s = STRAINS.find((x) => x.id === id)!;
    push({ ...profile, strain: id, starterAccent: s.color }, id, firstTome(id));
  };

  const finish = () => {
    const name = profile.name.trim() || 'Nova';
    onConfirm({ profile: { ...profile, name }, strain: strainId, tome: power });
  };

  const swatches = (values: string[], current: string, key: 'skinTone' | 'hairColor') => (
    <div className="flex gap-2">
      {values.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          onClick={() => push({ ...profile, [key]: c }, strainId, power)}
          className={`h-10 w-10 rounded-lg border-2 ${current === c ? 'border-white' : 'border-white/20'}`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-gradient-to-t from-[#070b13]/95 via-[#070b13]/70 to-transparent p-3 sm:items-center sm:justify-start sm:bg-gradient-to-r sm:p-8">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b111e]/95 shadow-2xl">
        <div className="border-b border-white/10 px-5 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            Genesis awakening · {step + 1}/3
          </div>
          <h2 className="font-display text-xl font-bold text-white">{STEPS[step]}</h2>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {step === 0 && (
            <>
              <p className="text-sm text-slate-300">The light inside you is looking for a shape. Your strain is what it becomes: +10% power to its tomes. Later tomes can come from any strain.</p>
              <div className="grid grid-cols-2 gap-2">
                {STRAINS.map((s) => {
                  const active = s.id === strainId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => chooseStrain(s.id)}
                      className={`rounded-xl border-2 p-3 text-left ${active ? 'bg-white/5' : 'border-white/10 bg-slate-900/70'}`}
                      style={active ? { borderColor: s.color } : undefined}
                    >
                      <div className="text-2xl">{s.icon}</div>
                      <div className="font-display text-lg font-bold" style={{ color: s.color }}>
                        {s.name}
                      </div>
                      <div className="text-xs text-slate-300">{s.tagline}</div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className="text-sm text-slate-300">A tome is a power family. You can learn 3 in total: this one now, two more as the story goes.</p>
              {tomesOfStrain(strainId)
                .filter((t) => t.available)
                .map((t) => {
                  const active = t.id === power;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => push(profile, strainId, t.id)}
                      className={`w-full rounded-xl border-2 p-3 text-left ${active ? 'bg-white/5' : 'border-white/10 bg-slate-900/70'}`}
                      style={active ? { borderColor: t.color } : undefined}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xl">{t.icon}</span>
                        <span className="font-display text-lg font-bold text-white">{t.name}</span>
                        <span className="ml-auto text-[10px] font-semibold uppercase text-slate-400">{t.roles.join(' · ')}</span>
                      </div>
                      <div className="text-sm text-slate-300">{t.blurb}</div>
                      <div className="mt-1 text-xs" style={{ color: t.color }}>
                        Starts with: {t.foundation?.name} · then {t.branches?.map((b) => b.name).join(', ')}
                      </div>
                    </button>
                  );
                })}
            </>
          )}

          {step === 2 && (
            <>
              <input
                type="text"
                maxLength={20}
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="Hero name"
                className="w-full rounded-xl border border-white/15 bg-slate-900 px-4 py-3 text-base font-semibold text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <div className="flex gap-2">
                {BUILDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => push({ ...profile, build: b.id }, strainId, power)}
                    className={`flex-1 rounded-xl border py-3 text-sm font-semibold ${
                      profile.build === b.id ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-white/10 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <div className="text-xs font-semibold text-slate-400">Skin</div>
              {swatches(SKIN_TONES, profile.skinTone, 'skinTone')}
              <div className="text-xs font-semibold text-slate-400">Hair</div>
              {swatches(HAIR_COLORS, profile.hairColor, 'hairColor')}
              <HeroLookEditor
                profile={profile}
                onChange={(p) => push(p, strainId, power)}
                suitDefault="#334155"
                trimDefault="#1e293b"
              />
            </>
          )}
        </div>

        <div className="flex gap-2 border-t border-white/10 bg-[#080d17] p-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              className="flex items-center justify-center rounded-xl border border-white/15 px-4 py-3 text-slate-300"
              aria-label="Back"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-400 py-3 font-display text-base font-bold text-slate-950"
            >
              <span>Next</span>
              <ChevronRight className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-400 py-3 font-display text-base font-bold text-slate-950"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>Become {profile.name.trim() || 'a hero'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
