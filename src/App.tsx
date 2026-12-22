import React, { useRef, useState } from 'react';
import {
  Apple,
  ArrowUpRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  CupSoda,
  Droplets,
  Dumbbell,
  Flame,
  MapPin,
  Menu,
  Phone,
  Star,
  Target,
  UserCheck,
  Wind,
  X,
} from 'lucide-react';

/**
 * FIT CLASS XP — Site Configuration
 * Update these values with your real gym phone number, WhatsApp number, and street address.
 */
const GYM_CONFIG = {
  brandName: 'FIT CLASS XP',
  ownerWhatsAppNumber: '91XXXXXXXXXX',
  phoneDisplay: '+91 XXXXX XXXXX',
  phoneHref: 'tel:+91XXXXXXXXXX',
  addressLine1: 'Ground Floor, Main Road Plaza, Sector 14',
  addressLine2: 'Near City Park, Your City — 000000',
  hoursPrimary: 'Mon–Sat: 5:00 AM – 10:00 PM',
  hoursSecondary: 'Sunday: Closed (Weekly Equipment Maintenance)',
  pkWebStudioWhatsApp:
    'https://wa.me/91XXXXXXXXXX?text=Hello%20PK%20Web%20Studio!%20I%20saw%20the%20FIT%20CLASS%20XP%20website%20and%20would%20like%20to%20inquire%20about%20a%20website.',
};

const HERO_IMAGE = '/src/assets/images/hero_gym_floor_1797778154725.jpg';

type FitnessGoal = 'Weight Loss' | 'Muscle Gain' | 'General Fitness' | 'Personal Training';
type PreferredTiming = 'Morning Batch' | 'Evening Batch';

