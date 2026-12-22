import { useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import { SHOWROOM_EASE, StaggerGrid, StaggerItem } from '../components/ui/motion.tsx';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  MailCheck,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { CarCard } from '../components/CarCard.tsx';
import { EmiCalculator } from '../components/EmiCalculator.tsx';
import { Accordion, Button, Input, Select } from '../components/ui/primitives.tsx';
import { VehicleImage } from '../components/VehicleImage.tsx';
import {
  BODY_TYPE_CARDS,
  HOME_FAQS,
  SHOWROOM_BRANDS,
  TESTIMONIALS,
} from '../data/showroom.ts';
import { Link, usePageMeta, useRouter } from '../lib/router.tsx';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';

const HERO_IMAGE = '/src/assets/images/hero_showroom_coupe_1797665569145.jpg';

const WHY_ITEMS = [
  {
    icon: ShieldCheck,
    title: '210-Point Certified Inspection',
    description:
      'Every vehicle passes mechanical, diagnostic, battery, and paint-depth verification before reaching our floor.',
  },
  {
    icon: Wallet,
    title: 'Same-Day Easy Finance',
    description:
      'Transparent APR options across 12+ partner lenders with zero hidden markups or prepayment fees.',
  },
  {
    icon: RotateCcw,
    title: '7-Day Return Guarantee',
    description:
      'Live with your car for a full week or 400 miles. Exchange or return it effortlessly if it is not the right match.',
  },
  {
    icon: Truck,
    title: 'Free Enclosed Delivery',
    description:
      'Complimentary climate-safe doorstep delivery within 150 miles, plus insured nationwide transport.',
  },
];

const SHOWROOM_TOOLS = [
  {
    icon: CalendarCheck2,
    title: 'Live Test Drive Calendar',
    description: 'Check real-time daily slot availability, reserve your car, and add the invite straight to your calendar.',
    href: '/test-drive',
    cta: 'Check Open Slots',
  },
  {
    icon: GitCompare,
    title: 'Compare & Web Research',
    description: 'Line up three vehicles side-by-side and search live specs, pricing, and ownership highlights.',
    href: '/compare',
    cta: 'Compare Vehicles',
  },
  {
    icon: Calculator,
    title: 'Loan & EV Cost Calculators',
    description: 'Estimate monthly EMI installments, compare loan terms, and model annual fuel vs electric savings.',
    href: '/finance',
    cta: 'Open Calculators',
  },
  {
    icon: MailCheck,
    title: 'Instant Confirmation Receipts',
    description: 'Every booking and inquiry prepares a clear confirmation summary synced with our concierge desk.',
    href: '/contact',
    cta: 'Contact Concierge',
  },
];

const revealProps = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] as const },
};

