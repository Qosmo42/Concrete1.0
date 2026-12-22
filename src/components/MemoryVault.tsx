import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  isAllowedImageFile,
  resizeImageFile,
  type PhotoCategory,
  type StoredPhoto,
} from '../lib/imageDb';
import { audioEngine } from '../lib/audio';

type GalleryFilter = 'all' | PhotoCategory;

interface MemoryVaultProps {
  photos: StoredPhoto[];
  featuredPhotoId: string | null;
  onChangePhotos: (photos: StoredPhoto[]) => void;
  onSetFeatured: (id: string | null) => void;
  onInteract: () => void;
}

export function MemoryVault({
  photos,
  featuredPhotoId,
  onChangePhotos,
  onSetFeatured,
  onInteract,
}: MemoryVaultProps) {
  const togetherInputRef = useRef<HTMLInputElement | null>(null);
  const soloInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [uploading, setUploading] = useState(false);
  const [manageMode, setManageMode] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Fullscreen lightbox tracks the active category list so prev/next feels natural
  const [lightboxList, setLightboxList] = useState<StoredPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  const togetherPhotos = photos.filter((p) => p.category === 'together');
  const soloPhotos = photos.filter((p) => p.category === 'solo');

  const handleFiles = async (fileList: FileList | null, category: PhotoCategory) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    setUploading(true);
    try {
      const additions: StoredPhoto[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (!isAllowedImageFile(file)) continue;
        const { dataUrl, aspect } = await resizeImageFile(file);
        additions.push({
          id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          dataUrl,
          caption: '',
          description: '',
          dateLabel: '',
          order: photos.length + additions.length,
          aspect,
          category,
        });
      }
      if (additions.length === 0) {
        setUploadError('Please choose JPG, PNG, WebP, GIF, or AVIF images under 20 MB.');
      } else {
        onChangePhotos([...photos, ...additions]);
        audioEngine.playSfx('sparkle');
        onInteract();
      }
    } catch {
      setUploadError('One of those images could not be loaded. Please try another file.');
    } finally {
      setUploading(false);
      if (togetherInputRef.current) togetherInputRef.current.value = '';
      if (soloInputRef.current) soloInputRef.current.value = '';
    }
  };

  const moveWithinCategory = (photo: StoredPhoto, direction: -1 | 1) => {
    const catList = photos.filter((p) => p.category === photo.category);
    const localIdx = catList.findIndex((p) => p.id === photo.id);
    const swapIdx = localIdx + direction;
    if (localIdx === -1 || swapIdx < 0 || swapIdx >= catList.length) return;

    const aId = catList[localIdx].id;
    const bId = catList[swapIdx].id;
    const globalA = photos.findIndex((p) => p.id === aId);
    const globalB = photos.findIndex((p) => p.id === bId);
    const next = [...photos];
    const temp = next[globalA];
    next[globalA] = next[globalB];
    next[globalB] = temp;
    onChangePhotos(next.map((p, idx) => ({ ...p, order: idx })));
    audioEngine.playSfx('pop');
  };

  const updateMeta = (id: string, patch: Partial<Pick<StoredPhoto, 'caption' | 'dateLabel'>>) => {
    onChangePhotos(photos.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const deletePhoto = (id: string) => {
    const next = photos.filter((p) => p.id !== id);
    onChangePhotos(next);
    if (featuredPhotoId === id) {
      onSetFeatured(next[0]?.id ?? null);
    }
    audioEngine.playSfx('gentle');
  };

  const openLightbox = (list: StoredPhoto[], idx: number) => {
    setLightboxList(list);
    setLightboxIndex(idx);
    onInteract();
  };

  useEffect(() => {
    if (lightboxIndex === null || lightboxList.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % lightboxList.length));
      if (e.key === 'ArrowLeft') setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + lightboxList.length) % lightboxList.length));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, lightboxList.length]);

  const activePhoto =
    lightboxIndex !== null && lightboxList[lightboxIndex] ? lightboxList[lightboxIndex] : null;

  const renderCard = (
    photo: StoredPhoto,
    idx: number,
    list: StoredPhoto[],
    editorialStyle: 'scrapbook' | 'editorial'
  ) => {
    const isFeatured = featuredPhotoId === photo.id;
    const isLandscape = photo.aspect === 'landscape';

    // Preserve natural orientation so faces are never distorted or awkwardly cropped
    const aspectClass = isLandscape
      ? 'aspect-[16/9]'
      : editorialStyle === 'editorial'
      ? 'aspect-[3/4]'
      : 'aspect-[4/5]';

    const cardSurface =
      editorialStyle === 'scrapbook'
        ? 'bg-[#fdfaf5] p-3 pb-4 shadow-md border border-parchment/90'
        : 'bg-white p-2.5 pb-4 shadow-sm border border-parchment/70';

    return (
      <article
        key={photo.id}
        className={`${cardSurface} rounded-sm transition-all duration-300 flex flex-col ${
          manageMode ? '' : 'hover:-translate-y-0.5 hover:shadow-lg'
        } ${isLandscape && editorialStyle === 'scrapbook' ? 'sm:col-span-2 lg:col-span-1' : ''}`}
      >
        <button
          type="button"
          onClick={() => openLightbox(list, idx)}
          aria-label={`View photo full screen: ${photo.caption || `Photograph ${idx + 1}`}`}
          className={`block w-full overflow-hidden bg-linen rounded-xs group relative ${aspectClass}`}
        >
          <img
            src={photo.dataUrl}
            alt={photo.caption || `Photograph ${idx + 1}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </button>

        <div className="pt-3.5 space-y-2 flex-1 flex flex-col justify-between">
          {manageMode ? (
            <div className="space-y-2">
              <input
                type="text"
                value={photo.caption}
                placeholder="Add caption…"
                onChange={(e) => updateMeta(photo.id, { caption: e.target.value })}
                className="w-full text-sm bg-linen/70 border border-parchment px-2.5 py-2 rounded-sm text-plum-ink min-h-[40px]"
              />
              <div className="flex items-center justify-between pt-1 border-t border-parchment">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveWithinCategory(photo, -1)}
                    disabled={idx === 0}
                    aria-label="Move photo earlier"
                    className="w-9 h-9 inline-flex items-center justify-center text-plum-ink hover:bg-linen rounded-sm disabled:opacity-30"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWithinCategory(photo, 1)}
                    disabled={idx === list.length - 1}
                    aria-label="Move photo later"
                    className="w-9 h-9 inline-flex items-center justify-center text-plum-ink hover:bg-linen rounded-sm disabled:opacity-30"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSetFeatured(photo.id)}
                    aria-label="Feature as final letter cover photo"
                    className={`w-9 h-9 inline-flex items-center justify-center rounded-sm ${
                      isFeatured ? 'text-gold-champagne' : 'text-plum-muted hover:text-gold-champagne'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${isFeatured ? 'fill-gold-champagne' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePhoto(photo.id)}
                    aria-label="Remove photo"
                    className="w-9 h-9 inline-flex items-center justify-center text-plum-muted hover:text-rose-electric rounded-sm"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-serif text-base sm:text-lg text-plum-ink leading-snug">
                {photo.caption || 'Tap to view'}
              </p>
              {isFeatured && (
                <Star
                  aria-label="Featured photo"
                  className="w-3.5 h-3.5 text-gold-champagne fill-gold-champagne shrink-0"
                />
              )}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <section id="memories" aria-label="Photo Galleries" className="bg-linen/55 border-b border-parchment py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-12">
        {/* Hidden file inputs */}
        <input
          ref={togetherInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          multiple
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files, 'together')}
        />
        <input
          ref={soloInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          multiple
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files, 'solo')}
        />

        {/* Section Intro & Simple Category Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-parchment">
          <div className="max-w-2xl space-y-3">
            <div className="text-xs font-mono text-plum-muted tracking-wide">
              Real Photos · Zero Stock Images
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(1.9rem, 4vw, 3.2rem)' }}
            >
              View Our Memories
            </h2>
            <p className="text-base text-plum-muted leading-relaxed">
              Two separate collections of real moments — tap any photo to view it full screen, swipe on mobile, or add even more anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setManageMode((prev) => !prev)}
              className={`min-h-[44px] px-4 py-2.5 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap ${
                manageMode
                  ? 'bg-rose-soft border-rose-electric text-plum-ink'
                  : 'bg-alabaster border-parchment text-plum-ink hover:border-plum-ink'
              }`}
            >
              {manageMode ? 'Done Editing' : 'Edit & Reorder Photos'}
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div
          role="tablist"
          aria-label="Filter photo collections"
          className="inline-flex flex-wrap items-center gap-1.5 p-1.5 bg-alabaster border border-parchment rounded-sm max-w-full"
        >
          {(
            [
              { id: 'all', label: `All Photos (${photos.length})` },
              { id: 'together', label: `Our Memories (${togetherPhotos.length})` },
              { id: 'solo', label: `The Birthday Girl (${soloPhotos.length})` },
            ] as { id: GalleryFilter; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filter === t.id}
              onClick={() => {
                setFilter(t.id);
                audioEngine.playSfx('pop');
              }}
              className={`min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium rounded-sm transition-colors whitespace-nowrap tabular-nums ${
                filter === t.id
                  ? 'bg-plum-ink text-alabaster'
                  : 'text-plum-muted hover:text-plum-ink hover:bg-linen'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {uploadError && (
          <p className="text-sm text-rose-electric font-medium" role="alert">
            {uploadError}
          </p>
        )}

        {/* GALLERY A: OUR MEMORIES (Photos of Both of Us Together) */}
        {(filter === 'all' || filter === 'together') && (
          <div className="space-y-7">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-mono text-rose-electric">
                  Gallery A · Photos Together
                </span>
                <h3
                  className="font-serif font-normal text-plum-ink leading-tight"
                  style={{ fontSize: 'clamp(1.6rem, 3vw, 2.35rem)' }}
                >
                  Our Little Collection of Memories ❤️
                </h3>
              </div>

              <button
                type="button"
                disabled={uploading}
                onClick={() => togetherInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{uploading ? 'Adding…' : 'Add Photo Together'}</span>
              </button>
            </div>

            {togetherPhotos.length === 0 ? (
              <div className="bg-alabaster border border-dashed border-parchment rounded-sm p-10 text-center space-y-3">
                <p className="font-serif text-xl text-plum-ink">
                  No photos of you two added yet
                </p>
                <button
                  type="button"
                  onClick={() => togetherInputRef.current?.click()}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric"
                >
                  Add Photo Together
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7 items-start">
                {togetherPhotos.map((p, idx) => renderCard(p, idx, togetherPhotos, 'scrapbook'))}
              </div>
            )}
          </div>
        )}

        {/* GALLERY B: ALL EYES ON THE BIRTHDAY GIRL (Individual Photos of Jeridah) */}
        {(filter === 'all' || filter === 'solo') && (
          <div
            className={`space-y-7 ${
              filter === 'all' ? 'pt-12 border-t border-parchment' : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-mono text-gold-champagne">
                  Gallery B · Editorial Portraits
                </span>
                <h3
                  className="font-serif font-normal text-plum-ink leading-tight"
                  style={{ fontSize: 'clamp(1.6rem, 3vw, 2.35rem)' }}
                >
                  All Eyes on the Birthday Girl ✨
                </h3>
                <p className="text-sm text-plum-muted">
                  Celebrating her energy, smile, and individuality — zero heavy filters, just the real Jeridah.
                </p>
              </div>

              <button
                type="button"
                disabled={uploading}
                onClick={() => soloInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-medium bg-alabaster border border-parchment text-plum-ink rounded-sm hover:border-rose-electric transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{uploading ? 'Adding…' : 'Add Jeridah Photo'}</span>
              </button>
            </div>

            {soloPhotos.length === 0 ? (
              <div className="bg-alabaster border border-dashed border-parchment rounded-sm p-10 text-center space-y-3">
                <p className="font-serif text-xl text-plum-ink">
                  No individual portraits added yet
                </p>
                <button
                  type="button"
                  onClick={() => soloInputRef.current?.click()}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric"
                >
                  Add Jeridah Photo
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5 items-start">
                {soloPhotos.map((p, idx) => renderCard(p, idx, soloPhotos, 'editorial'))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen Touch & Keyboard Lightbox (uses object-contain so zero cropping!) */}
      {activePhoto && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full screen photo viewer"
          className="fixed inset-0 z-50 bg-plum-velvet/96 text-alabaster flex flex-col justify-between p-4 sm:p-8"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const delta = e.changedTouches[0].clientX - touchStartX.current;
            if (delta > 50) setLightboxIndex((lightboxIndex - 1 + lightboxList.length) % lightboxList.length);
            if (delta < -50) setLightboxIndex((lightboxIndex + 1) % lightboxList.length);
            touchStartX.current = null;
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <span className="font-mono text-xs text-alabaster/75 tabular-nums">
              {lightboxIndex + 1} of {lightboxList.length}
              {activePhoto.category === 'together' ? ' · Our Memories' : ' · The Birthday Girl'}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="Close photo viewer"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-medium bg-white/10 hover:bg-white/20 text-alabaster rounded-sm transition-colors"
            >
              <span>Close</span>
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center relative my-4 min-h-0">
            {lightboxList.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((lightboxIndex - 1 + lightboxList.length) % lightboxList.length)
                }
                aria-label="Previous photograph"
                className="absolute left-0 sm:left-4 z-10 w-12 h-12 rounded-full bg-plum-velvet/85 border border-alabaster/30 flex items-center justify-center text-alabaster hover:border-gold-champagne transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              key={activePhoto.id}
              src={activePhoto.dataUrl}
              alt={activePhoto.caption || `Photograph ${lightboxIndex + 1}`}
              referrerPolicy="no-referrer"
              className="max-h-[72vh] max-w-full object-contain rounded-sm shadow-2xl card-reveal"
            />

            {lightboxList.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % lightboxList.length)}
                aria-label="Next photograph"
                className="absolute right-0 sm:right-4 z-10 w-12 h-12 rounded-full bg-plum-velvet/85 border border-alabaster/30 flex items-center justify-center text-alabaster hover:border-gold-champagne transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          <div className="text-center pb-2 space-y-1">
            {activePhoto.caption && (
              <p className="font-serif text-xl sm:text-2xl text-alabaster">
                {activePhoto.caption}
              </p>
            )}
            <p className="text-xs font-mono text-alabaster/55">
              Swipe left or right · Press Escape to close
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
