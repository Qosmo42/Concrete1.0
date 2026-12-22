import {
  ArrowUpRight,
  Camera,
  Car,
  Cookie,
  Gamepad2,
  Gavel,
  Gift,
  Heart,
  Hourglass,
  KeyRound,
} from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { ExpansionId, ExpansionProgress } from '../lib/expansions';

interface ExperienceHubProps {
  recipientName: string;
  progress: ExpansionProgress;
  totalClues: number;
  photoCount: number;
  onSelect: (id: ExpansionId) => void;
  onJumpToInterest?: (id: 'dream-garage' | 'teddy-wonderland' | 'perfect-pair') => void;
}

export function ExperienceHub({
  recipientName,
  progress,
  totalClues,
  photoCount,
  onSelect,
  onJumpToInterest,
}: ExperienceHubProps) {
  const cards: {
    id: ExpansionId;
    title: string;
    kicker: string;
    description: string;
    status: string;
    actionLabel: string;
    image?: string;
    bgClass: string;
    textClass: string;
    accentClass: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'arcade',
      title: `The ${recipientName} Compatibility Test`,
      kicker: 'Friendship Arcade',
      description: 'The party origin, "my pretty little girl", and our suspiciously romantic teasing — scored strictly for laughs.',
      status: progress.arcadeCompleted
        ? `Best score: ${progress.arcadeBestScore} pts`
        : '10 rounds',
      actionLabel: 'Play the Friendship Quiz',
      image: EDITORIAL_ASSETS.arcadeNeonHorizon,
      bgClass: 'bg-[#120826]',
      textClass: 'text-alabaster',
      accentClass: 'text-[#39f3ff]',
      icon: <Gamepad2 className="w-5 h-5" />,
    },
    {
      id: 'treasure-hunt',
      title: `Operation ${recipientName}`,
      kicker: '5-Stage Investigation',
      description: 'Solve five dramatic sequential case files covering the party, nickname, humour & Romance Department.',
      status: progress.chestOpened
        ? 'Case closed!'
        : `${progress.discoveredClues.length}/${totalClues} solved`,
      actionLabel: 'Find the Next Clue',
      image: EDITORIAL_ASSETS.treasureChestGolden,
      bgClass: 'bg-plum-velvet',
      textClass: 'text-alabaster',
      accentClass: 'text-gold-soft',
      icon: <KeyRound className="w-5 h-5" />,
    },
    {
      id: 'inside-jokes',
      title: 'Court, Dept., Awards & News',
      kicker: '4 Inside-Joke Surprises',
      description: 'The Friendship Court, Unofficial Romance Department, Jeridah Awards & Breaking Birthday News.',
      status: 'Playful comedy',
      actionLabel: 'Open Inside Jokes',
      bgClass: 'bg-[#fae8ee]',
      textClass: 'text-plum-ink',
      accentClass: 'text-rose-electric',
      icon: <Gavel className="w-5 h-5" />,
    },
    {
      id: 'photo-booth',
      title: 'Digital Photo Booth',
      kicker: '5 Studio Layouts',
      description: 'Style real uploaded photos into Polaroids, strips, scrapbooks, magazine covers & PNG collages.',
      status: photoCount > 0 ? `${photoCount} photo${photoCount === 1 ? '' : 's'}` : 'Ready',
      actionLabel: 'View Our Memories',
      bgClass: 'bg-[#f4ece6]',
      textClass: 'text-plum-ink',
      accentClass: 'text-rose-electric',
      icon: <Camera className="w-5 h-5" />,
    },
    {
      id: 'fortune-cookie',
      title: 'Fortune Cookie',
      kicker: 'Crack & Unfold',
      description: 'Cheeky notes about your beauty, our friendship, and our unofficial Romance Department.',
      status:
        progress.cookiesCracked > 0
          ? `${progress.cookiesCracked} opened`
          : 'Tap to crack',
      actionLabel: 'Open Your Fortune Cookie',
      image: EDITORIAL_ASSETS.fortuneCookiesEditorial,
      bgClass: 'bg-[#f5ebd9]',
      textClass: 'text-plum-ink',
      accentClass: 'text-[#9b6c1d]',
      icon: <Cookie className="w-5 h-5" />,
    },
    {
      id: 'time-capsule',
      title: 'Friendship Time Capsule',
      kicker: 'Message for the Future',
      description: 'Stationery keepsakes, wishes ahead, promises of more teasing & a dated future letter.',
      status: progress.capsuleVisited ? 'Visited' : 'Sealed keepsake',
      actionLabel: 'Open Your Surprise',
      image: EDITORIAL_ASSETS.passportStationery,
      bgClass: 'bg-[#ede6f5]',
      textClass: 'text-plum-ink',
      accentClass: 'text-plum-deep',
      icon: <Hourglass className="w-5 h-5" />,
    },
  ];

  return (
    <section
      id="experiences"
      aria-label="Special interactive experiences"
      className="bg-alabaster border-b border-parchment py-20 sm:py-24"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <div className="text-xs font-mono text-plum-muted tracking-wide">
              Featured Wing · Interactive Inside-Joke Worlds
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(1.95rem, 3.8vw, 3.1rem)' }}
            >
              Special experiences for {recipientName}
            </h2>
            <p className="text-base text-plum-muted leading-relaxed">
              Explore our party origin story, affectionate teasing, compatibility quiz, mock court, awards night, photo studio, fortune cookies, and time capsule.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelect('rewind')}
            className="inline-flex items-center min-h-[44px] font-mono text-xs text-rose-electric underline underline-offset-4 hover:text-plum-ink transition-colors whitespace-nowrap shrink-0"
          >
            Replay the Beginning →
          </button>
        </div>

        {onJumpToInterest && (
          <div className="mb-10 pb-6 border-b border-parchment flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span className="font-mono text-[11px] uppercase tracking-wider text-plum-muted">
              Just for You:
            </span>
            <button
              type="button"
              onClick={() => onJumpToInterest('dream-garage')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-plum-ink hover:text-rose-electric transition-colors font-medium"
            >
              <Car className="w-4 h-4 text-gold-champagne" aria-hidden="true" />
              <span>Her Dream Garage</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToInterest('teddy-wonderland')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-plum-ink hover:text-rose-electric transition-colors font-medium"
            >
              <Heart className="w-4 h-4 text-rose-electric" aria-hidden="true" />
              <span>Teddy Bear Wonderland</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToInterest('perfect-pair')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-plum-ink hover:text-rose-electric transition-colors font-medium"
            >
              <Gift className="w-4 h-4 text-plum-deep" aria-hidden="true" />
              <span>If You Could Have Both...</span>
            </button>
          </div>
        )}

        {/* Clean 2-hero + 4-balanced card grid */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-6">
          {cards.map((card, idx) => {
            const spanClass = idx < 2 ? 'md:col-span-3' : 'md:col-span-3 lg:col-span-3';
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelect(card.id)}
                className={`${spanClass} group relative text-left overflow-hidden rounded-sm border border-parchment ${card.bgClass} ${card.textClass} transition-all duration-300 hover:-translate-y-1 hover:shadow-xl flex flex-col justify-between ${
                  idx < 2 ? 'min-h-[290px] sm:min-h-[320px]' : 'min-h-[230px]'
                }`}
              >
                {card.image && (
                  <>
                    <img
                      src={card.image}
                      alt={card.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 ${
                        idx < 2
                          ? 'bg-gradient-to-t from-[#0d0618]/92 via-[#0d0618]/55 to-[#0d0618]/20'
                          : card.id === 'fortune-cookie'
                          ? 'bg-gradient-to-t from-[#faf3e6]/96 via-[#faf3e6]/80 to-[#faf3e6]/30'
                          : 'bg-gradient-to-t from-[#f4eff9]/96 via-[#f4eff9]/82 to-[#f4eff9]/35'
                      }`}
                    />
                  </>
                )}

                <div className="relative z-10 p-6 sm:p-7 flex items-center justify-between gap-3">
                  <span className={`font-mono text-[11px] tracking-wide ${card.accentClass}`}>
                    {card.kicker}
                  </span>
                  <span className={`${card.accentClass} opacity-90`}>{card.icon}</span>
                </div>

                <div className="relative z-10 p-6 sm:p-7 pt-0 space-y-2.5 mt-auto">
                  <h3 className="font-serif text-2xl sm:text-3xl font-normal leading-tight group-hover:underline decoration-1 underline-offset-4">
                    {card.title}
                  </h3>
                  <p
                    className={`text-sm leading-relaxed ${
                      idx < 2 ? 'text-alabaster/82' : 'text-plum-ink/80'
                    }`}
                  >
                    {card.description}
                  </p>
                  <div
                    className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs font-mono ${
                      idx < 2
                        ? 'border-alabaster/20 text-alabaster/90'
                        : 'border-plum-ink/15 text-plum-ink/85'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-sans font-medium text-sm">
                      <span>{card.actionLabel}</span>
                      <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                    <span className="tabular-nums opacity-75">{card.status}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
