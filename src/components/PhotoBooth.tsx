import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { isAllowedImageFile, resizeImageFile, type StoredPhoto } from '../lib/imageDb';
import { audioEngine } from '../lib/audio';

type BoothLayout = 'polaroid' | 'strip' | 'scrapbook' | 'magazine' | 'wall';
type FramePalette = 'cream' | 'blush' | 'plum' | 'lavender';

const STICKERS = [
  { id: 'star', label: 'Gold Star', glyph: '★', color: '#C6963A' },
  { id: 'spark', label: 'Sparkle', glyph: '✦', color: '#D4206A' },
  { id: 'heart', label: 'Heart', glyph: '♥', color: '#D4206A' },
  { id: 'crown', label: 'Birthday', glyph: '♛', color: '#C6963A' },
  { id: 'note', label: 'Celebration', glyph: '♪', color: '#3B185F' },
  { id: 'flower', label: 'Bloom', glyph: '✿', color: '#DD6628' },
];

const FRAME_COLORS: Record<FramePalette, { bg: string; text: string; accent: string; hexBg: string; hexText: string }> = {
  cream: { bg: 'bg-[#fdfaf5]', text: 'text-plum-ink', accent: 'border-parchment', hexBg: '#fdfaf5', hexText: '#1e1226' },
  blush: { bg: 'bg-[#f8e4ed]', text: 'text-plum-ink', accent: 'border-rose-electric/25', hexBg: '#f8e4ed', hexText: '#1e1226' },
  lavender: { bg: 'bg-[#ede5f6]', text: 'text-plum-ink', accent: 'border-[#9a7cb8]/30', hexBg: '#ede5f6', hexText: '#1e1226' },
  plum: { bg: 'bg-plum-velvet', text: 'text-alabaster', accent: 'border-gold-champagne/40', hexBg: '#150b1d', hexText: '#faf7f2' },
};

interface PhotoBoothProps {
  recipientName: string;
  photos: StoredPhoto[];
  magazineTitle: string;
  magazineHeadline: string;
  magazineIssue: string;
  onAddPhotos: (next: StoredPhoto[]) => void;
  onBackToHub: () => void;
  onOpenPersonalize: () => void;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.width / img.height;
  const boxRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load failed'));
    img.src = src;
  });
}

