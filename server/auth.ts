import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { COOKIE_NAME } from './config.js';
import { safeJsonParseArray, type Db } from './db.js';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  role: string;
  friend_code: string;
  share_slug: string;
  public_share_enabled: number;
  hide_prices_from_friends: number;
  is_demo: number;
  is_disabled: number;
  bows: number;
  invited_by?: number | null;
  invite_code_used?: string;
  email?: string;
  email_verified?: number;
  created_at: string;
}

export interface WardrobeItemRow {
  id: number;
  user_id: number;
  name: string;
  brand: string;
  category: string;
  status: string;
  color: string;
  size: string;
  style_tag: string;
  channel: string;
  deposit_price: number | null;
  balance_price: number | null;
  total_price: number | null;
  balance_due_date: string;
  purchase_date: string;
  expected_ship_date: string;
  images_json: string;
  notes: string;
  is_private: number;
  is_demo: number;
  source_item_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface AuthedRequest extends Request {
  user?: UserRow;
  sessionToken?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateFriendCode(db: Db): string {
  for (let i = 0; i < 30; i += 1) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const code = `LO-${num}`;
    const existing = db.prepare('SELECT 1 FROM users WHERE friend_code = ?').get(code);
    if (!existing) return code;
  }
  return `LO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function generateShareSlug(db: Db, username: string): string {
  const clean = username.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 14) || 'closet';
  for (let i = 0; i < 20; i += 1) {
    const suffix = crypto.randomBytes(2).toString('hex');
    const slug = `${clean}-${suffix}`;
    const existing = db.prepare('SELECT 1 FROM users WHERE share_slug = ?').get(slug);
    if (!existing) return slug;
  }
  return `${clean}-${Date.now().toString(36)}`;
}

export function createSession(db: Db, userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    expires.toISOString(),
    now.toISOString(),
  );
  return token;
}

export function deleteSession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function deleteAllUserSessions(db: Db, userId: number): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function getSessionUser(db: Db, token: string | undefined): UserRow | undefined {
  if (!token) return undefined;
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
    )
    .get(token) as (UserRow & { session_expires_at: string }) | undefined;
  if (!row) return undefined;
  if (new Date(row.session_expires_at).getTime() < Date.now()) {
    deleteSession(db, token);
    return undefined;
  }
  if (Number(row.is_disabled) === 1) {
    return undefined;
  }
  return row;
}

export function setSessionCookie(res: Response, req: Request, token: string, basePath: string): void {
  const isHttps =
    process.env.COOKIE_SECURE === 'true' ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: basePath || '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, basePath: string): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: basePath || '/',
  });
}

const ALLOWED_NATIVE_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

export function extractSessionToken(req: Request): string | undefined {
  const cookieToken = typeof req.cookies?.[COOKIE_NAME] === 'string' ? req.cookies[COOKIE_NAME] : undefined;
  if (cookieToken) return cookieToken;
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match ? match[1] : undefined;
}

export function isNativeTokenClient(req: Request): boolean {
  const clientHeader = typeof req.headers['x-lovelo-client'] === 'string' ? req.headers['x-lovelo-client'].trim().toLowerCase() : '';
  if (clientHeader === 'native') return true;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim().toLowerCase() : '';
  return ALLOWED_NATIVE_ORIGINS.has(origin);
}

export function makeAuthMiddleware(db: Db) {
  const optionalAuth = (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const token = extractSessionToken(req);
    if (token) {
      const user = getSessionUser(db, token);
      if (user) {
        req.user = user;
        req.sessionToken = token;
      }
    }
    next();
  };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    optionalAuth(req, res, () => {
      if (!req.user) {
        res.status(401).json({ error: '请先登录后再继续操作' });
        return;
      }
      next();
    });
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      if (req.user?.role !== 'admin') {
        res.status(403).json({ error: '仅管理员可进行此操作' });
        return;
      }
      next();
    });
  };

  return { optionalAuth, requireAuth, requireAdmin };
}

export function formatUserSelf(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    avatar_url: user.avatar_url,
    bio: user.bio,
    role: user.role,
    friend_code: user.friend_code,
    share_slug: user.share_slug,
    public_share_enabled: Boolean(user.public_share_enabled),
    hide_prices_from_friends: Boolean(user.hide_prices_from_friends),
    is_demo: Boolean(user.is_demo),
    bows: Number(user.bows) || 0,
    email: user.email || '',
    email_verified: Boolean(user.email_verified),
    created_at: user.created_at,
  };
}

export function formatUserPublic(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    avatar_url: user.avatar_url,
    bio: user.bio,
    friend_code: user.friend_code,
    share_slug: user.public_share_enabled ? user.share_slug : null,
    hide_prices_from_friends: Boolean(user.hide_prices_from_friends),
  };
}

export interface SanitizedItem {
  id: number;
  user_id: number;
  name: string;
  brand: string;
  category: string;
  status: string;
  color: string;
  size: string;
  style_tag: string;
  channel: string;
  deposit_price: number | null;
  balance_price: number | null;
  total_price: number | null;
  cost_per_wear: number | null;
  price_hidden: boolean;
  balance_due_date: string;
  purchase_date: string;
  expected_ship_date: string;
  images: string[];
  notes: string;
  is_private: boolean;
  is_demo: boolean;
  source_item_id: number | null;
  wear_count: number;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at: string;
}

export function sanitizeItemForViewer(
  row: WardrobeItemRow,
  owner: Pick<UserRow, 'id' | 'hide_prices_from_friends'>,
  viewerUserId: number | undefined,
  extras: { wearCount: number; likeCount: number; commentCount: number; likedByMe: boolean },
): SanitizedItem | null {
  const isOwner = viewerUserId === owner.id;
  if (!isOwner && Number(row.is_private) === 1) {
    return null;
  }

  const hidePrices = !isOwner && Number(owner.hide_prices_from_friends) === 1;
  const total = row.total_price ?? null;
  const costPerWear =
    !hidePrices && total !== null && total > 0 && extras.wearCount > 0
      ? Math.round((total / extras.wearCount) * 100) / 100
      : null;

  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    status: row.status,
    color: row.color,
    size: row.size,
    style_tag: row.style_tag,
    channel: row.channel,
    deposit_price: hidePrices ? null : (row.deposit_price ?? null),
    balance_price: hidePrices ? null : (row.balance_price ?? null),
    total_price: hidePrices ? null : total,
    cost_per_wear: costPerWear,
    price_hidden: hidePrices,
    balance_due_date: row.balance_due_date,
    purchase_date: row.purchase_date,
    expected_ship_date: row.expected_ship_date,
    images: safeJsonParseArray(row.images_json),
    notes: row.notes,
    is_private: Boolean(row.is_private),
    is_demo: Boolean(row.is_demo),
    source_item_id: row.source_item_id ?? null,
    wear_count: extras.wearCount,
    like_count: extras.likeCount,
    comment_count: extras.commentCount,
    liked_by_me: extras.likedByMe,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function areFriends(db: Db, userA: number, userB: number): boolean {
  if (userA === userB) return true;
  const row = db
    .prepare(
      `SELECT 1 FROM friendships
       WHERE status = 'accepted'
         AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}
