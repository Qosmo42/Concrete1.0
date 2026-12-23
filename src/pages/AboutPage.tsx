import { Link } from 'react-router-dom';
import { IMAGES } from '../data/catalog';
import { usePageMeta } from '../context/StoreContext';
import { CakeImage } from '../components/CakeImage';

const VALUES = [
  {
    title: 'Baked Fresh Every Morning',
    desc: 'We never freeze finished celebration cakes. Every sponge, buttercream batch, and ganache glaze is prepared fresh each day across our kitchens.',
  },
  {
    title: 'Honest Local Access',
    desc: 'Baked daily at Everleigh Estate Greenbank, Australia, bringing studio-grade celebration cakes straight to your table.',
  },
  {
    title: 'Care in Every Detail',
    desc: 'From clean handwritten inscriptions to chilled delivery vans, we treat every birthday, anniversary, and wedding cake as a personal milestone.',
  },
];

export function AboutPage() {
  usePageMeta(
    'About OneBakeVilla | Celebration Cake Studio Since 2009',
    'Discover the story, mission, vision, and bakery craftsmanship behind OneBakeVilla at Everleigh Estate Greenbank, Australia.'
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">
            Our Story · Since 2009
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#1A1715] dark:text-[#F5EFEA] leading-tight">
            Baked With Care For Every Celebration
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
            Founded in 2009, OneBakeVilla &amp; Confections grew from a passion for moist, reliable celebration sponges into a beloved cake studio at Everleigh Estate Greenbank, Australia.
          </p>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
            Whether you pick up a spontaneous birthday Marble Cake from our Greenbank studio or book a multi-tier wedding centrepiece online, our promise stays unchanged: honest ingredients, crisp craftsmanship, and on-time delivery.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to="/collections/all"
              className="px-6 py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold"
            >
              Explore Our Cakes
            </Link>
            <Link
              to="/pages/find-us"
              className="px-6 py-3 rounded-xl border border-black/15 dark:border-white/15 text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA]"
            >
              Visit Our Studio
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6 aspect-[4/3] rounded-3xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310]">
          <CakeImage
            src={IMAGES.customFondant}
            alt="OneBakeVilla artisan pastry studio kitchen"
            priority
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-8 rounded-3xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">Our Mission</p>
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            Make effortless, fresh celebration cakes accessible on the same day.
          </h2>
          <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
            To combine warm hospitality with disciplined patisserie standards so families and teams can celebrate without compromise—even at short notice.
          </p>
        </div>
        <div className="p-8 rounded-3xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">Our Vision</p>
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            The benchmark for celebration baking and joyful gifting.
          </h2>
          <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
            To be the first bakery families think of for birthdays, weddings, anniversaries, and everyday moments of sweetness.
          </p>
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">Core Values</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {VALUES.map((val, i) => (
            <div key={val.title} className="p-6 rounded-2xl bg-white dark:bg-[#1A110E] border border-black/10 dark:border-white/10 space-y-2.5">
              <span className="tabular-nums font-display text-xl font-bold text-[#47180e] dark:text-[#E8A889]">
                0{i + 1}
              </span>
              <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">{val.title}</h3>
              <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">{val.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
