import path from 'node:path';

export function normalizeBasePath(raw?: string): string {
  const val = (raw ?? '/lovelo').trim();
  if (!val || val === '/') return '';
  return '/' + val.replace(/^\/+|\/+$/g, '');
}

export const BASE_PATH = normalizeBasePath(process.env.BASE_PATH);
export const PORT = Number(process.env.PORT || (process.env.NODE_ENV === 'production' ? 3000 : 3001));
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
export const DB_PATH = path.join(DATA_DIR, 'lovelo.db');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const COOKIE_NAME = 'lovelo_session';
