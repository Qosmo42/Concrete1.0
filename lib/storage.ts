import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Satu-satunya file yang tahu di mana data disimpan. Untuk pindah ke object storage
// (misalnya Cloudflare R2), ganti isi ketiga fungsi ini dan antrean di lib/content-store.ts.
const DATA_DIR = path.join(process.cwd(), "data");

export async function readObject(key: string) {
  try {
    return await readFile(path.join(DATA_DIR, key));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function writeObject(key: string, data: string | Uint8Array) {
  await mkdir(DATA_DIR, { recursive: true });
  const target = path.join(DATA_DIR, key);
  // Tulis ke file sementara dulu agar data lama tidak rusak bila server mati di tengah proses.
  await writeFile(`${target}.tmp`, data);
  await rename(`${target}.tmp`, target);
}

export async function deleteObject(key: string) {
  await rm(path.join(DATA_DIR, key), { force: true });
}