interface ProgramItem {
  id: string;
  index: string;
  title: string;
  description: string;
  focusLabel: string;
  goalValue: FitnessGoal;
  image: string;
  imageAlt: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PROGRAMS: ProgramItem[] = [
  {
    id: 'strength',
    index: '01',
    title: 'Strength & Weight Training',
    description:
      'Build real compound strength and lean muscle using commercial-grade free weights, Olympic racks, and progressive lifting plans guided on the floor.',
    focusLabel: 'Free Weights · Power Racks',
    goalValue: 'Muscle Gain',
    image: '/src/assets/images/program_strength_1797778154957.jpg',
    imageAlt: 'Athlete preparing to lift a loaded matte black barbell inside FIT CLASS XP',
    icon: Dumbbell,
  },
  {
    id: 'cardio-hiit',
    index: '02',
    title: 'Cardio & HIIT Conditioning',
    description:
      'Boost stamina, burn stubborn fat, and sharpen athletic endurance through structured battle-rope circuits, sled work, and high-tempo metabolic sessions.',
    focusLabel: 'Stamina · Fat Burn',
    goalValue: 'General Fitness',
    image: '/src/assets/images/program_hiit_1797778155704.jpg',
    imageAlt: 'Athlete training with battle ropes on dark turf during HIIT conditioning',
    icon: Flame,
  },
  {
    id: 'personal-coaching',
    index: '03',
    title: '1-on-1 Personal Coaching',
    description:
      'Train side by side with a certified coach who tailors every session to your posture, schedule, injury history, and weekly progress milestones.',
    focusLabel: 'Form Check · Custom Plans',
    goalValue: 'Personal Training',
    image: '/src/assets/images/program_personal_1797778156238.jpg',
    imageAlt: 'Certified coach guiding a member through incline dumbbell presses',
    icon: UserCheck,
  },
  {
    id: 'transformation',
    index: '04',
    title: 'Weight Loss & Muscle Gain Programs',
    description:
      'Goal-specific body recomposition tracks combining resistance training, daily movement targets, and practical habit check-ins built for lasting results.',
    focusLabel: 'Recomposition · Weekly Tracking',
    goalValue: 'Weight Loss',
    image: '/src/assets/images/program_transform_1797778157380.jpg',
    imageAlt: 'Row of cast-iron kettlebells, bumper plates, and medicine balls on dark rubber flooring',
    icon: Target,
  },
];

interface FacilityItem {
  id: string;
  index: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FACILITIES: FacilityItem[] = [
  {
    id: 'ac-floor',
    index: '01',
    title: 'Air-Conditioned Floor',
    description:
      'Climate-controlled training zones with continuous fresh-air circulation so you stay focused through heavy lifts and high-intensity conditioning year-round.',
    icon: Wind,
  },
  {
    id: 'imported-machines',
    index: '02',
    title: 'Imported Strength Machines',
    description:
      'Biomechanically balanced plate-loaded machines, cable stations, and calibrated free weights built for smooth resistance and joint-friendly progression.',
    icon: Dumbbell,
  },
  {
    id: 'certified-trainers',
    index: '03',
    title: 'Certified Personal Trainers',
    description:
      'Dedicated floor coaches active in both morning and evening shifts to correct form, plan progressions, and support members at every experience level.',
    icon: Award,
  },
  {
    id: 'locker-shower',
    index: '04',
    title: 'Locker & Shower Rooms',
    description:
      'Clean, private changing suites with secure personal lockers and hot shower stalls so you can transition smoothly before work or straight after training.',
    icon: Droplets,
  },
  {
    id: 'diet-consultation',
    index: '05',
    title: 'Free Diet Consultation',
    description:
      'Practical, sustainable meal planning built around your daily schedule and Indian home-cooked food options to accelerate fat loss or muscle gain.',
    icon: Apple,
  },
  {
    id: 'smoothie-bar',
    index: '06',
    title: 'Supplement & Smoothie Bar',
    description:
      'In-house recovery lounge serving freshly blended protein shakes, pre-workout hydration, and authentic sports nutrition essentials right on the floor.',
    icon: CupSoda,
  },
];

interface ReviewItem {
  id: string;
  name: string;
  result: string;
  program: string;
  quote: string;
}

const REVIEWS: ReviewItem[] = [
  {
    id: 'rohit',
    name: 'Rohit Verma',
    result: '-12 kg in 4 months',
    program: 'Weight Loss Track · Morning Batch',
    quote:
      'I walked in struggling with low energy and zero routine. The morning coaches kept my form sharp and pushed me steadily every week without overwhelming me on day one.',
  },
  {
    id: 'ananya',
    name: 'Ananya Deshmukh',
    result: '-9 kg & first 10K in 14 weeks',
    program: 'Cardio & HIIT Conditioning',
    quote:
      'The studio stays spotless, the equipment is well-maintained, and every HIIT session feels purposeful. Having coaches actually check your pacing makes a huge difference.',
  },
  {
    id: 'kabir',
    name: 'Kabir Nair',
    result: '+6.5 kg lean muscle in 5 months',
    program: '1-on-1 Personal Coaching · Evening Batch',
    quote:
      'After years of plateauing on my own, working with a personal trainer at FIT CLASS XP transformed my squat, bench, and overall posture. Best training environment in the area.',
  },
];

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  {
    id: 'free-trial',
    question: 'Do you offer a free trial?',
    answer:
      'Yes. Every first-time visitor can claim a complimentary 1-day trial session including full access to our gym floor, a guided tour of the facilities, and an introductory chat with a certified coach. Just submit the inquiry form below to confirm your slot directly on WhatsApp.',
  },
  {
    id: 'timings',
    question: 'What are the morning & evening timings?',
    answer:
      'FIT CLASS XP is open Monday through Saturday from 5:00 AM to 10:00 PM. Morning batches run through the early and mid-morning hours for professionals and students, while evening batches cover after-work training slots until closing. We stay closed on Sundays for deep sanitization and equipment maintenance.',
  },
  {
    id: 'beginner-pt',
    question: 'Is personal training available for beginners?',
    answer:
      'Absolutely. Most of our personal training members start as complete beginners or are returning after a long break. Your coach will assess your mobility, build a progressive week-by-week plan, teach safe lifting mechanics from day one, and help you pair your workouts with practical nutrition guidance.',
  },
  {
    id: 'women-batches',
    question: 'Are there separate batches or guidance for women?',
    answer:
      'Yes. We maintain a welcoming, respectful training floor with dedicated women-friendly batch slots and personalized coaching led by experienced trainers who tailor strength, toning, mobility, and fat-loss programs around your comfort and goals. Message us on WhatsApp to ask about current batch availability.',
  },
];

const HERO_STATS = [
  { value: '500+', label: 'Active Members' },
  { value: '15+', label: 'Certified Trainers' },
  { value: 'Morning & Evening', label: 'Batches' },
];

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Programs', href: '#programs' },
  { label: 'Facilities', href: '#facilities' },
  { label: 'FAQ', href: '#faq' },
  { label: 'Book Trial', href: '#book-trial' },
];

function WhatsAppIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.81 14.21c-.24.68-1.42 1.3-1.95 1.38-.5.07-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.93-4.37-.14-.19-1.17-1.56-1.17-2.97 0-1.42.74-2.12 1-2.41.26-.29.58-.36.77-.36.19 0 .38 0 .55.01.18.01.42-.07.65.49.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.15.31-.29.48-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.75 1.24 1.61 2.01 1.11.99 2.04 1.3 2.33 1.44.29.15.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.22.55.34.07.12.07.69-.17 1.37z" />
    </svg>
  );
}

function buildWhatsAppUrl(params: {
  name: string;
  phone: string;
  goal: FitnessGoal;
  timing: PreferredTiming;
  message: string;
}): string {
  const cleanMessage = params.message.trim() || 'No additional message';
  const encodedText = [
    'Hello FIT CLASS XP! A new customer has sent an inquiry from your website:',
    `• Name: ${params.name.trim()}`,
    `• Phone: ${params.phone.trim()}`,
    `• Goal: ${params.goal}`,
    `• Preferred Time: ${params.timing}`,
    `• Message: ${cleanMessage}`,
  ]
    .map((line) => encodeURIComponent(line))
    .join('%0A');

  return `https://wa.me/${GYM_CONFIG.ownerWhatsAppNumber}?text=${encodedText}`;
}

function openExternalLink(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon: React.ComponentType<{ className?: string }>;
  fallbackTitle: string;
}

function ImageWithFallback({
  src,
  alt,
  className = '',
  fallbackIcon: Icon,
  fallbackTitle,
}: ImageWithFallbackProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1F2937] via-[#162032] to-[#111827] text-[#94A3B8] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Icon className="mb-2 h-8 w-8 text-[#38BDF8]/80" />
        <span className="font-display text-sm font-semibold tracking-normal text-slate-200">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}

