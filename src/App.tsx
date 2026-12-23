import { useCallback, useState } from 'react';
import { GALLERY_ITEMS, type GalleryCategory, type GalleryItem } from './data/salonData';
import { wrapLightboxIndex } from './utils/salon';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ServicesSection } from './components/ServicesSection';
import { NailTeamSection } from './components/NailTeamSection';
import { GallerySection } from './components/GallerySection';
import { ReviewsBand } from './components/ReviewsBand';
import { SpecialsSection } from './components/SpecialsSection';
import { VisitSection } from './components/VisitSection';
import { SwooshDivider } from './components/SwooshDivider';
import { Footer } from './components/Footer';
import { MobileActionBar } from './components/MobileActionBar';
import { Lightbox } from './components/Lightbox';

export default function App() {
  const [galleryCategory, setGalleryCategory] = useState<GalleryCategory>('All');
  const [lightboxState, setLightboxState] = useState<{
    items: GalleryItem[];
    index: number;
  } | null>(null);
  const [preselectedService, setPreselectedService] = useState<string>('');

  const handleOpenLightbox = useCallback((items: GalleryItem[], index: number) => {
    setLightboxState({ items, index });
  }, []);

  const handleOpenGalleryItem = useCallback((item: GalleryItem) => {
    const idx = GALLERY_ITEMS.findIndex((entry) => entry.id === item.id);
    setLightboxState({
      items: GALLERY_ITEMS,
      index: idx >= 0 ? idx : 0,
    });
  }, []);

  const handleCloseLightbox = useCallback(() => {
    setLightboxState(null);
  }, []);

  const handleNavigateLightbox = useCallback((delta: number) => {
    setLightboxState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        index: wrapLightboxIndex(prev.index, delta, prev.items.length),
      };
    });
  }, []);

  const handleSelectBookingService = useCallback((serviceTitle: string) => {
    setPreselectedService(serviceTitle);
    const el = document.getElementById('visit');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleJumpToGallery = useCallback((category: GalleryCategory) => {
    setGalleryCategory(category);
    const el = document.getElementById('gallery');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#111111]">
      <Header />

      <main className="flex-1">
        <Hero />
        <ServicesSection
          onSelectBookingService={handleSelectBookingService}
          onJumpToGallery={handleJumpToGallery}
        />
        <NailTeamSection onOpenGalleryItem={handleOpenGalleryItem} />
        <GallerySection
          activeCategory={galleryCategory}
          onCategoryChange={setGalleryCategory}
          onOpenLightbox={handleOpenLightbox}
        />
        <ReviewsBand />
        <SpecialsSection onEnquireSpecial={handleSelectBookingService} />
        <VisitSection preselectedService={preselectedService} />
        <div className="bg-[#F6F7F9]">
          <SwooshDivider />
        </div>
      </main>

      <Footer />
      <MobileActionBar />

      {lightboxState && (
        <Lightbox
          items={lightboxState.items}
          currentIndex={lightboxState.index}
          onClose={handleCloseLightbox}
          onNavigate={handleNavigateLightbox}
        />
      )}
    </div>
  );
}
