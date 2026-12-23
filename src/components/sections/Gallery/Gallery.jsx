import { lazy, Suspense, useState } from 'react';
import { ZoomIn } from 'lucide-react';
import { ikUrl } from '../../../config/images';
import { GALLERY_ITEMS } from '../../../data/gallery';
import { Container } from '../../common/Container';
import { ImageWithFallback } from '../../common/ImageWithFallback';
import { Reveal } from '../../common/Reveal';
import { SectionHeading } from '../../common/SectionHeading';

const Lightbox = lazy(() => import('./Lightbox'));

export function Gallery() {
  const [selectedItem, setSelectedItem] = useState(null);

  return (
    <section id="gallery" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Previous Editions"
          title="Moments from Inspiria"
          subtitle="Highlights from past keynotes, hackathons, and executive panels."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GALLERY_ITEMS.map((item, idx) => (
            <Reveal key={item.id} delay={idx * 0.05}>
              <button
                type="button"
                onClick={() => setSelectedItem(item)}
                aria-label={`View ${item.caption}`}
                className="group relative block w-full overflow-hidden rounded-card border border-border bg-surface text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ImageWithFallback
                  src={ikUrl(item.src, { w: 640, h: 420, q: 80 })}
                  alt={item.alt}
                  width={640}
                  height={420}
                  containerClassName="aspect-[16/10] w-full"
                  className="transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-bg/90 via-bg/20 to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                  <span className="text-sm font-medium text-text">{item.caption}</span>
                  <ZoomIn className="h-4 w-4 text-accent" aria-hidden="true" />
                </div>
              </button>
            </Reveal>
          ))}
        </div>
      </Container>

      <Suspense fallback={null}>
        {selectedItem && (
          <Lightbox item={selectedItem} onClose={() => setSelectedItem(null)} />
        )}
      </Suspense>
    </section>
  );
}
