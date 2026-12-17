import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { makeAuthMiddleware } from '../auth.js';
import type { Db } from '../db.js';

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function createUploadRouter(db: Db, uploadsDir: string) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const router = express.Router();
  const { requireAuth } = makeAuthMiddleware(db);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || '.jpg';
      const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      cb(null, name);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 6,
    },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME_TO_EXT[file.mimetype]) {
        cb(null, true);
      } else {
        cb(new Error('仅支持 JPG、PNG 或 WebP 格式图片'));
      }
    },
  });

  router.post('/upload', requireAuth, (req, res) => {
    upload.array('files', 6)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : '图片上传失败' });
        return;
      }
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      if (files.length === 0) {
        res.status(400).json({ error: '请选择至少一张图片' });
        return;
      }
      const urls = files.map((file) => `/uploads/${path.basename(file.filename)}`);
      res.status(201).json({ urls });
    });
  });

  return router;
}
