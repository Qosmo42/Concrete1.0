import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Cake,
  Clock,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { IMAGES, OCCASION_COLLECTIONS, PRODUCTS } from '../data/catalog';
import { formatUsd } from '../utils/commerce';
import { usePageMeta, useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { CakeImage } from '../components/CakeImage';

const HERO_SLIDES = [
  {
    eyebrow: 'Artisan Celebration Cakes',
    headline: 'OneBakeVilla. Handcrafted cakes delivered fresh.',
    subcopy: 'Fresh celebration cakes, baked daily and delivered same-day.',
    image: IMAGES.heroCelebration,
    alt: 'OneBakeVilla white pleated buttercream celebration cake crowned with fresh crimson roses',
    primaryLabel: 'Shop Now',
    primaryTo: '/collections/all',
    secondaryLabel: 'Explore Cakes',
    secondaryTo: '/collections/occasions',
  },
  {
    eyebrow: 'Rich Dessert Indulgence',
    headline: 'Red velvet & dark Belgian chocolate magic.',
    subcopy: 'Double-layered dessert sponges finished in whipped ganache and cream cheese.',
    image: IMAGES.dessertChocolateVelvet,
    alt: 'OneBakeVilla Mix red velvet and dark chocolate ganache cake on travertine stand',
    primaryLabel: 'Shop Dessert Cakes',
    primaryTo: '/collections/dessert-cakes',
    secondaryLabel: 'Explore Cakes',
    secondaryTo: '/collections/all',
  },
  {
    eyebrow: 'Signature Wedding & Milestone Cakes',
    headline: 'Tiered wedding & milestone cakes made fresh.',
    subcopy: 'Handcrafted ivory buttercream and fondant centrepieces crafted for unforgettable receptions.',
    image: IMAGES.anniversaryDouble,
    alt: 'Two-tier ivory buttercream anniversary and wedding cake with garden roses and gold leaf',
    primaryLabel: 'Shop Wedding Cakes',
    primaryTo: '/collections/wedding',
    secondaryLabel: 'Explore Occasions',
    secondaryTo: '/collections/occasions',
  },
];

const WHY_CHOOSE = [
  {
    icon: Award,
    title: 'Customer Rewards',
    desc: 'Enjoy loyalty discounts on every purchase and make every celebration count.',
  },
  {
    icon: Clock,
    title: 'Always Open',
    desc: 'Open daily for your convenience—freshly baked and serving you 7 days a week.',
  },
  {
    icon: Truck,
    title: 'Fast Delivery',
    desc: 'Get your cakes delivered quickly and chilled right in your neighbourhood.',
  },
  {
    icon: ShieldCheck,
    title: 'Direct Confirmation',
    desc: 'Confirm availability and receive payment instructions directly from our team on WhatsApp.',
  },
];

const PROMO_BANNERS = [
  {
    title: 'Celebrate your anniversary',
    caption: 'Elegant buttercream & double delight centrepieces',
    image: IMAGES.anniversaryDouble,
    to: '/collections/anniversary',
  },
  {
    title: 'Fresh loaf cakes',
    caption: 'Warm spiced banana loaves & everyday bakery bakes',
    image: IMAGES.treatsLoafCupcakes,
    to: '/collections/loaf-cakes',
  },
  {
    title: 'Dessert favourites',
    caption: 'Chocolate Magic, OneBakeVilla Mix, and Cake in a Can',
    image: IMAGES.dessertChocolateVelvet,
    to: '/collections/dessert-cakes',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: Cake,
    title: 'Choose your cake',
    desc: 'Pick a ready-today bestseller or explore our curated celebration and occasion collections.',
  },
  {
    step: '02',
    icon: Sparkles,
    title: 'Pick your options',
    desc: 'Select your preferred cake size, sponge flavour, decoration style, and personal greeting.',
  },
  {
    step: '03',
    icon: Star,
    title: 'We help you choose',
    desc: 'Not sure what fits? Our studio team matches cake tiers and portions to your guest count.',
  },
  {
    step: '04',
    icon: Truck,
    title: 'Baked and delivered',
    desc: 'Book on WhatsApp and receive same-day pickup or chilled delivery in your preferred time window.',
  },
];

export function HomePage() {
  usePageMeta(
    'OneBakeVilla – Celebration Cakes & Same-Day Delivery',
    'Fresh celebration cakes, buttercream and dessert cakes, cake in a can, and custom cake designs baked daily with same-day chilled delivery.'
  );

  const { reviews } = useStore();
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [activeTab, setActiveTab] = useState<'buttercream' | 'dessert' | 'treats'>('buttercream');
  const [reviewStart, setReviewStart] = useState(0);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused]);

  const currentSlide = HERO_SLIDES[slideIdx];

  const bestsellerProducts = PRODUCTS.filter((p) => p.bestsellerGroup === activeTab).slice(0, 4);
  const homeOccasions = OCCASION_COLLECTIONS.slice(0, 4);

  const visibleReviews = [0, 1, 2].map(
    (offset) => reviews[(reviewStart + offset) % reviews.length]
  );

  return (
    <div>
      {/* SECTION 1: HERO / BRAND INTRODUCTION */}
      <section className="relative bg-[#1E120E] text-white overflow-hidden">
        <div className="relative min-h-[500px] lg:min-h-[580px] max-w-[1440px] mx-auto flex items-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={slideIdx}
              initial={{ opacity: 0.35 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.35 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
            >
              <CakeImage
                src={currentSlide.image}
                alt={currentSlide.alt}
                priority
                className="w-full h-full object-cover object-center lg:object-right"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#1A0D0A]/94 via-[#1A0D0A]/75 to-[#1A0D0A]/25" />
            </motion.div>
          </AnimatePresence>

          <div className="relative z-10 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
            <div className="max-w-xl space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#F6CE3B]">
                {currentSlide.eyebrow}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold leading-[1.08] tracking-tight text-white">
                {currentSlide.headline}
              </h1>
              <p className="text-base sm:text-lg text-white/85 leading-relaxed max-w-md">
                {currentSlide.subcopy}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-4">
                <Link
                  to={currentSlide.primaryTo}
                  className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
                >
                  {currentSlide.primaryLabel}
                </Link>
                <Link
                  to={currentSlide.secondaryTo}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-lg border border-white/30 hover:bg-white/10 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{currentSlide.secondaryLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>

          <div className="absolute bottom-5 right-6 z-10 flex items-center gap-3">
            <div className="flex items-center gap-2">
              {HERO_SLIDES.map((s, idx) => (
                <button
                  key={s.headline}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  aria-pressed={slideIdx === idx}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    slideIdx === idx ? 'w-7 bg-white' : 'w-2 bg-white/45 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Play hero slideshow' : 'Pause hero slideshow'}
              className="p-1.5 rounded-full bg-black/35 hover:bg-black/55 text-white text-xs cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 2: BESTSELLING PRODUCTS */}
      <section className="py-16 lg:py-20 bg-white dark:bg-[#120B09]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                Our Bestsellers
              </h2>
              <div className="w-12 h-1 bg-[#F6CE3B] rounded-full mt-2.5" />
            </div>

            <div
              role="tablist"
              aria-label="Our Bestsellers categories"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F8F4EE] dark:bg-[#1D1310] rounded-xl"
            >
              {[
                { id: 'buttercream', label: 'Buttercream Cakes' },
                { id: 'dessert', label: 'Dessert Cakes' },
                { id: 'treats', label: 'OneBakeVilla Treats' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white dark:bg-[#271A16] text-[#1A1715] dark:text-[#F5EFEA] shadow-xs'
                      : 'text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {bestsellerProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          <div className="mt-10 text-center">
            <Link
              to="/collections/all"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-black/15 dark:border-white/20 hover:border-[#47180e] dark:hover:border-[#E8A889] text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA] transition-colors"
            >
              <span>Shop All Cakes</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 3: WHY CHOOSE US */}
      <section className="py-14 bg-[#F8F4EE] dark:bg-[#1D1310] border-y border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
              Why choose OneBakeVilla?
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {WHY_CHOOSE.map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="text-center space-y-2.5 px-2">
                  <div className="w-11 h-11 mx-auto rounded-xl bg-white dark:bg-[#271A16] border border-black/[0.07] dark:border-white/[0.1] flex items-center justify-center text-[#47180e] dark:text-[#E8A889]">
                    <Icon className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <h3 className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">{feat.title}</h3>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 4: PROMOTIONAL BANNERS */}
      <section className="py-16 bg-white dark:bg-[#120B09]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PROMO_BANNERS.map((banner) => (
              <Link
                key={banner.title}
                to={banner.to}
                className="group block rounded-2xl overflow-hidden bg-white dark:bg-[#1A110E] border border-black/[0.07] dark:border-white/[0.08] hover:shadow-md transition-all"
              >
                <div className="aspect-[4/3] bg-[#F8F4EE] dark:bg-[#271A16] overflow-hidden">
                  <CakeImage
                    src={banner.image}
                    alt={banner.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-5">
                  <h2 className="font-display text-xl font-bold text-[#1A1715] dark:text-[#F5EFEA] group-hover:text-[#47180e] dark:group-hover:text-[#E8A889] transition-colors">
                    {banner.title}
                  </h2>
                  <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1">{banner.caption}</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#47180e] dark:text-[#E8A889]">
                    Shop now <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 5: BROWSE BY OCCASION */}
      <section className="py-16 bg-white dark:bg-[#120B09] border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                Browse by occasion.
              </h2>
              <div className="w-12 h-1 bg-[#F6CE3B] rounded-full mt-2.5" />
            </div>
            <Link
              to="/collections/occasions"
              className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] hover:underline inline-flex items-center gap-1"
            >
              <span>See all occasions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {homeOccasions.map((occ) => (
              <Link
                key={occ.slug}
                to={`/collections/${occ.slug}`}
                className="group rounded-2xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] flex flex-col transition-all hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="aspect-[4/3] overflow-hidden">
                  <CakeImage
                    src={occ.image}
                    alt={occ.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] group-hover:text-[#47180e] dark:group-hover:text-[#E8A889] transition-colors">
                      {occ.title.replace(' Cakes', '')}
                    </h3>
                    <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1 line-clamp-2 leading-relaxed">
                      {occ.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <span className="tabular-nums text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
                      {occ.startingPrice ? `From ${formatUsd(occ.startingPrice)}` : 'Custom Quote'}
                    </span>
                    <span className="w-7 h-7 rounded-full bg-white dark:bg-[#271A16] text-[#47180e] dark:text-[#E8A889] flex items-center justify-center shadow-xs group-hover:bg-[#47180e] dark:group-hover:bg-[#7D2E1D] group-hover:text-white transition-colors">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 6: HOW IT WORKS + BRAND STATEMENT */}
      <section className="py-16 lg:py-20 bg-[#F8F4EE] dark:bg-[#1D1310] border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
              How it works.
            </h2>
            <div className="w-12 h-1 bg-[#F6CE3B] rounded-full mt-2.5" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="p-6 rounded-2xl bg-white dark:bg-[#1A110E] border border-black/[0.06] dark:border-white/[0.08] space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="tabular-nums font-display text-2xl font-bold text-[#47180e] dark:text-[#E8A889]">
                      {item.step}
                    </span>
                    <Icon className="w-5 h-5 text-[#1A1715]/70 dark:text-[#F5EFEA]/70" strokeWidth={1.75} />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">{item.title}</h3>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-14 rounded-3xl bg-[#47180e] text-white px-8 py-12 sm:px-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold">
                Baked With Care For You
              </h2>
              <p className="text-sm sm:text-base text-white/80 mt-1.5">
                Made for every celebration—since 2009 at OneBakeVilla, Everleigh Estate Greenbank, Australia.
              </p>
            </div>
            <Link
              to="/collections/all"
              className="px-6 py-3 rounded-xl bg-[#F6CE3B] hover:bg-[#E7BE28] text-[#1A1715] text-sm font-bold whitespace-nowrap transition-colors"
            >
              Shop Cakes
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 8: CUSTOMER TESTIMONIALS */}
      <section className="py-16 bg-white dark:bg-[#120B09] border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-2">
                What our customers say
              </p>
              <div className="flex items-center gap-4">
                <span className="tabular-nums font-display text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  4.8
                </span>
                <div>
                  <div className="flex items-center gap-0.5 text-[#F6CE3B]" aria-label="4.8 out of 5 stars">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star key={s} className="w-4 h-4 fill-current" />
                    ))}
                  </div>
                  <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
                    From 491 verified reviews across all cakes
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReviewStart((i) => (i - 1 + reviews.length) % reviews.length)}
                  aria-label="Previous testimonials"
                  className="p-2 rounded-lg border border-black/10 dark:border-white/15 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setReviewStart((i) => (i + 1) % reviews.length)}
                  aria-label="Next testimonials"
                  className="p-2 rounded-lg border border-black/10 dark:border-white/15 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <Link
                to="/pages/reviews"
                className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] hover:underline whitespace-nowrap"
              >
                Read All Reviews →
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {visibleReviews.map((rev) => (
              <blockquote
                key={rev.id}
                className="p-6 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-0.5 text-[#F6CE3B] mb-3">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm text-[#1A1715] dark:text-[#F5EFEA] leading-relaxed">“{rev.comment}”</p>
                </div>
                <footer className="text-xs text-[#6B625B] dark:text-[#BFAEA6] font-medium">
                  {rev.author} <span aria-hidden="true">·</span> {rev.location}
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
