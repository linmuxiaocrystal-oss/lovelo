import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { Db } from './db.js';
import { createAdminUsersRouter } from './routes/adminUsers.js';
import { createAiRouter } from './routes/ai.js';
import { createAnnouncementsRouter } from './routes/announcements.js';
import { createAuthRouter } from './routes/auth.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createFeedbackRouter } from './routes/feedback.js';
import { createGuestbookRouter } from './routes/guestbook.js';
import { createCoordsRouter } from './routes/coords.js';
import { createItemsRouter } from './routes/items.js';
import { createSocialRouter } from './routes/social.js';
import { createUploadRouter } from './routes/upload.js';

export interface CreateAppOptions {
  db: Db;
  uploadsDir: string;
  basePath: string;
  clientDistDir?: string;
}

export function createApp({ db, uploadsDir, basePath, clientDistDir }: CreateAppOptions) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const subRouter = express.Router();
  subRouter.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'LOVELO', basePath: basePath || '/' });
  });

  subRouter.use('/api', createAuthRouter(db, basePath));
  subRouter.use('/api', createAdminUsersRouter(db));
  subRouter.use('/api', createAiRouter(db, uploadsDir));
  subRouter.use('/api', createAnnouncementsRouter(db));
  subRouter.use('/api', createCatalogRouter(db, uploadsDir));
  subRouter.use('/api', createFeedbackRouter(db));
  subRouter.use('/api', createUploadRouter(db, uploadsDir));
  subRouter.use('/api', createItemsRouter(db));
  subRouter.use('/api', createCoordsRouter(db));
  subRouter.use('/api', createSocialRouter(db));
  subRouter.use('/api', createGuestbookRouter(db));

  subRouter.use(
    '/uploads',
    express.static(uploadsDir, {
      maxAge: '30d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );

  const downloadsDir = clientDistDir
    ? path.resolve(clientDistDir, '..', '..', 'downloads')
    : path.resolve(uploadsDir, '..', 'downloads');
  subRouter.use(
    '/downloads',
    express.static(downloadsDir, {
      maxAge: '1d',
      setHeaders: (res, filePath) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (filePath.endsWith('.apk')) {
          res.setHeader('Content-Type', 'application/vnd.android.package-archive');
          res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
        }
      },
    }),
  );

  if (clientDistDir && fs.existsSync(clientDistDir)) {
    const indexFile = path.join(clientDistDir, 'index.html');
    const assetsDir = path.join(clientDistDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      subRouter.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }));
    }
    subRouter.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    subRouter.get(/^(?!\/api(?:\/|$)|\/uploads(?:\/|$)|\/downloads(?:\/|$)).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexFile);
    });
  }

  if (basePath) {
    app.get('/', (_req, res) => {
      res.redirect(302, `${basePath}/`);
    });
    app.use(basePath, subRouter);
  } else {
    app.use('/', subRouter);
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[LOVELO server error]', err);
    res.status(500).json({ error: '服务器开小差了，请稍后重试' });
  });

  return app;
}
