import { brandPattern, brandPatternBackground, type BrandPreset } from '../data/brands';

/** Декоративный узор бренда на карточке (без логотипов и внешних картинок). */
export function BrandPattern({ brand, opacity = 0.22 }: { brand?: BrandPreset; opacity?: number }) {
  if (!brand) return null;
  const pattern = brandPattern(brand);
  const sizes: Partial<Record<typeof pattern, string>> = {
    dots: '14px 14px',
    grid: '18px 18px',
    rings: 'auto',
    spark: 'auto'
  };
  return (
    <span
      class="brand-pattern"
      aria-hidden="true"
      style={{
        backgroundImage: brandPatternBackground(pattern, brand.accent),
        backgroundSize: sizes[pattern] ?? 'auto',
        opacity
      }}
    />
  );
}