export function HomePage() {
  usePageMeta(
    'AutoVista Motors – Drive Your Dream Today',
    'Browse certified luxury SUVs, sedans, hatchbacks, coupes, and electric vehicles. Check live test drive availability, compare specs, and calculate monthly payments.',
  );

  const { allCars } = useVehicleMedia();
  const MAKES = Array.from(new Set(allCars.map((c) => c.make))).sort();
  const { navigate } = useRouter();
  const heroRef = useRef<HTMLElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroImgY = useTransform(heroScroll, [0, 1], ['0%', '14%']);
  const heroImgScale = useTransform(heroScroll, [0, 1], [1, 1.07]);

  const [make, setMake] = useState('All');
  const [model, setModel] = useState('');
  const [maxPrice, setMaxPrice] = useState('75000');
  const [testimonialIndex, setTestimonialIndex] = useState(0);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (make && make !== 'All') params.set('make', make);
    if (model.trim()) params.set('model', model.trim());
    if (maxPrice && Number(maxPrice) < 75000) params.set('maxPrice', maxPrice);
    const qs = params.toString();
    navigate(qs ? `/cars?${qs}` : '/cars');
  };

  const scrollCarousel = (dir: -1 | 1) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 380, behavior: 'smooth' });
  };

  const activeTestimonial = TESTIMONIALS[testimonialIndex];

  return (
    <div className="bg-[#0B0B0F] text-white">
      {/* 1. Cinematic Full-Width Hero with Smooth Scroll Parallax */}
      <section
        ref={heroRef}
        className="relative min-h-[100svh] sm:min-h-[92vh] flex items-end lg:items-center overflow-hidden pt-24 pb-14 sm:pb-16"
      >
        <motion.div
          style={{ y: heroImgY, scale: heroImgScale }}
          className="absolute inset-0 will-change-transform"
        >
          <VehicleImage
            src={HERO_IMAGE}
            alt="Obsidian black luxury grand tourer sports coupe inside the AutoVista Motors showroom"
            loading="eager"
            fetchPriority="high"
            className="w-full h-full object-cover object-center"
          />
        </motion.div>

        {/* Measured scrim for crisp contrast on left headline zone */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B0B0F]/95 via-[#0B0B0F]/72 to-[#0B0B0F]/22"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F] via-transparent to-[#0B0B0F]/45"
        />
        {/* Subtle luxury overhead showroom radial spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] sm:h-[560px] sm:w-[560px] rounded-full bg-[radial-gradient(circle,rgba(225,29,46,0.16)_0%,rgba(225,29,46,0.03)_45%,transparent_72%)] ambient-spotlight"
        />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="text-sm font-medium text-[#E11D2E] mb-4"
            >
              West Hollywood · Certified Luxury Showroom
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.05 }}
              className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.05]"
            >
              Drive Your Dream Today
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              className="mt-5 text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl"
            >
              Hand-selected SUVs, executive sedans, performance hatchbacks, coupes, and electric
              vehicles—backed by live calendar booking, research tools, and transparent financing.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.18, ease: SHOWROOM_EASE }}
              className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4"
            >
              <Link
                href="/test-drive"
                className="inline-flex items-center justify-center h-12 px-7 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-all hover:-translate-y-0.5 active:scale-[0.98] shadow-[0_10px_28px_-8px_rgba(225,29,46,0.65)] whitespace-nowrap"
              >
                Book a Test Drive
              </Link>
              <Link
                href="/compare"
                className="inline-flex items-center justify-center h-12 px-7 rounded-lg border border-white/20 hover:border-white/40 bg-white/[0.04] backdrop-blur-sm text-sm font-medium text-white transition-all hover:-translate-y-0.5 active:scale-[0.98] whitespace-nowrap"
              >
                Compare & Research
              </Link>
            </motion.div>
          </div>

          {/* Inline Glass Search Bar */}
          <motion.form
            onSubmit={handleHeroSearch}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.25 }}
            aria-label="Search showroom inventory"
            className="mt-12 glass-overlay rounded-xl p-4 sm:p-5 max-w-4xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
              <div>
                <label htmlFor="hero-make" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Make
                </label>
                <Select id="hero-make" value={make} onChange={(e) => setMake(e.target.value)}>
                  <option value="All">All Makes</option>
                  {MAKES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="hero-model" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Model
                </label>
                <Input
                  id="hero-model"
                  type="text"
                  placeholder="e.g. Corolla, Fortuner, Model 3..."
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="hero-price" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Max Price
                </label>
                <Select
                  id="hero-price"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="tabular-nums"
                >
                  <option value="75000">Any Price</option>
                  <option value="20000">Under $20,000</option>
                  <option value="30000">Under $30,000</option>
                  <option value="45000">Under $45,000</option>
                  <option value="65000">Under $65,000</option>
                </Select>
              </div>
              <Button type="submit" size="md" className="w-full">
                <Search className="h-4 w-4" aria-hidden="true" />
                Search Cars
              </Button>
            </div>
          </motion.form>
        </div>
      </section>

      {/* 2. Featured Cars Carousel */}
      <motion.section {...revealProps} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-sm font-medium text-[#E11D2E]">Curated Selection</p>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Featured Vehicles
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/cars"
              className="text-sm font-medium text-zinc-300 hover:text-white transition-colors mr-2 whitespace-nowrap"
            >
              View all {allCars.length}
            </Link>
            <button
              type="button"
              onClick={() => scrollCarousel(-1)}
              aria-label="Scroll featured cars left"
              className="h-10 w-10 rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white hover:border-white/35 transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollCarousel(1)}
              aria-label="Scroll featured cars right"
              className="h-10 w-10 rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white hover:border-white/35 transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="flex gap-6 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-4 -mx-4 px-4 sm:mx-0 sm:px-0"
        >
          {(allCars.filter((c) => c.featured).length > 0
            ? allCars.filter((c) => c.featured)
            : allCars
          )
            .slice(0, 6)
            .map((car) => (
            <div
              key={car.id}
              className="snap-start shrink-0 w-[85vw] sm:w-[340px] lg:w-[380px]"
            >
              <CarCard car={car} />
            </div>
          ))}
        </div>
      </motion.section>

      {/* 3. Digital Showroom Suite (All 7 Workflow Capabilities in Clean Editorial Form) */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/[0.06]"
      >
        <div className="max-w-xl mb-10">
          <p className="text-sm font-medium text-[#E11D2E]">Concierge Tools</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Every Step, Seamlessly Connected
          </h2>
        </div>

        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SHOWROOM_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <StaggerItem key={tool.title} className="h-full">
                <Link
                  href={tool.href}
                  className="group showroom-card glass-panel rounded-xl p-6 h-full flex flex-col justify-between gap-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#E11D2E]/50"
                >
                  <div className="space-y-3">
                    <Icon className="h-5 w-5 text-[#E11D2E]" aria-hidden="true" />
                    <h3 className="font-display text-lg font-semibold text-white">{tool.title}</h3>
                    <p className="text-sm leading-relaxed text-zinc-400">{tool.description}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-white group-hover:text-[#E11D2E] transition-colors">
                    {tool.cta}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </Link>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </motion.section>

      {/* 4. Browse by Body Type & Browse by Brand */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/[0.06]"
      >
        <div className="mb-10">
          <p className="text-sm font-medium text-[#E11D2E]">Shop by Silhouette</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Browse by Body Type
          </h2>
        </div>

        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {BODY_TYPE_CARDS.map((item) => (
            <StaggerItem key={item.type}>
              <Link
                href={`/cars?bodyType=${encodeURIComponent(item.type)}`}
                className="group showroom-card block relative aspect-[4/3] rounded-xl overflow-hidden border border-white/[0.08] bg-[#121218] transition-all duration-300 hover:-translate-y-1 hover:border-white/25"
              >
                <VehicleImage
                  src={item.image}
                  alt={`${item.type} vehicles at AutoVista Motors`}
                  className="w-full h-full transition-transform duration-500 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F]/95 via-[#0B0B0F]/30 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 flex items-end justify-between">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-white">{item.type}</h3>
                    <p className="text-xs text-zinc-300 mt-0.5">{item.subtitle}</p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-zinc-300 group-hover:text-[#E11D2E] group-hover:translate-x-1 transition-all"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGrid>

        {/* Brand logo grid: balanced 5x2 layout on tablet/desktop, 2x5 on mobile */}
        <div className="mt-20">
          <div className="flex items-end justify-between gap-4 mb-8">
            <h3 className="font-display text-2xl font-bold tracking-tight text-white">
              Browse by Brand
            </h3>
            <Link
              href="/cars"
              className="text-sm text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
            >
              All makes
            </Link>
          </div>
          <StaggerGrid stagger={0.04} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4">
            {SHOWROOM_BRANDS.map((brand) => (
              <StaggerItem key={brand.name}>
                <Link
                  href={`/cars?make=${encodeURIComponent(brand.name)}`}
                  className="group showroom-card glass-panel rounded-xl py-5 px-3 flex flex-col items-center justify-center gap-2 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E11D2E]/60"
                >
                  <span className="font-display text-lg font-bold tracking-wider text-white/90 group-hover:text-[#E11D2E] transition-colors">
                    {brand.code}
                  </span>
                  <span className="text-xs text-zinc-400 group-hover:text-white transition-colors truncate max-w-full">
                    {brand.name}
                  </span>
                </Link>
              </StaggerItem>
            ))}
          </StaggerGrid>
        </div>
      </motion.section>

      {/* 5. Why Choose Us */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 border-t border-white/[0.06]"
      >
        <div className="max-w-xl mb-12">
          <p className="text-sm font-medium text-[#E11D2E]">The AutoVista Standard</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Why Drivers Choose Us
          </h2>
        </div>

        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
          {WHY_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <StaggerItem key={item.title} className="space-y-3.5 pt-5 border-t border-white/[0.12]">
                <Icon className="h-5 w-5 text-[#E11D2E]" aria-hidden="true" />
                <h3 className="font-display text-lg font-semibold text-white">{item.title}</h3>
                <p className="text-sm leading-relaxed text-zinc-400">{item.description}</p>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </motion.section>

      {/* 6. EMI Calculator Section */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 border-t border-white/[0.06]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-[#E11D2E]">Transparent Financing</p>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Estimate Your Monthly Payment
            </h2>
          </div>
          <p className="text-sm text-zinc-400 max-w-sm">
            Adjust down payment, term length from 12 to 84 months, and APR to preview live
            installments.
          </p>
        </div>

        <EmiCalculator initialPrice={49500} />
      </motion.section>

      {/* 7. Testimonials Slider */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 border-t border-white/[0.06]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-4 space-y-4">
            <p className="text-sm font-medium text-[#E11D2E]">Verified Owners</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Words From the Driver’s Seat
            </h2>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  setTestimonialIndex(
                    (prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length,
                  )
                }
                aria-label="Previous testimonial"
                className="h-10 w-10 rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white hover:border-white/35 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setTestimonialIndex((prev) => (prev + 1) % TESTIMONIALS.length)}
                aria-label="Next testimonial"
                className="h-10 w-10 rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white hover:border-white/35 transition-colors cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
              <span className="text-xs text-zinc-400 tabular-nums ml-2">
                {testimonialIndex + 1} / {TESTIMONIALS.length}
              </span>
            </div>
          </div>

          <div className="lg:col-span-8">
            <AnimatePresence mode="wait">
              <motion.blockquote
                key={activeTestimonial.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.28, ease: SHOWROOM_EASE }}
                className="glass-panel rounded-xl p-6 sm:p-10"
              >
                <p className="font-display text-xl sm:text-2xl font-medium text-white leading-snug">
                  “{activeTestimonial.quote}”
                </p>
                <footer className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-medium text-white">{activeTestimonial.name}</p>
                    <p className="text-xs text-zinc-400 mt-0.5">{activeTestimonial.role}</p>
                  </div>
                  <span className="text-xs text-zinc-300">{activeTestimonial.vehicle}</span>
                </footer>
              </motion.blockquote>
            </AnimatePresence>
          </div>
        </div>
      </motion.section>

      {/* 8. FAQ Accordion */}
      <motion.section
        {...revealProps}
        className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-20 border-t border-white/[0.06]"
      >
        <div className="text-center mb-10">
          <p className="text-sm font-medium text-[#E11D2E]">Common Questions</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Frequently Asked Questions
          </h2>
        </div>
        <Accordion items={HOME_FAQS} />
      </motion.section>

      {/* 9. Final CTA Banner */}
      <motion.section {...revealProps} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-24">
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#1A1216] via-[#121218] to-[#0B0B0F] px-6 py-14 sm:px-12 sm:py-16 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Ready to Take the Wheel?
            </h2>
            <p className="mt-3 text-base text-zinc-300">
              Check real-time slot availability or schedule a test drive delivered straight to your
              door.
            </p>
          </div>
          <div className="flex flex-wrap gap-3.5 shrink-0">
            <Link
              href="/test-drive"
              className="inline-flex items-center justify-center h-12 px-7 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              Book a Test Drive
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center h-12 px-7 rounded-lg border border-white/20 hover:border-white/40 text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              Contact Showroom
            </Link>
          </div>
        </div>
      </motion.section>
    </div>
  );
}
