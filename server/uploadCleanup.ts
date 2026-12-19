import fs from 'node:fs';
import path from 'node:path';
import { safeJsonParseArray, type Db } from './db.js';

const UPLOAD_URL_RE = /^\/uploads\/([A-Za-z0-9._-]+)$/;
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.svg', '.gif']);
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface UploadCleanupResult {
  scanned: number;
  referenced: number;
  deleted: number;
  freedBytes: number;
  deletedFiles: string[];
}

function addUploadFilename(set: Set<string>, rawUrl: unknown) {
  if (typeof rawUrl !== 'string') return;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(UPLOAD_URL_RE);
  if (match?.[1]) {
    set.add(path.basename(match[1]));
  }
}

export function collectReferencedUploadFilenames(db: Db): Set<string> {
  const referenced = new Set<string>();

  const userRows = db
    .prepare("SELECT avatar_url FROM users WHERE avatar_url != ''")
    .all() as unknown as Array<{ avatar_url: string }>;
  for (const row of userRows) {
    addUploadFilename(referenced, row.avatar_url);
  }

  const itemRows = db
    .prepare('SELECT images_json FROM wardrobe_items')
    .all() as unknown as Array<{ images_json: string }>;
  for (const row of itemRows) {
    for (const url of safeJsonParseArray(row.images_json)) {
      addUploadFilename(referenced, url);
    }
  }

  const coordRows = db
    .prepare('SELECT photos_json FROM coords')
    .all() as unknown as Array<{ photos_json: string }>;
  for (const row of coordRows) {
    for (const url of safeJsonParseArray(row.photos_json)) {
      addUploadFilename(referenced, url);
    }
  }

  const catalogRows = db
    .prepare('SELECT images_json FROM catalog_items')
    .all() as unknown as Array<{ images_json: string }>;
  for (const row of catalogRows) {
    for (const url of safeJsonParseArray(row.images_json)) {
      addUploadFilename(referenced, url);
    }
  }

  return referenced;
}

export function cleanupOrphanUploads(
  db: Db,
  uploadsDir: string,
  options: { maxAgeMs?: number; nowMs?: number } = {},
): UploadCleanupResult {
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const nowMs = options.nowMs ?? Date.now();
  const referenced = collectReferencedUploadFilenames(db);

  let entries: string[];
  try {
    entries = fs.readdirSync(uploadsDir);
  } catch {
    return {
      scanned: 0,
      referenced: referenced.size,
      deleted: 0,
      freedBytes: 0,
      deletedFiles: [],
    };
  }

  let scanned = 0;
  let freedBytes = 0;
  const deletedFiles: string[] = [];

  for (const name of entries) {
    const ext = path.extname(name).toLowerCase();
    if (!IMAGE_EXTS.has(ext)) continue;
    scanned += 1;

    if (referenced.has(name)) continue;

    const fullPath = path.join(uploadsDir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      if (nowMs - stat.mtimeMs < maxAgeMs) continue;

      fs.unlinkSync(fullPath);
      freedBytes += stat.size;
      deletedFiles.push(name);
    } catch {
      // Skip files that disappeared or cannot be unlinked
    }
  }

  return {
    scanned,
    referenced: referenced.size,
    deleted: deletedFiles.length,
    freedBytes,
    deletedFiles,
  };
}

export function startUploadCleanupScheduler(
  db: Db,
  uploadsDir: string,
  options: { initialDelayMs?: number; intervalMs?: number; maxAgeMs?: number } = {},
) {
  const initialDelayMs = options.initialDelayMs ?? 60 * 1000;
  const intervalMs = options.intervalMs ?? 6 * 60 * 60 * 1000;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;

  const runOnce = () => {
    try {
      const res = cleanupOrphanUploads(db, uploadsDir, { maxAgeMs });
      if (res.deleted > 0) {
        const mb = (res.freedBytes / (1024 * 1024)).toFixed(2);
        console.log(
          `[upload-cleanup] removed ${res.deleted} orphan file(s) (${mb} MB), kept ${res.referenced} referenced`,
        );
      }
    } catch (err) {
      console.error('[upload-cleanup] failed:', err instanceof Error ? err.message : err);
    }
  };

  const initialTimer = setTimeout(runOnce, initialDelayMs);
  initialTimer.unref();

  const recurringTimer = setInterval(runOnce, intervalMs);
  recurringTimer.unref();

  return () => {
    clearTimeout(initialTimer);
    clearInterval(recurringTimer);
  };
}
