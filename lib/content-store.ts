import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { Content } from "@/lib/content";
import { DEFAULT_CONTENT } from "@/lib/default-content";
import { deleteObject, readObject, writeObject } from "@/lib/storage";

const CONTENT_KEY = "content.json";
const CONTENT_TAG = "content";

export async function readContent(): Promise<Content> {
  const file = await readObject(CONTENT_KEY);
  if (!file) return DEFAULT_CONTENT;
  // Data lama menyimpan satu `photo`, dan belum memuat bagian yang ditambahkan belakangan.
  const { photo, ...stored } = JSON.parse(file.toString("utf8"));
  return { ...DEFAULT_CONTENT, ...(photo && { photos: [photo] }), ...stored };
}

/**
 * Untuk halaman. `updateContent` langsung memperbarui cache, tetapi tanda itu hilang bila server
 * restart sebelum ada pengunjung, jadi isi juga diperiksa ulang tiap menit.
 */
export async function getCachedContent() {
  "use cache";
  cacheLife("minutes");
  cacheTag(CONTENT_TAG);
  return readContent();
}

let lastUpdate: Promise<unknown> = Promise.resolve();

/**
 * Menyimpan hasil `change`, dan menghapus file foto yang tidak terdaftar lagi. Perubahan diantrekan,
 * karena dua penyimpanan bersamaan akan saling menimpa.
 */
export function updateContent(change: (current: Content) => Content | Promise<Content>) {
  const update = lastUpdate.then(async () => {
    const current = await readContent();
    const next = await change(current);
    await writeObject(CONTENT_KEY, JSON.stringify(next, null, 2));
    revalidateTag(CONTENT_TAG, { expire: 0 });

    const keptIds = new Set(next.photos.map((photo) => photo.id));
    await Promise.all(current.photos.filter((photo) => !keptIds.has(photo.id)).map((photo) => deleteObject(photo.id)));
    return next;
  });
  lastUpdate = update.catch(() => {});
  return update;
}
