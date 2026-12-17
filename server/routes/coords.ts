import express from 'express';
import { z } from 'zod';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import { safeJsonParseArray, type Db } from '../db.js';

const coordInputSchema = z.object({
  title: z.string().trim().min(1, '请填写穿搭标题').max(80),
  worn_date: z.string().trim().max(20).default(''),
  occasion: z.string().trim().max(40).default(''),
  notes: z.string().trim().max(800).default(''),
  photos: z.array(z.string().trim().max(300)).max(9).default([]),
  item_ids: z.array(z.number().int().positive()).max(30).default([]),
  is_private: z.boolean().default(false),
});

export interface CoordItemSummary {
  id: number;
  name: string;
  brand: string;
  category: string;
  thumbnail: string;
  is_private: boolean;
}

export interface FormattedCoord {
  id: number;
  user_id: number;
  title: string;
  worn_date: string;
  occasion: string;
  notes: string;
  photos: string[];
  is_private: boolean;
  is_demo: boolean;
  items: CoordItemSummary[];
  created_at: string;
}

export function queryUserCoords(
  db: Db,
  ownerId: number,
  viewerUserId: number | undefined,
): FormattedCoord[] {
  const isOwner = viewerUserId === ownerId;
  const rows = db
    .prepare(
      `SELECT * FROM coords
       WHERE user_id = ? ${isOwner ? '' : 'AND is_private = 0'}
       ORDER BY worn_date DESC, id DESC`,
    )
    .all(ownerId) as Array<{
    id: number;
    user_id: number;
    title: string;
    worn_date: string;
    occasion: string;
    notes: string;
    photos_json: string;
    is_private: number;
    is_demo: number;
    created_at: string;
  }>;

  const itemQuery = db.prepare(
    `SELECT w.id, w.name, w.brand, w.category, w.images_json, w.is_private
     FROM coord_items ci
     JOIN wardrobe_items w ON w.id = ci.item_id
     WHERE ci.coord_id = ?`,
  );

  return rows.map((row) => {
    const linked = itemQuery.all(row.id) as Array<{
      id: number;
      name: string;
      brand: string;
      category: string;
      images_json: string;
      is_private: number;
    }>;

    const visibleItems: CoordItemSummary[] = linked
      .filter((item) => isOwner || Number(item.is_private) === 0)
      .map((item) => ({
        id: item.id,
        name: item.name,
        brand: item.brand,
        category: item.category,
        thumbnail: safeJsonParseArray(item.images_json)[0] || '',
        is_private: Boolean(item.is_private),
      }));

    return {
      id: row.id,
      user_id: row.user_id,
      title: row.title,
      worn_date: row.worn_date,
      occasion: row.occasion,
      notes: row.notes,
      photos: safeJsonParseArray(row.photos_json),
      is_private: Boolean(row.is_private),
      is_demo: Boolean(row.is_demo),
      items: visibleItems,
      created_at: row.created_at,
    };
  });
}

function filterOwnedItemIds(db: Db, userId: number, candidateIds: number[]): number[] {
  const unique = Array.from(new Set(candidateIds));
  if (unique.length === 0) return [];
  const checkStmt = db.prepare('SELECT id FROM wardrobe_items WHERE id = ? AND user_id = ?');
  return unique.filter((id) => Boolean(checkStmt.get(id, userId)));
}

export function createCoordsRouter(db: Db) {
  const router = express.Router();
  const { requireAuth } = makeAuthMiddleware(db);

  router.get('/coords', requireAuth, (req: AuthedRequest, res) => {
    const coords = queryUserCoords(db, req.user!.id, req.user!.id);
    res.json({ coords });
  });

  router.post('/coords', requireAuth, (req: AuthedRequest, res) => {
    const parsed = coordInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '穿搭数据格式有误' });
      return;
    }

    const d = parsed.data;
    const validItemIds = filterOwnedItemIds(db, req.user!.id, d.item_ids);
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      const insertRes = db
        .prepare(
          `INSERT INTO coords (user_id, title, worn_date, occasion, notes, photos_json, is_private, is_demo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        )
        .run(
          req.user!.id,
          d.title,
          d.worn_date || now.slice(0, 10),
          d.occasion,
          d.notes,
          JSON.stringify(d.photos),
          d.is_private ? 1 : 0,
          now,
        );
      const coordId = Number(insertRes.lastInsertRowid);
      const linkStmt = db.prepare('INSERT INTO coord_items (coord_id, item_id) VALUES (?, ?)');
      for (const itemId of validItemIds) {
        linkStmt.run(coordId, itemId);
      }
      db.exec('COMMIT');

      const created = queryUserCoords(db, req.user!.id, req.user!.id).find((c) => c.id === coordId);
      res.status(201).json({ coord: created });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.patch('/coords/:id', requireAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM coords WHERE id = ? AND user_id = ?')
      .get(coordId, req.user!.id) as
      | {
          id: number;
          title: string;
          worn_date: string;
          occasion: string;
          notes: string;
          photos_json: string;
          is_private: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到要修改的穿搭日记' });
      return;
    }

    const parsed = coordInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '更新数据有误' });
      return;
    }

    const d = parsed.data;
    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE coords
         SET title = ?, worn_date = ?, occasion = ?, notes = ?, photos_json = ?, is_private = ?
         WHERE id = ? AND user_id = ?`,
      ).run(
        d.title ?? existing.title,
        d.worn_date ?? existing.worn_date,
        d.occasion ?? existing.occasion,
        d.notes ?? existing.notes,
        d.photos ? JSON.stringify(d.photos) : existing.photos_json,
        d.is_private !== undefined ? (d.is_private ? 1 : 0) : existing.is_private,
        coordId,
        req.user!.id,
      );

      if (d.item_ids !== undefined) {
        db.prepare('DELETE FROM coord_items WHERE coord_id = ?').run(coordId);
        const validItemIds = filterOwnedItemIds(db, req.user!.id, d.item_ids);
        const linkStmt = db.prepare('INSERT INTO coord_items (coord_id, item_id) VALUES (?, ?)');
        for (const itemId of validItemIds) {
          linkStmt.run(coordId, itemId);
        }
      }
      db.exec('COMMIT');

      const updated = queryUserCoords(db, req.user!.id, req.user!.id).find((c) => c.id === coordId);
      res.json({ coord: updated });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.delete('/coords/:id', requireAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    const result = db.prepare('DELETE FROM coords WHERE id = ? AND user_id = ?').run(coordId, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到要删除的穿搭日记' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
