import { useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  FileWarning,
  Gavel,
  HeartHandshake,
  Newspaper,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { audioEngine } from '../lib/audio';

type JokeTab = 'court' | 'romance' | 'awards' | 'news';

interface CourtCase {
  id: string;
  docket: string;
  charge: string;
  evidence: string;
  rulings: { label: string; verdict: string }[];
}

const COURT_CASES: CourtCase[] = [
  {
    id: 'c1',
    docket: 'Docket 01',
    charge: 'Turning one casual party introduction into an elite friendship',
    evidence: 'Exhibit A: Nobody planned this much sarcasm, yet here we are celebrating your birthday.',
    rulings: [
      { label: 'Guilty as charged', verdict: 'Sustained! Sentenced to extra birthday cake and zero apologies.' },
      { label: 'Blame the party', verdict: 'Overruled — the party merely made the introduction. You two handled the rest.' },
      { label: 'Demand a retrial', verdict: 'Denied! Unanimous verdict of "best plot twist".' },
    ],
  },
  {
    id: 'c2',
    docket: 'Docket 02',
    charge: 'Habitual use of the alias "my pretty little girl"',
    evidence: 'Exhibit B: Clearly affectionate, mildly cheeky, and defended shamelessly in open court.',
    rulings: [
      { label: 'Admit it is accurate', verdict: 'Court applauds honesty. Alias permanently protected by birthday law.' },
      { label: 'Object as too cheeky', verdict: 'Objection politely noted and immediately dismissed with a grin.' },
      { label: 'File counter-teasing', verdict: 'Counter-teasing approved — keep the banter balanced.' },
    ],
  },
  {
    id: 'c3',
    docket: 'Docket 03',
    charge: 'Suspiciously frequent teasing about romancing each other',
    evidence: 'Exhibit C: Two close friends insisting they are just joking while making everyone laugh.',
    rulings: [
      { label: 'Pure comedy defense', verdict: 'Accepted! Licensed to joke dramatically until further notice.' },
      { label: 'Refer to Romance Dept.', verdict: 'Forwarded! The department is already laughing over tea.' },
      { label: 'Plead the fifth', verdict: 'Suspicious silence recorded. Fine: one heartfelt birthday smile.' },
    ],
  },
];

interface AwardItem {
  id: string;
  category: string;
  winner: string;
  citation: string;
  toast: string;
}

const AWARDS: AwardItem[] = [
  {
    id: 'aw1',
    category: 'Best Plot Twist Starting at a Party',
    winner: 'Jeridah',
    citation: 'For turning an ordinary party hello into a friendship packed with jokes, teasing, and real warmth.',
    toast: 'Standing ovation! Zero boring scenes allowed.',
  },
  {
    id: 'aw2',
    category: 'Lifetime Achievement in Being Called "My Pretty Little Girl"',
    winner: 'Jeridah (Undefeated)',
    citation: 'Awarded for effortlessly living up to an affectionate nickname with zero effort required.',
    toast: 'Acceptance rule: no modest disclaimers permitted.',
  },
  {
    id: 'aw3',
    category: 'Most Suspiciously Entertaining Romance-Teasing Duo',
    winner: 'The Two of Us',
    citation: 'Honoured by the fictional committee for keeping straight faces optional during every joke.',
    toast: 'Trophy temporarily held by the birthday VIP.',
  },
  {
    id: 'aw4',
    category: 'Sharpest Witty, Sarcastic & Cheeky Energy',
    winner: 'Jeridah',
    citation: 'Recognised for combining fearless playfulness with genuine, unforgettable friendship.',
    toast: 'Certified golden trophy · Happy Birthday!',
  },
];

interface NewsBulletin {
  id: string;
  desk: string;
  headline: string;
  summary: string;
}

const BULLETINS: NewsBulletin[] = [
  {
    id: 'n1',
    desk: 'Birthday Desk · Satirical',
    headline: 'Scientists Confirm One Party Introduction Has Caused Record Levels of Teasing',
    summary: 'Fictional analysts reviewing the friendship file report "no slowing down detected" and recommend immediate cake distribution.',
  },
  {
    id: 'n2',
    desk: 'Nickname Watch · Comedy',
    headline: 'Sources Spot "My Pretty Little Girl" Trending Inside Private Birthday Headquarters',
    summary: 'Officials confirm zero plans to retire the nickname, despite mild sarcastic protests from the birthday honoree.',
  },
  {
    id: 'n3',
    desk: 'Romance Dept. Wire · Parody',
    headline: 'Unofficial Romance Department Declares Friendship "Too Funny to Audit"',
    summary: 'Spokespeople state the ongoing teasing between the two friends remains classified under "playful, cheeky, and fiercely affectionate."',
  },
  {
    id: 'n4',
    desk: 'Special Forecast · Today Only',
    headline: 'Birthday Spotlight Expected to Stay Locked on Jeridah All Day Long',
    summary: 'Experts advise accepting every compliment, enjoying every joke, and claiming the biggest slice without hesitation.',
  },
];

const COMPLAINT_PRESETS = [
  'He called me "my pretty little girl" again.',
  'Excessive teasing about romancing each other.',
  'Suspiciously high levels of sarcasm detected.',
  'Unofficial Romance Dept. needs coffee break.',
];

interface InsideJokeSuiteProps {
  recipientName: string;
  onTriggerConfetti: (intensity: 'light' | 'medium') => void;
  onBackToHub: () => void;
}

export function InsideJokeSuite({
  recipientName,
  onTriggerConfetti,
  onBackToHub,
}: InsideJokeSuiteProps) {
  const [tab, setTab] = useState<JokeTab>('court');

  // Court state
  const [verdicts, setVerdicts] = useState<Record<string, string>>({});

  // Romance Dept state
  const [teasingLevel, setTeasingLevel] = useState(72);
  const [complaintLog, setComplaintLog] = useState<{ id: number; text: string; response: string }[]>([]);

  // Awards state
  const [openedAwards, setOpenedAwards] = useState<string[]>([]);

  // Breaking News state
  const [newsIdx, setNewsIdx] = useState(0);
  const [newsReactions, setNewsReactions] = useState<Record<string, { confirmed: number; noComment: number }>>({});

  const activeBulletin = BULLETINS[newsIdx];
  const bulletinCounts = newsReactions[activeBulletin.id] ?? { confirmed: 0, noComment: 0 };

  const getTeasingMemo = (val: number) => {
    if (val < 30) return { title: 'Polite Acquaintances', note: 'Suspiciously calm. Are you two even awake?' };
    if (val < 60) return { title: 'Mildly Cheeky', note: 'Standard sarcastic teasing spotted in the hallway.' };
    if (val < 85) return { title: 'Romance Dept. Monitoring', note: 'Elevated levels of playful flirting jokes detected. Keep laughing.' };
    return { title: 'Call the Friendship Court', note: 'Maximum banter! "My pretty little girl" alarm sounding politely.' };
  };

  const memo = getTeasingMemo(teasingLevel);

  const fileComplaint = (text: string) => {
    const id = Math.floor(1000 + Math.random() * 9000);
    const responses = [
      'Denied with a grin. Reason: too adorable to prosecute.',
      'Stamped "Received & Laughed At." Expect more teasing shortly.',
      'Escalated directly to the Friendship Court for dramatic reading.',
      'Approved as a joke, gently ignored as a real complaint.',
    ];
    const response = responses[Math.floor(Math.random() * responses.length)];
    setComplaintLog((prev) => [{ id, text, response }, ...prev].slice(0, 4));
    audioEngine.playSfx('stamp');
  };

  const openAward = (id: string) => {
    if (!openedAwards.includes(id)) {
      setOpenedAwards((prev) => [...prev, id]);
      onTriggerConfetti('light');
      audioEngine.playSfx('sparkle');
    } else {
      audioEngine.playSfx('pop');
    }
  };

  return (
    <section
      id="inside-jokes"
      aria-label="Additional interactive surprises"
      className="bg-[#fbf4ee] text-plum-ink py-20 sm:py-28 border-b border-parchment"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-10 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-plum-muted hover:text-rose-electric transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <span className="text-plum-muted">
            Playful fictional comedy scenarios · Zero boring speeches
          </span>
        </div>

        {/* Heading */}
        <div className="max-w-2xl space-y-3 mb-9">
          <div className="text-xs font-mono text-rose-electric tracking-wide">
            Bonus Wing · Four Inside-Joke Surprises
          </div>
          <h2
            className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)' }}
          >
            Court, Department, Awards & News
          </h2>
          <p className="text-base text-plum-muted leading-relaxed">
            Built strictly around our confirmed humour — the party we met at, &ldquo;my pretty little girl&rdquo;, and teasing each other like an unofficial romance committee.
          </p>
        </div>

        {/* Segmented tabs */}
        <div
          role="tablist"
          aria-label="Inside joke experiences"
          className="inline-flex flex-wrap items-center gap-1 p-1.5 bg-alabaster border border-parchment rounded-sm mb-8"
        >
          {(
            [
              { id: 'court', label: 'Friendship Court', icon: <Gavel className="w-3.5 h-3.5" /> },
              { id: 'romance', label: 'Romance Dept.', icon: <HeartHandshake className="w-3.5 h-3.5" /> },
              { id: 'awards', label: `${recipientName} Awards`, icon: <Award className="w-3.5 h-3.5" /> },
              { id: 'news', label: 'Breaking News', icon: <Newspaper className="w-3.5 h-3.5" /> },
            ] as { id: JokeTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                audioEngine.playSfx('pop');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-sm transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-plum-ink text-alabaster'
                  : 'text-plum-muted hover:text-plum-ink hover:bg-linen'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Active Panel */}
        <div className="bg-alabaster border border-parchment p-6 sm:p-10 rounded-sm shadow-xs min-h-[380px] card-reveal">
          {/* 1. THE FRIENDSHIP COURT */}
          {tab === 'court' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-parchment pb-4">
                <div>
                  <h3 className="font-serif text-2xl sm:text-3xl text-plum-ink">
                    The Friendship Court
                  </h3>
                  <p className="text-sm text-plum-muted mt-1">
                    Session in progress. Enter your plea on each playful charge.
                  </p>
                </div>
                <span className="font-mono text-xs text-gold-champagne tabular-nums">
                  {Object.keys(verdicts).length} / {COURT_CASES.length} ruled
                </span>
              </div>

              <div className="divide-y divide-parchment">
                {COURT_CASES.map((c) => {
                  const ruling = verdicts[c.id];
                  return (
                    <div key={c.id} className="py-6 first:pt-0 last:pb-0 space-y-4">
                      <div className="space-y-1.5">
                        <span className="font-mono text-[11px] text-rose-electric">
                          {c.docket}
                        </span>
                        <h4 className="font-serif text-xl sm:text-2xl text-plum-ink">
                          {c.charge}
                        </h4>
                        <p className="text-sm text-plum-muted">{c.evidence}</p>
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        {c.rulings.map((r) => (
                          <button
                            key={r.label}
                            type="button"
                            onClick={() => {
                              setVerdicts((prev) => ({ ...prev, [c.id]: r.verdict }));
                              audioEngine.playSfx('stamp');
                            }}
                            className={`px-4 py-2 text-xs font-medium rounded-sm border transition-colors ${
                              ruling === r.verdict
                                ? 'bg-plum-ink text-alabaster border-plum-ink'
                                : 'bg-linen/60 text-plum-ink border-parchment hover:border-rose-electric'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>

                      {ruling && (
                        <p className="text-sm font-serif italic text-gold-champagne card-reveal">
                          Gavel ruling: {ruling}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. THE ROMANCE DEPARTMENT */}
          {tab === 'romance' && (
            <div className="space-y-8">
              <div className="border-b border-parchment pb-4">
                <h3 className="font-serif text-2xl sm:text-3xl text-plum-ink">
                  The Unofficial Romance Department
                </h3>
                <p className="text-sm text-plum-muted mt-1">
                  Satirical HR desk overseeing teasing, sarcasm, and suspicious best-friend banter.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Teasing Gauge */}
                <div className="lg:col-span-6 space-y-5 bg-linen/55 border border-parchment p-6 rounded-sm">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-plum-muted">Today&apos;s Teasing Level</span>
                    <span className="text-rose-electric font-medium tabular-nums">{teasingLevel}%</span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={teasingLevel}
                    aria-label="Teasing level meter"
                    onChange={(e) => setTeasingLevel(Number(e.target.value))}
                    className="w-full accent-rose-electric cursor-pointer"
                  />

                  <div className="pt-3 border-t border-parchment space-y-1.5">
                    <div className="font-serif text-2xl text-plum-ink">{memo.title}</div>
                    <p className="text-sm text-plum-muted leading-relaxed">{memo.note}</p>
                  </div>
                </div>

                {/* Complaint Filing Desk */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-mono text-plum-muted">
                    <FileWarning className="w-3.5 h-3.5 text-gold-champagne" />
                    <span>File a playful fictional ticket</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {COMPLAINT_PRESETS.map((text) => (
                      <button
                        key={text}
                        type="button"
                        onClick={() => fileComplaint(text)}
                        className="text-left px-4 py-3 text-xs sm:text-sm bg-white border border-parchment rounded-sm hover:border-rose-electric hover:bg-rose-soft/30 transition-colors"
                      >
                        {text}
                      </button>
                    ))}
                  </div>

                  {complaintLog.length > 0 && (
                    <div className="pt-3 border-t border-parchment space-y-2.5">
                      {complaintLog.map((item) => (
                        <div key={item.id} className="text-xs bg-gold-soft/50 border border-gold-champagne/35 px-3.5 py-2.5 rounded-sm card-reveal">
                          <span className="font-mono text-gold-champagne block">
                            Ticket #{item.id} · {item.text}
                          </span>
                          <span className="text-plum-ink mt-0.5 block">{item.response}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. THE JERIDAH AWARDS */}
          {tab === 'awards' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-parchment pb-4">
                <div>
                  <h3 className="font-serif text-2xl sm:text-3xl text-plum-ink">
                    The {recipientName} Awards
                  </h3>
                  <p className="text-sm text-plum-muted mt-1">
                    Tap any gold envelope to announce the completely unbiased winner.
                  </p>
                </div>
                <span className="font-mono text-xs text-gold-champagne tabular-nums">
                  {openedAwards.length} / {AWARDS.length} revealed
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {AWARDS.map((aw) => {
                  const revealed = openedAwards.includes(aw.id);
                  return (
                    <button
                      key={aw.id}
                      type="button"
                      onClick={() => openAward(aw.id)}
                      className={`text-left p-6 border rounded-sm transition-all flex flex-col justify-between min-h-[190px] ${
                        revealed
                          ? 'bg-[#fdfaf5] border-gold-champagne shadow-md'
                          : 'bg-plum-velvet text-alabaster border-gold-champagne/40 hover:border-gold-soft hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span
                          className={`font-mono text-[11px] ${
                            revealed ? 'text-gold-champagne' : 'text-gold-soft'
                          }`}
                        >
                          {revealed ? 'Winner Announced' : 'Sealed Envelope'}
                        </span>
                        {revealed ? (
                          <Check className="w-4 h-4 text-gold-champagne shrink-0" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-gold-soft shrink-0" />
                        )}
                      </div>

                      <div className="space-y-2 py-3">
                        <h4
                          className={`font-serif text-xl leading-snug ${
                            revealed ? 'text-plum-ink' : 'text-alabaster'
                          }`}
                        >
                          {aw.category}
                        </h4>
                        {revealed && (
                          <div className="space-y-1.5 pt-2 border-t border-parchment card-reveal">
                            <p className="font-serif italic text-2xl text-rose-electric">
                              {aw.winner}
                            </p>
                            <p className="text-xs text-plum-muted leading-relaxed">
                              {aw.citation}
                            </p>
                            <p className="text-[11px] font-mono text-gold-champagne pt-1">
                              {aw.toast}
                            </p>
                          </div>
                        )}
                      </div>

                      {!revealed && (
                        <span className="text-xs font-mono text-alabaster/70">
                          Tap to reveal winner
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. BREAKING NEWS */}
          {tab === 'news' && (
            <div className="space-y-7 flex flex-col justify-between min-h-[300px]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-plum-ink">
                <div className="flex items-center gap-2.5 text-xs font-mono text-rose-electric font-medium">
                  <span>BREAKING BIRTHDAY EDITION</span>
                  <span aria-hidden="true" className="text-plum-muted">·</span>
                  <span className="text-plum-muted">{activeBulletin.desk}</span>
                </div>
                <span className="font-mono text-xs text-plum-muted tabular-nums">
                  Bulletin {newsIdx + 1} / {BULLETINS.length}
                </span>
              </div>

              <div key={activeBulletin.id} className="space-y-4 py-2 max-w-3xl card-reveal">
                <h3 className="font-serif text-3xl sm:text-4xl font-normal text-plum-ink leading-tight">
                  {activeBulletin.headline}
                </h3>
                <p className="text-base sm:text-lg text-plum-muted leading-relaxed">
                  {activeBulletin.summary}
                </p>
              </div>

              <div className="pt-5 border-t border-parchment flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewsReactions((prev) => ({
                        ...prev,
                        [activeBulletin.id]: {
                          confirmed: (prev[activeBulletin.id]?.confirmed ?? 0) + 1,
                          noComment: prev[activeBulletin.id]?.noComment ?? 0,
                        },
                      }));
                      audioEngine.playSfx('pop');
                    }}
                    className="px-4 py-2 text-xs font-medium bg-linen border border-parchment rounded-sm hover:border-rose-electric transition-colors tabular-nums"
                  >
                    Confirm story ({bulletinCounts.confirmed})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewsReactions((prev) => ({
                        ...prev,
                        [activeBulletin.id]: {
                          confirmed: prev[activeBulletin.id]?.confirmed ?? 0,
                          noComment: (prev[activeBulletin.id]?.noComment ?? 0) + 1,
                        },
                      }));
                      audioEngine.playSfx('gentle');
                    }}
                    className="px-4 py-2 text-xs font-medium bg-linen border border-parchment rounded-sm hover:border-plum-ink transition-colors tabular-nums"
                  >
                    &ldquo;No comment&rdquo; ({bulletinCounts.noComment})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNewsIdx((i) => (i + 1) % BULLETINS.length);
                    audioEngine.playSfx('chime');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Next bulletin</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
