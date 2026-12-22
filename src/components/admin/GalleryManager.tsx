import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CloudUpload,
  GripVertical,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { isValidCarImageUrl, MAX_CAR_IMAGES } from '../../lib/firebase.ts';
import { Button, Input } from '../ui/primitives.tsx';

interface GalleryManagerProps {
  carId: string;
  images: string[];
  onChange: (nextImages: string[]) => void;
  cloudinaryConfigured: boolean | null;
}

const ORDINAL_LABELS = ['1st · Cover', '2nd', '3rd', '4th', '5th', '6th'];
const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif'];
const MAX_FILE_BYTES = 6 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read selected image file.'));
    };
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function GalleryManager({
  carId,
  images,
  onChange,
  cloudinaryConfigured,
}: GalleryManagerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [uploadingCount, setUploadingCount] = useState(0);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const remainingSlots = Math.max(0, MAX_CAR_IMAGES - images.length);

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    if (fromIdx >= images.length || toIdx >= images.length) return;
    const next = [...images];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange(next);
  };

  const makeCover = (idx: number) => {
    if (idx <= 0 || idx >= images.length) return;
    moveItem(idx, 0);
    toast.success('Updated cover image (1st position)');
  };

  const removeAt = (idx: number) => {
    const next = images.filter((_, i) => i !== idx);
    onChange(next);
  };

  const handleAddUrl = () => {
    setUploadError(null);
    const clean = urlInput.trim();
    if (!clean) return;
    if (!isValidCarImageUrl(clean)) {
      setUploadError('Please enter a valid https:// image URL without spaces.');
      return;
    }
    if (images.includes(clean)) {
      setUploadError('This image is already in the gallery.');
      return;
    }
    if (images.length >= MAX_CAR_IMAGES) {
      setUploadError(`Maximum ${MAX_CAR_IMAGES} photos allowed per vehicle.`);
      return;
    }
    onChange([...images, clean]);
    setUrlInput('');
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    setUploadError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (remainingSlots <= 0) {
      setUploadError(`Maximum ${MAX_CAR_IMAGES} photos reached. Remove one before uploading.`);
      return;
    }

    const toUpload = files.slice(0, remainingSlots);
    const skippedForLimit = files.length - toUpload.length;
    if (skippedForLimit > 0) {
      toast.info(`Uploading first ${toUpload.length} photo(s) to stay within the ${MAX_CAR_IMAGES}-photo limit.`);
    }

    const safeCarId = carId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'NEW';
    let current = [...images];

    for (const file of toUpload) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        setUploadError(`Unsupported format for "${file.name}". Use JPEG, PNG, WebP, or AVIF.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setUploadError(`"${file.name}" exceeds the 6 MB upload limit.`);
        continue;
      }

      setUploadingCount((c) => c + 1);
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const res = await fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ carId: safeCarId, dataUrl }),
        });
        const json = (await res.json()) as {
          configured?: boolean;
          url?: string;
          error?: string;
        };

        if (!res.ok || !json.url) {
          throw new Error(
            json.error ||
              'Direct upload requires Cloudinary secrets. Paste an https:// image URL below instead.',
          );
        }

        if (!current.includes(json.url) && current.length < MAX_CAR_IMAGES) {
          current = [...current, json.url];
          onChange(current);
          toast.success(`Uploaded "${file.name}" to Cloudinary CDN`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setUploadError(msg);
        toast.error(msg);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0B0B10]/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-semibold text-white">
            Vehicle Photo Gallery ({images.length} / {MAX_CAR_IMAGES})
          </h4>
          <p className="text-xs text-zinc-400 mt-0.5">
            Drag cards to set display order. Position 1 is the showroom cover image.
          </p>
        </div>
        <span className="text-[11px] text-zinc-400">
          {cloudinaryConfigured === true
            ? 'Cloudinary CDN ready'
            : cloudinaryConfigured === false
              ? 'Paste https:// URLs · Add Cloudinary secrets for file uploads'
              : 'Checking upload service…'}
        </span>
      </div>

      {/* Dropzone for direct file uploads */}
      <div
        onDragOver={(e) => {
          if (draggedIdx !== null) return;
          e.preventDefault();
          setIsFileDragging(true);
        }}
        onDragLeave={() => setIsFileDragging(false)}
        onDrop={(e) => {
          if (draggedIdx !== null) return;
          e.preventDefault();
          setIsFileDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleUploadFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          isFileDragging
            ? 'border-[#E11D2E] bg-[#E11D2E]/10'
            : 'border-white/15 bg-white/[0.02] hover:border-white/30'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {uploadingCount > 0 ? (
            <Loader2 className="h-5 w-5 text-[#E11D2E] animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <CloudUpload className="h-5 w-5 text-zinc-400 shrink-0" aria-hidden="true" />
          )}
          <div className="text-xs text-zinc-300">
            {uploadingCount > 0 ? (
              <span>Uploading {uploadingCount} photo(s) to CDN…</span>
            ) : remainingSlots > 0 ? (
              <span>
                Drag &amp; drop up to <strong className="text-white">{remainingSlots}</strong>{' '}
                photo(s) here (JPEG, PNG, WebP, AVIF · max 6 MB)
              </span>
            ) : (
              <span>Gallery full ({MAX_CAR_IMAGES}/{MAX_CAR_IMAGES}). Remove a photo to add another.</span>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={remainingSlots <= 0 || uploadingCount > 0}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 text-xs shrink-0"
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Choose Files
          </Button>
        </div>
      </div>

      {/* Direct URL input */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <Input
          type="url"
          value={urlInput}
          disabled={remainingSlots <= 0}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddUrl();
            }
          }}
          placeholder="Or paste direct https:// image URL (Cloudinary, Unsplash, CDN…)"
          className="h-9 text-xs flex-1"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={remainingSlots <= 0 || !urlInput.trim()}
          onClick={handleAddUrl}
          className="h-9 px-3.5 text-xs shrink-0"
        >
          Add URL
        </Button>
      </div>

      {uploadError && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
          {uploadError}
        </p>
      )}

      {/* Draggable ordered grid */}
      {images.length === 0 ? (
        <p className="text-xs text-zinc-500 py-3 text-center border border-white/[0.06] rounded-lg">
          No photos added yet. Leave empty to display the color-matched studio silhouette.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {images.map((src, idx) => {
            const isCover = idx === 0;
            const isDragging = draggedIdx === idx;
            const isOver = dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx;
            return (
              <div
                key={`${src}-${idx}`}
                draggable
                onDragStart={(e) => {
                  setDraggedIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (draggedIdx === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverIdx !== idx) setDragOverIdx(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIdx === idx) setDragOverIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = draggedIdx ?? Number(e.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(from)) {
                    moveItem(from, idx);
                  }
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                className={`group rounded-lg overflow-hidden border bg-[#121218] transition-all cursor-grab active:cursor-grabbing ${
                  isDragging
                    ? 'opacity-45 scale-[0.98] border-[#E11D2E]'
                    : isOver
                      ? 'border-[#E11D2E] ring-2 ring-[#E11D2E]/50'
                      : isCover
                        ? 'border-[#E11D2E]/60'
                        : 'border-white/[0.08] hover:border-white/25'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40">
                  <img
                    src={src}
                    alt={`Vehicle gallery slot ${idx + 1}`}
                    loading="eager"
                    decoding="async"
                    className="w-full h-full object-cover pointer-events-none select-none"
                  />
                  <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded bg-black/75 backdrop-blur-sm px-2 py-0.5 text-[10px] font-medium text-white border border-white/15">
                    <GripVertical className="h-3 w-3 text-zinc-300" aria-hidden="true" />
                    <span>{ORDINAL_LABELS[idx] ?? `${idx + 1}th`}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 p-1.5 border-t border-white/[0.06]">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      aria-label={`Move photo ${idx + 1} left`}
                      title="Move earlier"
                      className="h-7 w-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      aria-label={`Move photo ${idx + 1} right`}
                      title="Move later"
                      className="h-7 w-7 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {!isCover && (
                      <button
                        type="button"
                        onClick={() => makeCover(idx)}
                        aria-label={`Make photo ${idx + 1} the cover image`}
                        title="Set as 1st / Cover photo"
                        className="h-7 px-1.5 rounded flex items-center gap-1 text-[10px] font-medium text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/15 cursor-pointer transition-colors"
                      >
                        <Star className="h-3 w-3" aria-hidden="true" />
                        Cover
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => removeAt(idx)}
                    aria-label={`Remove photo ${idx + 1}`}
                    title="Remove photo"
                    className="h-7 w-7 rounded flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
