const ALLOWED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'image/gif',
]);

const MAX_RAW_BYTES = 5 * 1024 * 1024; // 5 MB
const TARGET_SIZE = 256;

export function processLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_TYPES.has(file.type)) {
      reject(new Error('Format non supporté. Utilisez un fichier PNG, JPG, WebP ou SVG.'));
      return;
    }

    if (file.size > MAX_RAW_BYTES) {
      reject(new Error('Image trop lourde (maximum 5 Mo).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Fichier image vide.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || TARGET_SIZE;
        const h = img.naturalHeight || TARGET_SIZE;
        const scale = Math.min(TARGET_SIZE / w, TARGET_SIZE / h, 1);
        const drawW = Math.max(1, Math.round(w * scale));
        const drawH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = TARGET_SIZE;
        canvas.height = TARGET_SIZE;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.clearRect(0, 0, TARGET_SIZE, TARGET_SIZE);
        const offsetX = Math.round((TARGET_SIZE - drawW) / 2);
        const offsetY = Math.round((TARGET_SIZE - drawH) / 2);
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

        try {
          const pngDataUrl = canvas.toDataURL('image/png');
          resolve(pngDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };

      img.onerror = () => {
        reject(new Error("Le fichier ne semble pas être une image valide."));
      };
      img.src = rawDataUrl;
    };

    reader.readAsDataURL(file);
  });
}
