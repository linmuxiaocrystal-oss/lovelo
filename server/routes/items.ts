import express from 'express';
import { z } from 'zod';
import {
  areFriends,
  makeAuthMiddleware,
  sanitizeItemForViewer,
  type AuthedRequest,
  type SanitizedItem,
  type UserRow,
  type WardrobeItemRow,
} from '../auth.js';
import { safeJsonParseArray, type Db } from '../db.js';
import { upsertCatalogEntry } from './catalog.js';

export const ITEM_CATEGORIES = [
  'JSK',
  'OP',
  'SK',
  'SET',
  'BLOUSE',
  'KC',
  'PETTICOAT',
  'SHOES',
  'ACCESSORY',
] as const;

export const ITEM_STATUSES = ['owned', 'preorder', 'wishlist', 'sold'] as const;

const nullablePrice = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().min(0, '金额不能为负数').max(999999).nullable(),
);

const itemInputSchema = z.object({
  name: z.string().trim().min(1, '请填写单品名称').max(80),
  brand: z.string().trim().max(60).default(''),
  category: z.enum(ITEM_CATEGORIES).default('JSK'),
  status: z.enum(ITEM_STATUSES).default('owned'),
  color: z.string().trim().max(30).default(''),
  size: z.string().trim().max(30).default(''),
  style_tag: z.string().trim().max(30).default(''),
  channel: z.string().trim().max(40).default(''),
  deposit_price: nullablePrice.optional().default(null),
  balance_price: nullablePrice.optional().default(null),
  total_price: nullablePrice.optional().default(null),
  balance_due_date: z.string().trim().max(20).default(''),
  purchase_date: z.string().trim().max(20).default(''),
  expected_ship_date: z.string().trim().max(20).default(''),
  images: z.array(z.string().trim().max(300)).max(12).default([]),
  notes: z.string().trim().max(1000).default(''),
  is_private: z.boolean().default(false),
  catalog_item_id: z.number().int().positive().nullable().optional().default(null),
  contribute_to_catalog: z.boolean().optional().default(false),
});

function computeTotalPrice(
  deposit: number | null,
  balance: number | null,
  explicitTotal: number | null,
): number | null {
  if (explicitTotal !== null && !Number.isNaN(explicitTotal)) {
    return Math.round(explicitTotal * 100) / 100;
  }
  if (deposit !== null || balance !== null) {
    return Math.round(((deposit ?? 0) + (balance ?? 0)) * 100) / 100;
  }
  return null;
}

export interface ItemQueryFilters {
  status?: string;
  category?: string;
  color?: string;
  brand?: string;
  style_tag?: string;
  q?: string;
  sort?: string;
}

