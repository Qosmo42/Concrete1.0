import { CONTAINER_CLASS } from '../data/siteData';
import { useI18n } from '../i18n';

const FEATURED_BRANDS = [
  { name: 'Panasonic', file: 'panasonic.png' },
  { name: 'Samsung', file: 'samsung.png' },
];

const MARQUEE_BRANDS = [
  { name: 'LG', file: 'lg.png' },
  { name: 'Bosch', file: 'bosch.png' },
  { name: 'Hisense', file: 'hisense.png' },
  { name: 'Haier', file: 'haier.png' },
  { name: 'Whirlpool', file: 'whirlpool.png' },
  { name: 'Electrolux', file: 'electrolux.png' },
  { name: 'Beko', file: 'beko.png' },
  { name: 'Miele', file: 'miele.png' },
  { name: 'Sharp', file: 'sharp.png' },
  { name: 'Siemens', file: 'siemens.png' },
  { name: 'Ariston', file: 'ariston.png' },
  { name: 'Indesit', file: 'indesit.png' },
  { name: 'Hotpoint', file: 'hotpoint.png' },
  { name: 'Kenwood', file: 'kenwood.png' },
  { name: 'Daewoo Electronics', file: 'daewoo.png' },
  { name: 'Hitachi', file: 'hitachi.png' },
  { name: 'Westpoint', file: 'westpoint.png' },
  { name: 'Blomberg', file: 'blomberg.png' },
  { name: 'Baumat', file: 'baumat.png' },
  { name: 'Philips', file: 'philips.png' },
];

export function BrandsMarquee() {
  const { t } = useI18n();
  return (
    <section
      id="brands"
      aria-labelledby="brands-title"
      className="overflow-x-clip border-y border-[#e3eaf3] bg-[#f8faff] py-10 md:py-16"
    >
      <div className={`${CONTAINER_CLASS} mb-6 text-center sm:mb-8`}>
        <h2
          id="brands-title"
          className="text-balance text-[24px] font-semibold leading-tight text-[#152c46] sm:text-[32px]"
        >
          {t('Brands we repair')}
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-[#3c4043] sm:text-base">
          {t('Service and repairs across major washing machine brands in Sharjah.')}
        </p>

        {/* Two featured brands fixed in focus directly above the marquee strip */}
        <div className="mx-auto mt-6 flex max-w-[560px] items-center justify-center gap-3 sm:mt-7 sm:gap-5">
          {FEATURED_BRANDS.map((brand) => (
            <div
              key={brand.file}
              className="flex h-20 w-[calc(50%-0.375rem)] max-w-[250px] items-center justify-center rounded-2xl border-2 border-[#a8c7fa] bg-white px-4 py-3 shadow-[0_10px_28px_rgba(11,87,208,0.12)] sm:h-28 sm:w-64 sm:px-6 sm:py-4"
            >
              <img
                src={`/brands/${brand.file}`}
                alt={brand.name}
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Infinite seamless marquee strip (pauses on hover, static wrap under prefers-reduced-motion) */}
      <div
        className="group relative overflow-x-clip"
        style={{
          maskImage:
            'linear-gradient(to right, transparent, black 6%, black 94%, transparent)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent, black 6%, black 94%, transparent)',
        }}
      >
        <div
          className="flex w-max items-center will-change-transform group-hover:[animation-play-state:paused] motion-reduce:w-full motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-3 motion-reduce:px-6 motion-reduce:animate-none!"
          style={{
            animation: 'brand-marquee 40s linear infinite',
          }}
        >
          {MARQUEE_BRANDS.map((brand) => (
            <div
              key={brand.file}
              className="mx-1.5 flex h-16 w-32 shrink-0 items-center justify-center rounded-xl border border-[#e3eaf3] bg-white px-3 py-2 sm:mx-2.5 sm:h-[88px] sm:w-48 sm:rounded-2xl sm:px-4 sm:py-3"
            >
              <img
                src={`/brands/${brand.file}`}
                alt={brand.name}
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ))}

          {/* Duplicate set for seamless infinite loop */}
          {MARQUEE_BRANDS.map((brand) => (
            <div
              key={`dup-${brand.file}`}
              aria-hidden="true"
              className="mx-1.5 flex h-16 w-32 shrink-0 items-center justify-center rounded-xl border border-[#e3eaf3] bg-white px-3 py-2 sm:mx-2.5 sm:h-[88px] sm:w-48 sm:rounded-2xl sm:px-4 sm:py-3 motion-reduce:hidden"
            >
              <img
                src={`/brands/${brand.file}`}
                alt=""
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
