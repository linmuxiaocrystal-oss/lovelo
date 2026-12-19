import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { BASE_PATH, DB_PATH, PORT, UPLOADS_DIR } from './config.js';
import { createDatabase } from './db.js';
import { seedCatalogIfEmpty, seedIfEmpty } from './seed.js';
import { startUploadCleanupScheduler } from './uploadCleanup.js';

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
const db = createDatabase(DB_PATH);
seedIfEmpty(db);
seedCatalogIfEmpty(db);
startUploadCleanupScheduler(db, UPLOADS_DIR);

const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
const app = createApp({
  db,
  uploadsDir: UPLOADS_DIR,
  basePath: BASE_PATH,
  clientDistDir: process.env.NODE_ENV === 'production' ? clientDistDir : undefined,
});

const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  const prefix = BASE_PATH || '';
  console.log(`LOVELO server listening at http://${HOST}:${PORT}${prefix}/`);
});