export function queryEnrichedItems(
  db: Db,
  owner: Pick<UserRow, 'id' | 'hide_prices_from_friends'>,
  viewerUserId: number | undefined,
  filters: ItemQueryFilters = {},
): SanitizedItem[] {
  const rows = db
    .prepare(
      `SELECT w.*,
        (SELECT COUNT(*) FROM coord_items ci JOIN coords c ON c.id = ci.coord_id WHERE ci.item_id = w.id) AS wear_count,
        (SELECT COUNT(*) FROM item_likes il WHERE il.item_id = w.id) AS like_count,
        (SELECT COUNT(*) FROM item_comments ic WHERE ic.item_id = w.id) AS comment_count
       FROM wardrobe_items w
       WHERE w.user_id = ?
       ORDER BY w.created_at DESC, w.id DESC`,
    )
    .all(owner.id) as unknown as (WardrobeItemRow & {
    wear_count: number;
    like_count: number;
    comment_count: number;
  })[];

  const likedSet = new Set<number>();
  if (viewerUserId) {
    const likedRows = db
      .prepare('SELECT item_id FROM item_likes WHERE user_id = ?')
      .all(viewerUserId) as { item_id: number }[];
    for (const r of likedRows) likedSet.add(r.item_id);
  }

  let items: SanitizedItem[] = [];
  for (const row of rows) {
    const sanitized = sanitizeItemForViewer(row, owner, viewerUserId, {
      wearCount: Number(row.wear_count) || 0,
      likeCount: Number(row.like_count) || 0,
      commentCount: Number(row.comment_count) || 0,
      likedByMe: likedSet.has(row.id),
    });
    if (sanitized) items.push(sanitized);
  }

  if (filters.status && filters.status !== 'all') {
    items = items.filter((item) => item.status === filters.status);
  }
  if (filters.category && filters.category !== 'all') {
    items = items.filter((item) => item.category === filters.category);
  }
  if (filters.color && filters.color !== 'all') {
    items = items.filter((item) => item.color === filters.color);
  }
  if (filters.brand && filters.brand !== 'all') {
    items = items.filter((item) => item.brand === filters.brand);
  }
  if (filters.style_tag && filters.style_tag !== 'all') {
    items = items.filter((item) => item.style_tag === filters.style_tag);
  }
  if (filters.q) {
    const q = filters.q.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.brand.toLowerCase().includes(q) ||
          item.notes.toLowerCase().includes(q) ||
          item.color.toLowerCase().includes(q),
      );
    }
  }

  switch (filters.sort) {
    case 'price_desc':
      items.sort((a, b) => (b.total_price ?? -1) - (a.total_price ?? -1));
      break;
    case 'price_asc':
      items.sort((a, b) => (a.total_price ?? Number.MAX_SAFE_INTEGER) - (b.total_price ?? Number.MAX_SAFE_INTEGER));
      break;
    case 'wear_desc':
      items.sort((a, b) => b.wear_count - a.wear_count);
      break;
    case 'due_soon':
      items.sort((a, b) => {
        const da = a.balance_due_date || '9999-12-31';
        const dbDate = b.balance_due_date || '9999-12-31';
        return da.localeCompare(dbDate);
      });
      break;
    default:
      break;
  }

  return items;
}

export function getSingleEnrichedItem(
  db: Db,
  itemId: number,
  viewerUserId: number | undefined,
): { item: SanitizedItem; owner: UserRow } | null {
  const row = db
    .prepare(
      `SELECT w.*,
        (SELECT COUNT(*) FROM coord_items ci JOIN coords c ON c.id = ci.coord_id WHERE ci.item_id = w.id) AS wear_count,
        (SELECT COUNT(*) FROM item_likes il WHERE il.item_id = w.id) AS like_count,
        (SELECT COUNT(*) FROM item_comments ic WHERE ic.item_id = w.id) AS comment_count
       FROM wardrobe_items w
       WHERE w.id = ?`,
    )
    .get(itemId) as
    | (WardrobeItemRow & { wear_count: number; like_count: number; comment_count: number })
    | undefined;

  if (!row) return null;
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) as UserRow | undefined;
  if (!owner) return null;

  const isOwner = viewerUserId === owner.id;
  const canViewFriend = viewerUserId ? areFriends(db, viewerUserId, owner.id) : false;
  const canViewPublic = Boolean(owner.public_share_enabled);
  if (!isOwner && !canViewFriend && !canViewPublic) {
    return null;
  }

  const likedByMe = viewerUserId
    ? Boolean(db.prepare('SELECT 1 FROM item_likes WHERE item_id = ? AND user_id = ?').get(itemId, viewerUserId))
    : false;

  const sanitized = sanitizeItemForViewer(row, owner, viewerUserId, {
    wearCount: Number(row.wear_count) || 0,
    likeCount: Number(row.like_count) || 0,
    commentCount: Number(row.comment_count) || 0,
    likedByMe,
  });

  if (!sanitized) return null;
  return { item: sanitized, owner };
}

