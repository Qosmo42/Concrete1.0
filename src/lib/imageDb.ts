/**
 * Lightweight IndexedDB storage for user-uploaded personal photographs,
 * supporting both 'together' (Our Memories) and 'solo' (The Birthday Girl) categories.
 */

const DB_NAME = 'jeridah_experience_photos_v2';
const STORE_NAME = 'photos';

export type PhotoCategory = 'together' | 'solo';

export interface StoredPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  description: string;
  dateLabel: string;
  order: number;
  aspect: 'portrait' | 'landscape' | 'square';
  category: PhotoCategory;
  isBundled?: boolean;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function loadAllPhotos(): Promise<StoredPhoto[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = ((req.result as Partial<StoredPhoto>[]) || []).map((r, i) => ({
        id: r.id || `photo-${i}`,
        dataUrl: r.dataUrl || '',
        caption: r.caption || '',
        description: r.description || '',
        dateLabel: r.dateLabel || '',
        order: typeof r.order === 'number' ? r.order : i,
        aspect: r.aspect || 'portrait',
        category: (r.category === 'solo' ? 'solo' : 'together') as PhotoCategory,
        isBundled: r.isBundled,
      }));
      rows.sort((a, b) => a.order - b.order);
      resolve(rows);
    };
    req.onerror = () => resolve([]);
  });
}

export async function saveAllPhotos(photos: StoredPhoto[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    photos.forEach((p, index) => {
      store.put({ ...p, order: index });
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB

export function isAllowedImageFile(file: File): boolean {
  return (
    (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type) &&
    file.size > 0 &&
    file.size <= MAX_IMAGE_BYTES
  );
}

export async function resizeImageFile(
  file: File,
  maxDimension = 1600
): Promise<{ dataUrl: string; aspect: 'portrait' | 'landscape' | 'square' }> {
  if (!isAllowedImageFile(file)) {
    throw new Error('Unsupported image type or file size exceeds 20 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        let { width, height } = img;
        const ratio = width / height;
        const aspect: 'portrait' | 'landscape' | 'square' =
          ratio > 1.15 ? 'landscape' : ratio < 0.87 ? 'portrait' : 'square';

        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: String(reader.result), aspect });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.88), aspect });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