export default function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImageError, setHeroImageError] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQS[0].id);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [goal, setGoal] = useState<FitnessGoal>('Weight Loss');
  const [timing, setTiming] = useState<PreferredTiming>('Morning Batch');
  const [message, setMessage] = useState('');

  const [errors, setErrors] = useState<{ fullName?: string; phone?: string }>({});
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleProgramSelect = (selectedGoal: FitnessGoal) => {
    setGoal(selectedGoal);
    setRedirectUrl(null);
    scrollToSection('book-trial');
    window.setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, 450);
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { fullName?: string; phone?: string } = {};

    const trimmedName = fullName.trim();
    const digitsOnly = phone.replace(/\D/g, '');

    if (trimmedName.length < 2) {
      nextErrors.fullName = 'Please enter your full name.';
    }

    if (digitsOnly.length < 10 || digitsOnly.length > 15) {
      nextErrors.phone = 'Please enter a valid 10-digit mobile or WhatsApp number.';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const waUrl = buildWhatsAppUrl({
      name: trimmedName,
      phone: phone.trim(),
      goal,
      timing,
      message,
    });

    setRedirectUrl(waUrl);
    openExternalLink(waUrl);
  };

  const toggleFaq = (id: string) => {
    setOpenFaqId((prev) => (prev === id ? null : id));
  };

  const quickWhatsAppUrl = `https://wa.me/${GYM_CONFIG.ownerWhatsAppNumber}?text=${encodeURIComponent(
    'Hello FIT CLASS XP! I would like to book a 1-day free trial and know more about your workout programs.'
  )}`;

  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-[#111827] text-slate-100">
      {/* 1. Sticky Navigation Bar (Strict 3-Zone Top Bar Contract) */}
      <header className="sticky top-0 z-50 border-b border-slate-700/60 bg-[#111827]/92 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1240px] items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('home');
            }}
            className="font-display shrink-0 whitespace-nowrap text-xl font-bold tracking-normal text-white transition-colors hover:text-[#38BDF8]"
          >
            {GYM_CONFIG.brandName}
          </a>

          {/* Zone 2: Clean single-line text nav links (5 items) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 md:flex"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(link.href.slice(1));
                }}
                className="group relative shrink-0 whitespace-nowrap py-1 text-sm font-medium text-[#94A3B8] transition-colors hover:text-white"
              >
                {link.label}
                <span className="absolute right-0 bottom-0 left-0 h-[1.5px] origin-left scale-x-0 bg-[#38BDF8] transition-transform duration-200 group-hover:scale-x-100" />
              </a>
            ))}
          </nav>

          {/* Zone 3: Single primary action button (+ mobile menu button) */}
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => scrollToSection('book-trial')}
              className="hidden min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-sm bg-[#38BDF8] px-5 py-2 text-sm font-semibold tracking-normal text-[#0F172A] transition-colors duration-150 hover:bg-[#7DD3FC] md:inline-flex md:items-center md:justify-center"
            >
              Free Trial
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm border border-slate-700 text-slate-100 transition-colors hover:border-[#38BDF8] hover:text-[#38BDF8] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-slate-700/60 bg-[#162032] px-5 py-4 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection(link.href.slice(1));
                  }}
                  className="flex min-h-[44px] items-center border-b border-slate-700/50 text-base font-medium text-slate-200 transition-colors hover:text-[#38BDF8]"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => scrollToSection('book-trial')}
                className="mt-3 min-h-[44px] w-full cursor-pointer rounded-sm bg-[#38BDF8] px-5 py-2.5 text-center text-sm font-semibold tracking-normal text-[#0F172A] transition-colors hover:bg-[#7DD3FC]"
              >
                Free Trial
              </button>
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* 2. Hero Section */}
        <section
          id="home"
          className="relative flex min-h-[calc(100svh-68px)] flex-col justify-between overflow-hidden border-b border-slate-800 bg-[#111827]"
        >
          {/* Background Image with Calm Slate Atmospheric Scrim */}
          <div className="absolute inset-0">
            {!heroImageError ? (
              <img
                src={HERO_IMAGE}
                alt="Interior view of FIT CLASS XP modern strength and conditioning floor"
                referrerPolicy="no-referrer"
                onError={() => setHeroImageError(true)}
                className="h-full w-full object-cover object-center brightness-[0.82] saturate-[0.3]"
              />
            ) : (
              <div className="h-full w-full bg-[radial-gradient(ellipse_at_top_right,_#1E3A5F_0%,_#111827_65%)]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#111827]/95 via-[#111827]/80 to-[#111827]/50" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-transparent to-[#111827]/55" />
          </div>

          {/* Main Hero Copy */}
          <div className="relative z-10 mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-5 py-20 sm:px-8 lg:py-24">
            <div className="max-w-3xl">
              <p className="mb-4 text-sm font-medium tracking-normal text-[#94A3B8]">
                Private Strength Club · Personal Coaching · Open Mon–Sat
              </p>

              <h1
                className="font-display font-bold leading-[1.1] tracking-normal text-white [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 4.6vw, 4rem)' }}
              >
                Level Up Your Fitness at{' '}
                <span className="text-[#38BDF8]">{GYM_CONFIG.brandName}</span>
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Modern equipment, certified trainers, and result-driven workout programs
                designed to transform your strength and stamina.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => scrollToSection('book-trial')}
                  className="inline-flex min-h-[50px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm bg-[#38BDF8] px-7 py-3 text-base font-semibold tracking-normal text-[#0F172A] transition-colors duration-150 hover:bg-[#7DD3FC]"
                >
                  <span>Book 1-Day Free Trial</span>
                  <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('facilities')}
                  className="inline-flex min-h-[50px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-sm border border-[#94A3B8]/40 bg-[#111827]/55 px-6 py-3 text-base font-medium text-slate-200 backdrop-blur-sm transition-colors duration-150 hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-white"
                >
                  Tour Our Facilities
                </button>
              </div>
            </div>
          </div>

          {/* Full-Width Quick Stats Strip */}
          <div className="relative z-10 border-t border-slate-700/60 bg-[#111827]/88 backdrop-blur-md">
            <div className="mx-auto grid max-w-[1240px] grid-cols-1 divide-y divide-slate-700/60 px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-8">
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.label}
                  className="flex items-baseline justify-between gap-4 py-5 sm:flex-col sm:items-start sm:justify-center sm:px-6 sm:first:pl-0 sm:last:pr-0"
                >
                  <span className="font-display text-2xl font-bold tracking-normal text-[#38BDF8] tabular-nums sm:text-3xl">
                    {stat.value}
                  </span>
                  <span className="text-sm font-medium text-[#94A3B8]">{stat.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Workout Programs (4-Card Grid) */}
        <section id="programs" className="border-b border-slate-800 bg-[#111827] py-20 lg:py-28">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className="mb-2 text-sm font-medium text-[#38BDF8]">Signature Training Tracks</p>
                <h2
                  className="font-display font-bold leading-[1.14] tracking-normal text-white [text-wrap:balance]"
                  style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.65rem)' }}
                >
                  Workout Programs Built for Real Progress
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-[#94A3B8]">
                Every program begins with a trainer assessment during your free trial session—no
                guesswork, no generic routines.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {PROGRAMS.map((program) => {
                const Icon = program.icon;
                return (
                  <article
                    key={program.id}
                    className="group flex flex-col overflow-hidden rounded-sm border border-slate-700/70 bg-[#1F2937] transition-colors duration-200 hover:border-[#38BDF8]/70"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#162032]">
                      <ImageWithFallback
                        src={program.image}
                        alt={program.imageAlt}
                        fallbackIcon={Icon}
                        fallbackTitle={program.title}
                        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1F2937] via-transparent to-transparent opacity-75" />
                    </div>

                    <div className="flex flex-1 flex-col p-6">
                      <div className="mb-3 flex items-center justify-between gap-2 text-xs font-medium text-[#94A3B8]">
                        <span className="font-display text-base font-semibold tracking-normal text-[#38BDF8] tabular-nums">
                          {program.index}.
                        </span>
                        <span className="truncate">{program.focusLabel}</span>
                      </div>

                      <h3 className="font-display text-lg font-semibold leading-snug tracking-normal text-white">
                        {program.title}
                      </h3>

                      <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-300">
                        {program.description}
                      </p>

                      <button
                        type="button"
                        onClick={() => handleProgramSelect(program.goalValue)}
                        className="mt-6 inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 whitespace-nowrap border-b border-[#38BDF8]/55 pb-1 text-sm font-semibold text-[#38BDF8] transition-colors hover:border-white hover:text-white"
                      >
                        <span>Try This Program Free</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Why Choose FIT CLASS XP / Facilities (New 6-Icon Card Section) */}
        <section
          id="facilities"
          className="border-b border-slate-800 bg-[#162032] py-20 lg:py-28"
        >
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className="mb-2 text-sm font-medium text-[#38BDF8]">Club Amenities</p>
                <h2
                  className="font-display font-bold leading-[1.14] tracking-normal text-white [text-wrap:balance]"
                  style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.65rem)' }}
                >
                  Why Choose {GYM_CONFIG.brandName}
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-[#94A3B8]">
                Engineered for comfort, performance, and consistency—every detail on the floor is
                built to elevate your daily session.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FACILITIES.map((facility) => {
                const Icon = facility.icon;
                return (
                  <article
                    key={facility.id}
                    className="group flex flex-col rounded-sm border border-slate-700/70 bg-[#1F2937] p-7 transition-colors duration-200 hover:border-[#38BDF8]/60"
                  >
                    <div className="mb-6 flex items-center justify-between">
                      <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-[#38BDF8]/30 bg-[#111827] text-[#38BDF8] transition-colors duration-200 group-hover:border-[#38BDF8] group-hover:bg-[#38BDF8] group-hover:text-[#0F172A]">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <span className="font-display text-sm font-semibold tracking-normal text-[#94A3B8]/60 tabular-nums transition-colors group-hover:text-[#38BDF8]">
                        {facility.index}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-semibold tracking-normal text-white">
                      {facility.title}
                    </h3>

                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                      {facility.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. Member Transformations & Reviews */}
        <section
          id="transformations"
          className="border-b border-slate-800 bg-[#111827] py-20 lg:py-28"
        >
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className="mb-2 text-sm font-medium text-[#38BDF8]">Member Results</p>
                <h2
                  className="font-display font-bold leading-[1.14] tracking-normal text-white [text-wrap:balance]"
                  style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.65rem)' }}
                >
                  Transformations Earned on the Floor
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-[#94A3B8]">
                Real members training across our morning and evening batches with consistent coaching
                and measurable milestones.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {REVIEWS.map((review) => (
                <article
                  key={review.id}
                  className="flex flex-col justify-between rounded-sm border border-slate-700/70 bg-[#1F2937] p-7 transition-colors duration-200 hover:border-[#38BDF8]/50"
                >
                  <div>
                    <div
                      className="mb-5 flex items-center gap-1 text-[#38BDF8]"
                      aria-label="5 out of 5 stars"
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className="h-4 w-4 fill-[#38BDF8] text-[#38BDF8]"
                          aria-hidden="true"
                        />
                      ))}
                    </div>

                    <p className="font-display text-2xl font-bold tracking-normal text-white tabular-nums">
                      {review.result}
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-[#38BDF8]">{review.program}</p>

                    <blockquote className="mt-5 text-sm leading-relaxed text-slate-300 sm:text-[15px]">
                      &ldquo;{review.quote}&rdquo;
                    </blockquote>
                  </div>

                  <div className="mt-8 border-t border-slate-700/70 pt-4">
                    <p className="text-base font-semibold text-white">{review.name}</p>
                    <p className="text-xs text-[#94A3B8]">Verified Studio Member</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. FAQ Accordion Section */}
        <section id="faq" className="border-b border-slate-800 bg-[#162032] py-20 lg:py-28">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Heading Column */}
              <div className="lg:col-span-4">
                <p className="mb-2 text-sm font-medium text-[#38BDF8]">Before You Visit</p>
                <h2
                  className="font-display font-bold leading-[1.15] tracking-normal text-white [text-wrap:balance]"
                  style={{ fontSize: 'clamp(1.75rem, 3vw, 2.45rem)' }}
                >
                  Frequently Asked Questions
                </h2>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#94A3B8]">
                  Quick answers about our free trial experience, daily timings, beginner support,
                  and women-friendly training batches.
                </p>
                <button
                  type="button"
                  onClick={() => scrollToSection('book-trial')}
                  className="mt-7 inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 border-b border-[#38BDF8] pb-1 text-sm font-semibold text-slate-100 transition-colors hover:border-white hover:text-[#38BDF8]"
                >
                  <span>Have another question? Ask on WhatsApp</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Right Accordion List */}
              <div className="divide-y divide-slate-700/70 border-t border-b border-slate-700/70 lg:col-span-8">
                {FAQS.map((faq, idx) => {
                  const isOpen = openFaqId === faq.id;
                  const panelId = `faq-panel-${faq.id}`;
                  const buttonId = `faq-button-${faq.id}`;
                  return (
                    <div key={faq.id} className="bg-transparent">
                      <button
                        id={buttonId}
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => toggleFaq(faq.id)}
                        className="flex min-h-[68px] w-full cursor-pointer items-center justify-between gap-6 py-5 text-left transition-colors hover:text-[#38BDF8]"
                      >
                        <div className="flex items-baseline gap-4">
                          <span className="font-display text-sm font-semibold tracking-normal text-[#38BDF8] tabular-nums">
                            0{idx + 1}.
                          </span>
                          <span className="font-display text-lg font-semibold tracking-normal text-white sm:text-xl">
                            {faq.question}
                          </span>
                        </div>
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border transition-colors ${
                            isOpen
                              ? 'border-[#38BDF8] bg-[#38BDF8] text-[#0F172A]'
                              : 'border-slate-700 bg-[#1F2937] text-[#94A3B8]'
                          }`}
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </span>
                      </button>

                      {isOpen && (
                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={buttonId}
                          className="pb-6 pl-0 text-sm leading-relaxed text-slate-300 sm:pl-9 sm:text-[15px]"
                        >
                          {faq.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 7. Direct-to-Owner Inquiry & Free Trial Form (Exact Same Structure & WhatsApp Redirect) */}
        <section id="book-trial" className="border-b border-slate-800 bg-[#111827] py-20 lg:py-28">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Narrative Column */}
              <div className="flex flex-col justify-between lg:col-span-5">
                <div>
                  <p className="mb-2 text-sm font-medium text-[#38BDF8]">Direct WhatsApp Booking</p>
                  <h2
                    className="font-display font-bold leading-[1.14] tracking-normal text-white [text-wrap:balance]"
                    style={{ fontSize: 'clamp(1.85rem, 3.4vw, 2.75rem)' }}
                  >
                    Claim Your 1-Day Free Trial / Send Inquiry
                  </h2>
                  <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300">
                    Skip the long sign-up desks. Send your details straight to the gym owner on
                    WhatsApp to reserve your free trial workout, tour our floor, and ask about the
                    right training plan for your goals.
                  </p>
                </div>

                <div className="mt-10 space-y-5 border-t border-slate-700/70 pt-8">
                  <div>
                    <h3 className="text-sm font-semibold text-white">What Your Free Trial Covers</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
                      Full floor access for one day · Trainer posture check · Goal-based program
                      guidance for your preferred batch.
                    </p>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">Prefer a Quick Phone Call?</h3>
                    <a
                      href={GYM_CONFIG.phoneHref}
                      className="mt-1.5 inline-flex items-center gap-2 text-sm font-medium text-[#38BDF8] transition-colors hover:text-white"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                      <span className="tabular-nums">{GYM_CONFIG.phoneDisplay}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Right Inquiry Form Card */}
              <div className="rounded-sm border border-slate-700/80 bg-[#1F2937] p-6 sm:p-9 lg:col-span-7">
                <form onSubmit={handleFormSubmit} noValidate className="space-y-5">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {/* Customer Full Name */}
                    <div>
                      <label
                        htmlFor="fullName"
                        className="mb-2 block text-sm font-medium text-slate-100"
                      >
                        Full Name <span className="text-[#38BDF8]">*</span>
                      </label>
                      <input
                        ref={nameInputRef}
                        id="fullName"
                        name="fullName"
                        type="text"
                        required
                        autoComplete="name"
                        placeholder="e.g. Arjun Sharma"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
                        }}
                        aria-invalid={Boolean(errors.fullName)}
                        aria-describedby={errors.fullName ? 'fullName-error' : undefined}
                        className={`min-h-[48px] w-full rounded-sm border bg-[#111827] px-4 text-sm text-white placeholder-slate-500 transition-colors focus:outline-none ${
                          errors.fullName
                            ? 'border-rose-400 focus:border-rose-400'
                            : 'border-slate-600 focus:border-[#38BDF8]'
                        }`}
                      />
                      {errors.fullName && (
                        <p id="fullName-error" className="mt-1.5 text-xs font-medium text-rose-300">
                          {errors.fullName}
                        </p>
                      )}
                    </div>

                    {/* Customer Mobile / WhatsApp Number */}
                    <div>
                      <label
                        htmlFor="phone"
                        className="mb-2 block text-sm font-medium text-slate-100"
                      >
                        Mobile / WhatsApp Number <span className="text-[#38BDF8]">*</span>
                      </label>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        placeholder="e.g. +91 98765 43210"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                        }}
                        aria-invalid={Boolean(errors.phone)}
                        aria-describedby={errors.phone ? 'phone-error' : undefined}
                        className={`min-h-[48px] w-full rounded-sm border bg-[#111827] px-4 text-sm text-white tabular-nums placeholder-slate-500 transition-colors focus:outline-none ${
                          errors.phone
                            ? 'border-rose-400 focus:border-rose-400'
                            : 'border-slate-600 focus:border-[#38BDF8]'
                        }`}
                      />
                      {errors.phone && (
                        <p id="phone-error" className="mt-1.5 text-xs font-medium text-rose-300">
                          {errors.phone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {/* Fitness Goal Dropdown */}
                    <div>
                      <label
                        htmlFor="goal"
                        className="mb-2 block text-sm font-medium text-slate-100"
                      >
                        Fitness Goal
                      </label>
                      <div className="relative">
                        <select
                          id="goal"
                          name="goal"
                          value={goal}
                          onChange={(e) => setGoal(e.target.value as FitnessGoal)}
                          className="min-h-[48px] w-full appearance-none rounded-sm border border-slate-600 bg-[#111827] px-4 pr-10 text-sm text-white transition-colors focus:border-[#38BDF8] focus:outline-none"
                        >
                          <option value="Weight Loss">Weight Loss</option>
                          <option value="Muscle Gain">Muscle Gain</option>
                          <option value="General Fitness">General Fitness</option>
                          <option value="Personal Training">Personal Training</option>
                        </select>
                        <ChevronDown
                          className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#38BDF8]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    {/* Preferred Timing Dropdown */}
                    <div>
                      <label
                        htmlFor="timing"
                        className="mb-2 block text-sm font-medium text-slate-100"
                      >
                        Preferred Timing
                      </label>
                      <div className="relative">
                        <select
                          id="timing"
                          name="timing"
                          value={timing}
                          onChange={(e) => setTiming(e.target.value as PreferredTiming)}
                          className="min-h-[48px] w-full appearance-none rounded-sm border border-slate-600 bg-[#111827] px-4 pr-10 text-sm text-white transition-colors focus:border-[#38BDF8] focus:outline-none"
                        >
                          <option value="Morning Batch">Morning Batch</option>
                          <option value="Evening Batch">Evening Batch</option>
                        </select>
                        <ChevronDown
                          className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#38BDF8]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Optional Message / Question */}
                  <div>
                    <label
                      htmlFor="message"
                      className="mb-2 block text-sm font-medium text-slate-100"
                    >
                      Message or Question{' '}
                      <span className="font-normal text-[#94A3B8]">(Optional)</span>
                    </label>
                    <textarea
                      id="message"
                      name="message"
                      rows={3}
                      placeholder="Ask about batch availability, beginner guidance, or personal coaching..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full resize-none rounded-sm border border-slate-600 bg-[#111827] px-4 py-3 text-sm text-white placeholder-slate-500 transition-colors focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-sm bg-[#38BDF8] px-6 py-3.5 text-sm font-bold tracking-normal text-[#0F172A] transition-colors duration-150 hover:bg-[#7DD3FC] sm:text-base"
                  >
                    <WhatsAppIcon className="h-5 w-5 shrink-0" />
                    <span>Send Message to Gym Owner on WhatsApp</span>
                  </button>

                  {/* Confirmation Banner */}
                  {redirectUrl && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex flex-col gap-3 rounded-sm border border-[#38BDF8]/50 bg-[#38BDF8]/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-2.5 text-sm font-medium text-[#7DD3FC]">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                        <span>Redirecting to Gym Owner&apos;s WhatsApp...</span>
                      </div>
                      <a
                        href={redirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-white underline underline-offset-4 transition-colors hover:text-[#38BDF8]"
                      >
                        <span>Open WhatsApp</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Location & Opening Hours */}
        <section id="location" className="bg-[#162032] py-16 lg:py-20">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
              {/* Address */}
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-[#38BDF8]/30 bg-[#1F2937] text-[#38BDF8]">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-normal text-white">
                    Studio Address
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    {GYM_CONFIG.addressLine1}
                    <br />
                    {GYM_CONFIG.addressLine2}
                  </p>
                </div>
              </div>

              {/* Opening Hours */}
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-[#38BDF8]/30 bg-[#1F2937] text-[#38BDF8]">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-normal text-white">
                    Opening Hours
                  </h3>
                  <p className="mt-1.5 text-sm font-medium text-slate-100 tabular-nums">
                    {GYM_CONFIG.hoursPrimary}
                  </p>
                  <p className="mt-1 text-sm text-[#94A3B8]">{GYM_CONFIG.hoursSecondary}</p>
                </div>
              </div>

              {/* Direct Click-to-Call */}
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-[#38BDF8]/30 bg-[#1F2937] text-[#38BDF8]">
                  <Phone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-normal text-white">
                    Speak With Us
                  </h3>
                  <p className="mt-1.5 text-sm text-[#94A3B8]">
                    Call directly for batch timings and free trial confirmation.
                  </p>
                  <a
                    href={GYM_CONFIG.phoneHref}
                    className="mt-3 inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-sm border border-[#38BDF8]/60 px-4 py-2 text-sm font-semibold text-[#38BDF8] transition-colors hover:bg-[#38BDF8] hover:text-[#0F172A]"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span className="tabular-nums">Call {GYM_CONFIG.phoneDisplay}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-700/60 bg-[#111827] py-8">
        <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-4 px-5 text-sm text-[#94A3B8] sm:flex-row sm:items-center sm:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-display text-base font-bold tracking-normal text-white">
              {GYM_CONFIG.brandName}
            </span>
            <span aria-hidden="true" className="text-[#38BDF8]">
              ·
            </span>
            <span>&copy; {currentYear} {GYM_CONFIG.brandName}. All rights reserved.</span>
          </div>

          <a
            href={GYM_CONFIG.pkWebStudioWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-[#94A3B8] transition-colors hover:text-[#38BDF8]"
          >
            Website Designed &amp; Built by PK Web Studio
          </a>
        </div>
      </footer>

      {/* Floating WhatsApp Button (Bottom-Right) */}
      <a
        href={quickWhatsAppUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with FIT CLASS XP on WhatsApp"
        className="fixed right-5 bottom-5 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#38BDF8] text-[#0F172A] shadow-lg shadow-slate-950/50 transition-transform duration-150 hover:scale-105 hover:bg-[#7DD3FC] focus-visible:outline-white"
      >
        <WhatsAppIcon className="h-7 w-7" />
      </a>
    </div>
  );
}