export function createItemsRouter(db: Db) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = makeAuthMiddleware(db);

  router.get('/items', requireAuth, (req: AuthedRequest, res) => {
    const items = queryEnrichedItems(db, req.user!, req.user!.id, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      color: typeof req.query.color === 'string' ? req.query.color : undefined,
      brand: typeof req.query.brand === 'string' ? req.query.brand : undefined,
      style_tag: typeof req.query.style_tag === 'string' ? req.query.style_tag : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
    });
    const total = items.length;
    const rawPage = req.query.page;
    const rawPageSize = req.query.pageSize;
    if (rawPage !== undefined || rawPageSize !== undefined) {
      const page = Math.max(1, Math.floor(Number(rawPage) || 1));
      const pageSize = Math.max(1, Math.min(100, Math.floor(Number(rawPageSize) || 24)));
      const start = (page - 1) * pageSize;
      const sliced = items.slice(start, start + pageSize);
      res.json({
        items: sliced,
        total,
        page,
        pageSize,
        hasMore: start + sliced.length < total,
      });
      return;
    }
    res.json({ items, total });
  });

  router.get('/items/:id', optionalAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    if (!Number.isInteger(itemId)) {
      res.status(400).json({ error: '无效的单品编号' });
      return;
    }

    const result = getSingleEnrichedItem(db, itemId, req.user?.id);
    if (!result) {
      res.status(404).json({ error: '未找到该单品或没有访问权限' });
      return;
    }

    const comments = db
      .prepare(
        `SELECT c.id, c.item_id, c.user_id, c.parent_id, c.reply_to_user_id, c.content, c.created_at,
                u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                ru.nickname AS reply_to_nickname
         FROM item_comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN users ru ON ru.id = c.reply_to_user_id
         WHERE c.item_id = ?
         ORDER BY c.created_at ASC, c.id ASC`,
      )
      .all(itemId);

    const linkedCoords = db
      .prepare(
        `SELECT c.id, c.title, c.worn_date, c.occasion, c.photos_json, c.is_private
         FROM coords c
         JOIN coord_items ci ON ci.coord_id = c.id
         WHERE ci.item_id = ?
         ORDER BY c.worn_date DESC, c.id DESC`,
      )
      .all(itemId) as {
      id: number;
      title: string;
      worn_date: string;
      occasion: string;
      photos_json: string;
      is_private: number;
    }[];

    const isOwner = req.user?.id === result.owner.id;
    const coords = linkedCoords
      .filter((c) => isOwner || Number(c.is_private) === 0)
      .map((c) => ({
        id: c.id,
        title: c.title,
        worn_date: c.worn_date,
        occasion: c.occasion,
        photos: safeJsonParseArray(c.photos_json),
      }));

    res.json({
      item: result.item,
      comments,
      coords,
    });
  });

  router.post('/items', requireAuth, (req: AuthedRequest, res) => {
    const parsed = itemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '单品数据格式有误' });
      return;
    }

    const d = parsed.data;
    const total = computeTotalPrice(d.deposit_price, d.balance_price, d.total_price);
    const now = new Date().toISOString();

    const insertRes = db
      .prepare(
        `INSERT INTO wardrobe_items (
          user_id, name, brand, category, status, color, size, style_tag, channel,
          deposit_price, balance_price, total_price, balance_due_date, purchase_date, expected_ship_date,
          images_json, notes, is_private, is_demo, catalog_item_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      )
      .run(
        req.user!.id,
        d.name,
        d.brand,
        d.category,
        d.status,
        d.color,
        d.size,
        d.style_tag,
        d.channel,
        d.deposit_price,
        d.balance_price,
        total,
        d.balance_due_date,
        d.purchase_date,
        d.expected_ship_date,
        JSON.stringify(d.images),
        d.notes,
        d.is_private ? 1 : 0,
        d.catalog_item_id ?? null,
        now,
        now,
      );

    if (d.catalog_item_id) {
      db.prepare('UPDATE catalog_items SET usage_count = usage_count + 1 WHERE id = ?').run(d.catalog_item_id);
    } else if (d.contribute_to_catalog && !d.is_private) {
      upsertCatalogEntry(db, {
        name: d.name,
        brand: d.brand,
        category: d.category,
        color: d.color,
        style_tag: d.style_tag,
        images: d.images,
        created_by: req.user!.id,
      });
    }

    const created = getSingleEnrichedItem(db, Number(insertRes.lastInsertRowid), req.user!.id);
    res.status(201).json({ item: created?.item });
  });

  router.patch('/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM wardrobe_items WHERE id = ? AND user_id = ?')
      .get(itemId, req.user!.id) as WardrobeItemRow | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到要编辑的单品' });
      return;
    }

    const parsed = itemInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '更新数据有误' });
      return;
    }

    const d = parsed.data;
    const deposit = d.deposit_price !== undefined ? d.deposit_price : existing.deposit_price;
    const balance = d.balance_price !== undefined ? d.balance_price : existing.balance_price;
    const explicitTotal = d.total_price !== undefined ? d.total_price : existing.total_price;
    const total =
      d.total_price !== undefined
        ? computeTotalPrice(deposit, balance, d.total_price)
        : d.deposit_price !== undefined || d.balance_price !== undefined
          ? computeTotalPrice(deposit, balance, null)
          : explicitTotal;

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE wardrobe_items
       SET name = ?, brand = ?, category = ?, status = ?, color = ?, size = ?, style_tag = ?, channel = ?,
           deposit_price = ?, balance_price = ?, total_price = ?, balance_due_date = ?, purchase_date = ?,
           expected_ship_date = ?, images_json = ?, notes = ?, is_private = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(
      d.name ?? existing.name,
      d.brand ?? existing.brand,
      d.category ?? existing.category,
      d.status ?? existing.status,
      d.color ?? existing.color,
      d.size ?? existing.size,
      d.style_tag ?? existing.style_tag,
      d.channel ?? existing.channel,
      deposit,
      balance,
      total,
      d.balance_due_date ?? existing.balance_due_date,
      d.purchase_date ?? existing.purchase_date,
      d.expected_ship_date ?? existing.expected_ship_date,
      d.images ? JSON.stringify(d.images) : existing.images_json,
      d.notes ?? existing.notes,
      d.is_private !== undefined ? (d.is_private ? 1 : 0) : existing.is_private,
      now,
      itemId,
      req.user!.id,
    );

    const updated = getSingleEnrichedItem(db, itemId, req.user!.id);
    res.json({ item: updated?.item });
  });

  router.delete('/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const result = db
      .prepare('DELETE FROM wardrobe_items WHERE id = ? AND user_id = ?')
      .run(itemId, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到要删除的单品' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/items/:id/complete-balance', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM wardrobe_items WHERE id = ? AND user_id = ?')
      .get(itemId, req.user!.id) as WardrobeItemRow | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到该预约单品' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const total = computeTotalPrice(existing.deposit_price, existing.balance_price, existing.total_price);

    db.prepare(
      `UPDATE wardrobe_items
       SET status = 'owned',
           total_price = ?,
           purchase_date = CASE WHEN purchase_date = '' THEN ? ELSE purchase_date END,
           updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(total, today, now, itemId, req.user!.id);

    const updated = getSingleEnrichedItem(db, itemId, req.user!.id);
    res.json({ item: updated?.item });
  });

  router.get('/stats/summary', requireAuth, (req: AuthedRequest, res) => {
    const items = queryEnrichedItems(db, req.user!, req.user!.id, {});
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const counts = {
      total: items.length,
      owned: 0,
      preorder: 0,
      wishlist: 0,
      sold: 0,
    };

    let ownedSpend = 0;
    let pendingBalance = 0;
    let depositPaidOnPreorders = 0;
    let wishlistBudget = 0;
    let soldRecovery = 0;

    const categoryMap = new Map<string, { category: string; count: number; amount: number }>();
    const brandMap = new Map<string, { brand: string; count: number; amount: number }>();
    const colorMap = new Map<string, { color: string; count: number }>();
    const monthMap = new Map<string, { month: string; count: number; amount: number }>();
    const dueReminders: Array<{
      id: number;
      name: string;
      brand: string;
      balance_price: number | null;
      balance_due_date: string;
      daysLeft: number;
      thumbnail: string;
    }> = [];

    for (const item of items) {
      if (item.status === 'owned') {
        counts.owned += 1;
        ownedSpend += item.total_price ?? 0;
      } else if (item.status === 'preorder') {
        counts.preorder += 1;
        pendingBalance += item.balance_price ?? 0;
        depositPaidOnPreorders += item.deposit_price ?? 0;

        if (item.balance_due_date) {
          const due = new Date(`${item.balance_due_date}T00:00:00`);
          if (!Number.isNaN(due.getTime())) {
            const daysLeft = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
            if (daysLeft <= 14) {
              dueReminders.push({
                id: item.id,
                name: item.name,
                brand: item.brand,
                balance_price: item.balance_price,
                balance_due_date: item.balance_due_date,
                daysLeft,
                thumbnail: item.images[0] || '',
              });
            }
          }
        }
      } else if (item.status === 'wishlist') {
        counts.wishlist += 1;
        wishlistBudget += item.total_price ?? 0;
      } else if (item.status === 'sold') {
        counts.sold += 1;
        soldRecovery += item.total_price ?? 0;
      }

      if (item.status === 'owned' || item.status === 'preorder') {
        const catEntry = categoryMap.get(item.category) || {
          category: item.category,
          count: 0,
          amount: 0,
        };
        catEntry.count += 1;
        catEntry.amount += item.total_price ?? item.deposit_price ?? 0;
        categoryMap.set(item.category, catEntry);

        const brandKey = item.brand || '未填品牌';
        const brandEntry = brandMap.get(brandKey) || { brand: brandKey, count: 0, amount: 0 };
        brandEntry.count += 1;
        brandEntry.amount += item.total_price ?? item.deposit_price ?? 0;
        brandMap.set(brandKey, brandEntry);

        const colorKey = item.color || '其他';
        const colorEntry = colorMap.get(colorKey) || { color: colorKey, count: 0 };
        colorEntry.count += 1;
        colorMap.set(colorKey, colorEntry);

        const monthKey = (item.purchase_date || item.created_at).slice(0, 7);
        if (monthKey) {
          const mEntry = monthMap.get(monthKey) || { month: monthKey, count: 0, amount: 0 };
          mEntry.count += 1;
          mEntry.amount += item.total_price ?? item.deposit_price ?? 0;
          monthMap.set(monthKey, mEntry);
        }
      }
    }

    dueReminders.sort((a, b) => a.daysLeft - b.daysLeft);

    const byCategory = Array.from(categoryMap.values()).sort((a, b) => b.count - a.count);
    const byBrand = Array.from(brandMap.values())
      .sort((a, b) => b.amount - a.amount || b.count - a.count)
      .slice(0, 8);
    const byColor = Array.from(colorMap.values()).sort((a, b) => b.count - a.count);
    const byMonth = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-8);

    res.json({
      counts,
      totals: {
        ownedSpend: Math.round(ownedSpend * 100) / 100,
        pendingBalance: Math.round(pendingBalance * 100) / 100,
        depositPaidOnPreorders: Math.round(depositPaidOnPreorders * 100) / 100,
        wishlistBudget: Math.round(wishlistBudget * 100) / 100,
        soldRecovery: Math.round(soldRecovery * 100) / 100,
      },
      dueReminders,
      byCategory,
      byBrand,
      byColor,
      byMonth,
    });
  });

  return router;
}