export function PhotoBooth({
  recipientName,
  photos,
  magazineTitle,
  magazineHeadline,
  magazineIssue,
  onAddPhotos,
  onBackToHub,
  onOpenPersonalize,
}: PhotoBoothProps) {
  const [layout, setLayout] = useState<BoothLayout>('polaroid');
  const [palette, setPalette] = useState<FramePalette>('cream');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeStickers, setActiveStickers] = useState<string[]>(['star', 'spark']);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const safeIdx = photos.length > 0 ? Math.min(selectedIndex, photos.length - 1) : 0;
  const primaryPhoto = photos[safeIdx] ?? null;
  const style = FRAME_COLORS[palette];

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') setLightboxIdx((p) => (p === null ? null : (p + 1) % photos.length));
      if (e.key === 'ArrowLeft') setLightboxIdx((p) => (p === null ? null : (p - 1 + photos.length) % photos.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, photos.length]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setDownloadMsg(null);
    const added: StoredPhoto[] = [];
    try {
      for (let i = 0; i < fileList.length; i++) {
        const f = fileList[i];
        if (!isAllowedImageFile(f)) continue;
        const { dataUrl, aspect } = await resizeImageFile(f);
        added.push({
          id: `pb-${Date.now()}-${i}`,
          dataUrl,
          caption: '',
          description: '',
          dateLabel: '',
          order: photos.length + added.length,
          aspect,
          category: 'together',
        });
      }
      if (added.length > 0) {
        onAddPhotos([...photos, ...added]);
        setSelectedIndex(photos.length);
        audioEngine.playSfx('sparkle');
      } else {
        setDownloadMsg('Please choose JPG, PNG, WebP, GIF, or AVIF images under 20 MB.');
        window.setTimeout(() => setDownloadMsg(null), 3500);
      }
    } catch {
      setDownloadMsg('One of those images could not be loaded. Please try another file.');
      window.setTimeout(() => setDownloadMsg(null), 3500);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const toggleSticker = (id: string) => {
    setActiveStickers((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
    audioEngine.playSfx('pop');
  };

  const handleDownloadCollage = async () => {
    if (photos.length === 0) return;
    setDownloading(true);
    setDownloadMsg(null);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (layout === 'strip') {
        const stripPhotos = photos.slice(0, 4);
        const w = 640;
        const pad = 42;
        const gap = 28;
        const ph = 420;
        const footerH = 120;
        canvas.width = w;
        canvas.height = pad + stripPhotos.length * (ph + gap) - gap + footerH;
        ctx.fillStyle = style.hexBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (let i = 0; i < stripPhotos.length; i++) {
          const img = await loadImg(stripPhotos[i].dataUrl);
          drawCoverImage(ctx, img, pad, pad + i * (ph + gap), w - pad * 2, ph);
        }
        ctx.fillStyle = style.hexText;
        ctx.font = 'italic 30px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Happy Birthday, ${recipientName}`, w / 2, canvas.height - 52);
      } else {
        const w = 1080;
        const h = 1320;
        canvas.width = w;
        canvas.height = h;
        ctx.fillStyle = style.hexBg;
        ctx.fillRect(0, 0, w, h);

        const img = await loadImg(primaryPhoto!.dataUrl);
        if (layout === 'magazine') {
          drawCoverImage(ctx, img, 0, 0, w, h);
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, 'rgba(21,11,29,0.55)');
          grad.addColorStop(0.4, 'rgba(21,11,29,0.08)');
          grad.addColorStop(1, 'rgba(21,11,29,0.82)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          ctx.fillStyle = '#faf7f2';
          ctx.textAlign = 'center';
          ctx.font = 'bold 118px Georgia, serif';
          ctx.fillText(magazineTitle.toUpperCase(), w / 2, 165);
          ctx.font = '24px monospace';
          ctx.fillText(magazineIssue, w / 2, 212);
          ctx.font = 'italic 68px Georgia, serif';
          ctx.fillText(magazineHeadline, w / 2, h - 120);
          ctx.font = '26px sans-serif';
          ctx.fillText(primaryPhoto?.caption || `Celebrating ${recipientName}`, w / 2, h - 68);
        } else {
          drawCoverImage(ctx, img, 72, 72, w - 144, 980);
          ctx.fillStyle = style.hexText;
          ctx.textAlign = 'center';
          ctx.font = 'italic 46px Georgia, serif';
          ctx.fillText(primaryPhoto?.caption || `For ${recipientName}`, w / 2, 1145);
          ctx.font = '22px monospace';
          ctx.fillText(primaryPhoto?.dateLabel || 'The Jeridah Experience · Photo Booth', w / 2, 1205);
        }
      }

      // Stamp selected stickers softly in corners
      const stickerObjs = STICKERS.filter((s) => activeStickers.includes(s.id));
      stickerObjs.slice(0, 4).forEach((s, i) => {
        ctx.fillStyle = s.color;
        ctx.font = '44px serif';
        ctx.textAlign = 'center';
        const corners = [
          [78, 86],
          [canvas.width - 78, 86],
          [78, canvas.height - 62],
          [canvas.width - 78, canvas.height - 62],
        ];
        ctx.fillText(s.glyph, corners[i][0], corners[i][1]);
      });

      const link = document.createElement('a');
      link.download = `jeridah-photobooth-${layout}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      audioEngine.playSfx('chime');
      setDownloadMsg('Collage downloaded to your device.');
      window.setTimeout(() => setDownloadMsg(null), 3000);
    } catch {
      setDownloadMsg('Could not generate collage. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section
      id="photo-booth"
      aria-label="Digital Photo Booth"
      className="bg-[#f7eef2] text-plum-ink py-20 sm:py-28 border-b border-parchment"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        {/* Top utility strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-plum-muted hover:text-rose-electric transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenPersonalize}
              className="text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors"
            >
              Edit magazine headline
            </button>
          </div>
        </div>

        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-parchment">
          <div className="max-w-2xl space-y-3">
            <div className="text-xs font-mono text-rose-electric tracking-wide">
              Experience 03 · Digital Photo Booth
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
            >
              Our Memories, Our Moments
            </h2>
            <p className="text-base text-plum-muted leading-relaxed">
              Style your own uploaded photographs into Polaroids, photo booth strips, scrapbooks, editorial magazine covers, or a memory wall — and download your collage locally.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              multiple
              className="sr-only"
              onChange={(e) => handleUpload(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-alabaster border border-parchment text-plum-ink rounded-sm hover:border-rose-electric transition-colors whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Add photos</span>
            </button>
            {photos.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadCollage}
                disabled={downloading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{downloading ? 'Creating PNG…' : 'Download collage'}</span>
              </button>
            )}
          </div>
        </div>

        {downloadMsg && (
          <p className="mt-4 text-xs font-mono text-rose-electric">{downloadMsg}</p>
        )}

        {/* Style & Studio Controls */}
        <div className="py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-parchment mb-10">
          {/* 5 Layout Tabs */}
          <div
            role="tablist"
            aria-label="Photo booth layout styles"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-alabaster border border-parchment rounded-sm"
          >
            {(
              [
                { id: 'polaroid', label: 'Classic Polaroid' },
                { id: 'strip', label: 'Photo Strip' },
                { id: 'scrapbook', label: 'Scrapbook' },
                { id: 'magazine', label: 'Magazine Cover' },
                { id: 'wall', label: 'Memory Wall' },
              ] as { id: BoothLayout; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={layout === item.id}
                onClick={() => {
                  setLayout(item.id);
                  audioEngine.playSfx('pop');
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                  layout === item.id
                    ? 'bg-plum-ink text-alabaster'
                    : 'text-plum-muted hover:text-plum-ink hover:bg-linen'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Frame Palette & Stickers */}
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-plum-muted">Frame:</span>
              {(['cream', 'blush', 'lavender', 'plum'] as FramePalette[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`Set frame color to ${p}`}
                  onClick={() => setPalette(p)}
                  className={`w-6 h-6 rounded-full border transition-transform ${
                    FRAME_COLORS[p].bg
                  } ${
                    palette === p
                      ? 'border-rose-electric scale-110 ring-2 ring-rose-electric/30'
                      : 'border-plum-ink/25'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-mono text-plum-muted">Stickers:</span>
              {STICKERS.map((s) => {
                const active = activeStickers.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Toggle ${s.label} sticker`}
                    onClick={() => toggleSticker(s.id)}
                    className={`w-8 h-8 rounded-sm border text-sm transition-all ${
                      active
                        ? 'bg-alabaster border-rose-electric shadow-xs scale-105'
                        : 'bg-alabaster/50 border-parchment opacity-55 hover:opacity-100'
                    }`}
                    style={{ color: s.color }}
                  >
                    {s.glyph}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Empty state inviting real photo uploads (ZERO fake stock people!) */}
        {photos.length === 0 ? (
          <div className="bg-alabaster border border-dashed border-rose-electric/45 rounded-sm p-10 sm:p-16 text-center max-w-2xl mx-auto space-y-5">
            <Sparkles className="w-8 h-8 text-rose-electric mx-auto" />
            <h3 className="font-serif text-2xl sm:text-3xl font-light text-plum-ink">
              Ready for your real photographs
            </h3>
            <p className="text-sm sm:text-base text-plum-muted leading-relaxed">
              This studio stays private in your browser and never replaces your pictures with stock photos. Upload photos of you and {recipientName} to unlock all five booth layouts and PNG collage downloads.
            </p>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-[#b8195b] transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Upload your first photo</span>
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Photo Selector Strip */}
            {photos.length > 1 && (layout === 'polaroid' || layout === 'magazine') && (
              <div className="flex items-center gap-3 overflow-x-auto pb-2">
                {photos.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`shrink-0 w-16 h-16 rounded-sm overflow-hidden border-2 transition-all ${
                      idx === safeIdx ? 'border-rose-electric scale-105' : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={p.dataUrl}
                      alt={p.caption || `Select photo ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Layout A: Classic Polaroid */}
            {layout === 'polaroid' && primaryPhoto && (
              <div className="flex justify-center">
                <div
                  className={`relative max-w-md w-full ${style.bg} ${style.text} border ${style.accent} p-5 pb-9 shadow-xl rounded-xs -rotate-[0.6deg] hover:rotate-0 transition-transform duration-300`}
                >
                  {activeStickers.includes('star') && (
                    <span className="absolute -top-3 -left-3 text-2xl text-gold-champagne select-none" aria-hidden="true">★</span>
                  )}
                  {activeStickers.includes('spark') && (
                    <span className="absolute -top-2.5 -right-2.5 text-2xl text-rose-electric select-none" aria-hidden="true">✦</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLightboxIdx(safeIdx)}
                    className="block w-full overflow-hidden bg-linen aspect-[4/5]"
                  >
                    <img
                      src={primaryPhoto.dataUrl}
                      alt={primaryPhoto.caption || `Polaroid memory for ${recipientName}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                  <div className="pt-5 text-center space-y-1">
                    <p className="font-serif italic text-2xl leading-snug">
                      {primaryPhoto.caption || `For ${recipientName}`}
                    </p>
                    <p className="font-mono text-[11px] opacity-65">
                      {primaryPhoto.dateLabel || 'Instant Frame · Tap photo for fullscreen'}
                    </p>
                  </div>
                  {activeStickers.includes('heart') && (
                    <span className="absolute bottom-3 right-5 text-lg text-rose-electric select-none" aria-hidden="true">♥</span>
                  )}
                </div>
              </div>
            )}

            {/* Layout B: Retro Photo Strip */}
            {layout === 'strip' && (
              <div className="flex justify-center">
                <div
                  className={`relative max-w-[340px] w-full ${style.bg} ${style.text} border ${style.accent} p-5 shadow-2xl space-y-4`}
                >
                  {photos.slice(0, 4).map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      className="block w-full overflow-hidden bg-linen aspect-[4/3]"
                    >
                      <img
                        src={p.dataUrl}
                        alt={p.caption || `Photo strip frame ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </button>
                  ))}
                  <div className="pt-3 text-center space-y-1 border-t border-current/15">
                    <p className="font-serif italic text-xl">
                      Happy Birthday, {recipientName}
                    </p>
                    <p className="font-mono text-[10px] opacity-65">
                      {STICKERS.filter((s) => activeStickers.includes(s.id))
                        .map((s) => s.glyph)
                        .join('  ') || 'PHOTO BOOTH STRIP'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Layout C: Friendship Scrapbook */}
            {layout === 'scrapbook' && (
              <div
                className={`relative p-6 sm:p-12 rounded-sm border ${style.accent} ${style.bg} ${style.text} overflow-hidden`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 items-center">
                  {photos.slice(0, 6).map((p, idx) => {
                    const rotate =
                      idx % 3 === 0 ? '-rotate-2' : idx % 3 === 1 ? 'rotate-2 sm:mt-8' : '-rotate-1';
                    return (
                      <div
                        key={p.id}
                        className={`relative bg-alabaster text-plum-ink p-3 pb-5 shadow-lg transition-transform duration-300 hover:rotate-0 hover:z-10 ${rotate}`}
                      >
                        {/* Paper masking tape decoration */}
                        <span
                          aria-hidden="true"
                          className="absolute -top-3 left-1/2 -translate-x-1/2 w-20 h-5 bg-[#f2dfc4]/85 rotate-[-2deg] shadow-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setLightboxIdx(idx)}
                          className="block w-full aspect-[4/3] overflow-hidden bg-linen"
                        >
                          <img
                            src={p.dataUrl}
                            alt={p.caption || `Scrapbook frame ${idx + 1}`}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        </button>
                        <p className="font-serif italic text-base mt-3 text-center">
                          {p.caption || `Memory 0${idx + 1}`}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {activeStickers.length > 0 && (
                  <div className="pt-8 text-center space-x-4 text-xl select-none" aria-hidden="true">
                    {STICKERS.filter((s) => activeStickers.includes(s.id)).map((s) => (
                      <span key={s.id} style={{ color: s.color }}>
                        {s.glyph}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Layout D: Editorial Magazine Cover */}
            {layout === 'magazine' && primaryPhoto && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setLightboxIdx(safeIdx)}
                  className="relative max-w-lg w-full aspect-[4/5] overflow-hidden shadow-2xl border border-gold-champagne/40 text-left group"
                >
                  <img
                    src={primaryPhoto.dataUrl}
                    alt={primaryPhoto.caption || `${recipientName} magazine cover`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-b from-plum-velvet/70 via-transparent to-plum-velvet/88"
                  />
                  <div className="absolute inset-x-0 top-0 p-6 sm:p-8 text-center text-alabaster">
                    <div className="font-serif font-bold tracking-[0.14em] text-4xl sm:text-6xl leading-none">
                      {magazineTitle}
                    </div>
                    <div className="font-mono text-[11px] tracking-widest mt-2 text-gold-soft">
                      {magazineIssue}
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 text-alabaster space-y-2">
                    <div className="font-serif italic text-3xl sm:text-4xl leading-tight">
                      {magazineHeadline}
                    </div>
                    <div className="text-sm text-alabaster/82">
                      {primaryPhoto.caption || `Featuring ${recipientName} · Collector’s Birthday Cover`}
                    </div>
                  </div>
                </button>
              </div>
            )}

            {/* Layout E: Memory Wall */}
            {layout === 'wall' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {photos.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className={`${style.bg} ${style.text} border ${style.accent} p-2.5 pb-4 rounded-xs text-left hover:-translate-y-0.5 hover:shadow-md transition-all`}
                  >
                    <div className="overflow-hidden aspect-square bg-linen">
                      <img
                        src={p.dataUrl}
                        alt={p.caption || `Memory wall photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <p className="font-serif text-sm mt-2.5 truncate">
                      {p.caption || `Frame ${idx + 1}`}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen viewer */}
      {lightboxIdx !== null && photos[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo booth fullscreen view"
          className="fixed inset-0 z-50 bg-plum-velvet/96 text-alabaster flex flex-col justify-between p-4 sm:p-8"
        >
          <div className="flex items-center justify-between text-xs font-mono text-alabaster/75">
            <span>
              {lightboxIdx + 1} / {photos.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              className="inline-flex items-center gap-2 hover:text-gold-soft"
            >
              <span>Close</span>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center relative my-4">
            {photos.length > 1 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => setLightboxIdx((lightboxIdx - 1 + photos.length) % photos.length)}
                className="absolute left-0 sm:left-4 w-11 h-11 rounded-full bg-plum-velvet/80 border border-alabaster/20 flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <img
              src={photos[lightboxIdx].dataUrl}
              alt={photos[lightboxIdx].caption || 'Selected photograph'}
              referrerPolicy="no-referrer"
              className="max-h-[70vh] max-w-full object-contain rounded-sm"
            />
            {photos.length > 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % photos.length)}
                className="absolute right-0 sm:right-4 w-11 h-11 rounded-full bg-plum-velvet/80 border border-alabaster/20 flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <p className="text-center font-serif text-xl">
            {photos[lightboxIdx].caption || `For ${recipientName}`}
          </p>
        </div>
      )}
    </section>
  );
}
