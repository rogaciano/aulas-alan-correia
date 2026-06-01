import fs from "node:fs/promises";
import path from "node:path";

export function getVideoStorageDir() {
  const raw = process.env.VIDEO_STORAGE_DIR;
  if (!raw) return null;
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

export async function ensureVideoStorageDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

export function resolveVideoPath(params: { storageDir: string; storagePath: string }) {
  const base = path.resolve(params.storageDir);
  const abs = path.resolve(base, params.storagePath);
  if (!abs.startsWith(`${base}${path.sep}`) && abs !== base) {
    return null;
  }
  return abs;
}

