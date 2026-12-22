import { useMemo, useState } from 'react';
import { ArrowRight, Clock, MapPin, Music2, Search, Trophy } from 'lucide-react';
import { HOST_CITY_IMAGE, TROPHY_IMAGE } from '../shared/defaults';
import { Language, PublicStatePayload } from '../shared/types';
import { getTranslations } from '../lib/i18n';
import { CountryFlag } from './CountryFlag';
import { StarVisionLogo } from './StarVisionLogo';

interface PublicHomeProps {
  state: PublicStatePayload;
  lang: Language;
  onNavigate: (tab: 'home' | 'jury' | 'televote' | 'results' | 'admin') => void;
}

export function PublicHome({ state, lang, onNavigate }: PublicHomeProps) {
  const t = getTranslations(lang);
  const { settings, countries, winner, stats, submittedJuryCountryIds } = state;
  const [searchQuery, setSearchQuery] = useState('');
  const [stageImgError, setStageImgError] = useState(false);
  const [cityImgError, setCityImgError] = useState(false);
  const [trophyImgError, setTrophyImgError] = useState(false);

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.nameEn.toLowerCase().includes(q) ||
        c.nameUk.toLowerCase().includes(q) ||
        c.artist.toLowerCase().includes(q) ||
        c.nickname.toLowerCase().includes(q) ||
        c.songTitle.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countries, searchQuery]);

  const slogan = lang === 'uk' ? settings.sloganUk || settings.slogan : settings.slogan;
  const hostCity = lang === 'uk' ? settings.hostCityUk || settings.hostCity : settings.hostCity;
  const hostCountry =
    lang === 'uk' ? settings.hostCountryUk || settings.hostCountry : settings.hostCountry;

  const formatDeadline = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-GB', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-16 pb-20">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--sv-border)] sv-glow">
        <div className="absolute inset-0">
          {!stageImgError ? (
            <img
              src={settings.backgroundImageUrl}
              alt={`${settings.contestName} stage`}
              referrerPolicy="no-referrer"
              onError={() => setStageImgError(true)}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#061f15] via-[#2b0910] to-[#081c14]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#05150f]/92 via-[#0c1d16]/76 to-[#2c0910]/65" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#061a12] via-transparent to-black/35" />
        </div>

        <div className="relative z-10 px-6 py-16 sm:px-12 sm:py-24 lg:px-16 lg:py-28 grid lg:grid-cols-12 gap-10 items-end">
          <div className="lg:col-span-8 space-y-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm tracking-wide text-[var(--sv-accent)]">
              <span>{settings.headerNote || t.home.editionLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-[var(--sv-text)]/90">
                <MapPin className="w-3.5 h-3.5 text-[var(--sv-accent)]" />
                {hostCity}, {hostCountry} {settings.contestYear}
              </span>
            </div>

            <div className="space-y-4">
              <StarVisionLogo customLogoUrl={settings.customLogoUrl} size="lg" />
              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.08] max-w-3xl"
                style={{ fontSize: 'clamp(2rem, 3.8vw, 3.5rem)', textWrap: 'balance' }}
              >
                {settings.mainTitle}
              </h1>
              <p className="text-base sm:text-lg text-[var(--sv-muted)] max-w-2xl leading-relaxed">
                {slogan}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('televote')}
                className="sv-btn-primary inline-flex items-center gap-2.5 rounded-xl px-6 py-3.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.home.primaryCta}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-5 py-3.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.home.secondaryCta}
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-[var(--sv-border)] bg-[#061811]/82 backdrop-blur-md p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--sv-muted)]">
                <span>{t.home.currentLeader}</span>
                <span>{settings.resultsPublic ? t.home.liveLabel : t.home.closed}</span>
              </div>
              {winner ? (
                <div className="flex items-center justify-between gap-4 pt-1">
                  <div className="flex items-center gap-3 min-w-0">
                    <CountryFlag code={winner.country.code} size="lg" />
                    <div className="min-w-0">
                      <div className="font-display text-xl font-bold text-white truncate">
                        {lang === 'uk' ? winner.country.nameUk : winner.country.nameEn}
                      </div>
                      <div className="text-xs text-[var(--sv-muted)] truncate">
                        {winner.country.artist} · {winner.country.songTitle}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-tabular text-3xl font-bold text-[var(--sv-accent)]">
                      {winner.totalPoints}
                    </div>
                    <div className="text-[11px] text-[var(--sv-muted)]">{t.common.points}</div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[var(--sv-muted)] leading-relaxed">
                  {t.home.noVotesYet}
                </p>
              )}

              <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[var(--sv-muted)] flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {t.home.deadlineJury}
                  </div>
                  <div className="mt-0.5 text-white font-medium font-tabular">
                    {settings.juryOpen ? t.home.open : t.home.closed} · {formatDeadline(settings.juryDeadline)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--sv-muted)] flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {t.home.deadlineTele}
                  </div>
                  <div className="mt-0.5 text-white font-medium font-tabular">
                    {settings.teleOpen ? t.home.open : t.home.closed} · {formatDeadline(settings.teleDeadline)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FULL-WIDTH KPI STRIP BELOW HERO */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sv-surface rounded-xl px-5 py-5">
          <div className="text-xs text-[var(--sv-muted)]">{t.home.countriesStat}</div>
          <div className="mt-1 font-tabular text-3xl font-bold text-white">
            {stats.totalCountries}
          </div>
        </div>
        <div className="sv-surface rounded-xl px-5 py-5">
          <div className="text-xs text-[var(--sv-muted)]">{t.home.juryStat}</div>
          <div className="mt-1 font-tabular text-3xl font-bold text-[var(--sv-accent)]">
            {stats.juryBallotsSubmitted}
            <span className="text-base font-normal text-[var(--sv-muted)]"> / {stats.totalCountries}</span>
          </div>
        </div>
        <div className="sv-surface rounded-xl px-5 py-5">
          <div className="text-xs text-[var(--sv-muted)]">{t.home.teleStat}</div>
          <div className="mt-1 font-tabular text-3xl font-bold text-white">
            {stats.teleBallotsSubmitted}
          </div>
        </div>
        <div className="sv-surface rounded-xl px-5 py-5">
          <div className="text-xs text-[var(--sv-muted)]">{t.home.pointsStat}</div>
          <div className="mt-1 font-tabular text-3xl font-bold text-[var(--sv-accent)]">
            {stats.totalPointsAwarded}
          </div>
        </div>
      </section>

      {/* PARTICIPATING COUNTRIES */}
      <section id="participants" className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--sv-border)] pb-5">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {t.home.participantsHeading}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--sv-muted)] max-w-2xl">
              {t.home.participantsSub}
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-[var(--sv-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.home.searchPlaceholder}
              className="sv-input w-full rounded-xl pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>

        {filteredCountries.length === 0 ? (
          <div className="sv-surface rounded-xl p-10 text-center text-sm text-[var(--sv-muted)]">
            {t.home.noMatches}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCountries.map((country) => {
              const name = lang === 'uk' ? country.nameUk : country.nameEn;
              const info = lang === 'uk' ? country.performanceInfoUk : country.performanceInfo;
              const jurySubmitted = submittedJuryCountryIds.includes(country.id);
              const standing = state.leaderboard.find((r) => r.country.id === country.id);

              return (
                <article
                  key={country.id}
                  className="sv-surface-festive rounded-xl p-5 flex flex-col justify-between gap-4 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <CountryFlag code={country.code} size="lg" />
                        <div className="min-w-0">
                          <div className="text-xs text-[var(--sv-accent)] font-tabular">
                            #{String(country.runningOrder).padStart(2, '0')} · {country.code} · {country.duration}
                          </div>
                          <h3 className="font-display text-lg font-bold text-white truncate">
                            {name}
                          </h3>
                        </div>
                      </div>
                      {settings.resultsPublic && standing && standing.totalPoints > 0 && (
                        <div className="text-right shrink-0">
                          <div className="font-tabular text-lg font-bold text-[var(--sv-accent)]">
                            {standing.totalPoints}
                          </div>
                          <div className="text-[11px] text-[var(--sv-muted)]">{t.common.points}</div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Music2 className="w-3.5 h-3.5 text-[var(--sv-accent)] shrink-0" />
                        <span className="truncate">“{country.songTitle}”</span>
                      </div>
                      <div className="text-sm text-[var(--sv-text)]/85">
                        {country.artist}
                        {country.nickname && country.nickname !== country.artist && (
                          <span className="text-[var(--sv-muted)]"> · @{country.nickname}</span>
                        )}
                      </div>
                    </div>

                    {info && (
                      <p className="text-xs leading-relaxed text-[var(--sv-muted)]">
                        {info}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-[var(--sv-muted)]">
                    <span>
                      {t.home.juryStat}: {jurySubmitted ? t.jury.alreadySubmitted : t.jury.awaitingVote}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('televote')}
                      className="text-[var(--sv-accent)] hover:underline font-medium cursor-pointer"
                    >
                      {t.nav.voteNow}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* EDITORIAL SHOWCASE: HOST CITY & TROPHY */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-[var(--sv-border)] min-h-[300px] flex flex-col justify-end">
          {!cityImgError ? (
            <img
              src={HOST_CITY_IMAGE}
              alt={`${hostCity} winter night skyline`}
              referrerPolicy="no-referrer"
              onError={() => setCityImgError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#0a2d20] to-[#300b13]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          <div className="relative z-10 p-6 sm:p-8 space-y-2">
            <div className="text-xs tracking-wide text-[var(--sv-accent)]">
              {hostCity}, {hostCountry} · {settings.contestYear}
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              {t.home.hostHeading}
            </h3>
            <p className="text-sm text-white/80 max-w-xl leading-relaxed">
              {t.home.hostSub}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-[var(--sv-border)] min-h-[300px] flex flex-col justify-end">
          {!trophyImgError ? (
            <img
              src={TROPHY_IMAGE}
              alt="Star Vision Crystal Trophy"
              referrerPolicy="no-referrer"
              onError={() => setTrophyImgError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#123d2b] to-[#2e0c14]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          <div className="relative z-10 p-6 sm:p-8 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs tracking-wide text-[var(--sv-accent)]">
              <Trophy className="w-3.5 h-3.5" />
              {settings.juryPoints.length} Jury Scores · {settings.teleTotalPoints} Tele Points
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              {t.home.trophyHeading}
            </h3>
            <p className="text-sm text-white/80 leading-relaxed">
              {t.home.trophySub}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
