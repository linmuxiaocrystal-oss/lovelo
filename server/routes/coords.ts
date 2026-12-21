import express from 'express';
import { z } from 'zod';
import {
  areFriends,
  formatUserPublic,
  makeAuthMiddleware,
  type AuthedRequest,
  type UserRow,
} from '../auth.js';
import { safeJsonParseArray, type Db } from '../db.js';
import { createSocialNotification } from './guestbook.js';

const commentSchema = z.object({
  content: z.string().trim().min(1, '评论内容不能为空').max(300, '评论最多 300 字'),
  parent_id: z.number().int().positive().nullable().optional(),
  reply_to_user_id: z.number().int().positive().nullable().optional(),
});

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
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  created_at: string;
}

interface CoordRowWithCounts {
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
  like_count: number;
  comment_count: number;
}

function hydrateCoord(
  db: Db,
  row: CoordRowWithCounts,
  isOwner: boolean,
  viewerUserId: number | undefined,
): FormattedCoord {
  const linked = db
    .prepare(
      `SELECT w.id, w.name, w.brand, w.category, w.images_json, w.is_private
       FROM coord_items ci
       JOIN wardrobe_items w ON w.id = ci.item_id
       WHERE ci.coord_id = ?`,
    )
    .all(row.id) as Array<{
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

  const likedByMe = viewerUserId
    ? Boolean(db.prepare('SELECT 1 FROM coord_likes WHERE coord_id = ? AND user_id = ?').get(row.id, viewerUserId))
    : false;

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
    like_count: Number(row.like_count) || 0,
    comment_count: Number(row.comment_count) || 0,
    liked_by_me: likedByMe,
    created_at: row.created_at,
  };
}

export function queryUserCoords(
  db: Db,
  ownerId: number,
  viewerUserId: number | undefined,
): FormattedCoord[] {
  const isOwner = viewerUserId === ownerId;
  const rows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM coord_likes cl WHERE cl.coord_id = c.id) AS like_count,
              (SELECT COUNT(*) FROM coord_comments cc WHERE cc.coord_id = c.id) AS comment_count
       FROM coords c
       WHERE c.user_id = ? ${isOwner ? '' : 'AND c.is_private = 0'}
       ORDER BY c.worn_date DESC, c.id DESC`,
    )
    .all(ownerId) as unknown as CoordRowWithCounts[];

  return rows.map((row) => hydrateCoord(db, row, isOwner, viewerUserId));
}

export function getSingleEnrichedCoord(
  db: Db,
  coordId: number,
  viewerUserId: number | undefined,
): { coord: FormattedCoord; owner: UserRow } | null {
  const row = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM coord_likes cl WHERE cl.coord_id = c.id) AS like_count,
              (SELECT COUNT(*) FROM coord_comments cc WHERE cc.coord_id = c.id) AS comment_count
       FROM coords c
       WHERE c.id = ?`,
    )
    .get(coordId) as unknown as CoordRowWithCounts | undefined;

  if (!row) return null;
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) as UserRow | undefined;
  if (!owner) return null;

  const isOwner = viewerUserId === owner.id;
  if (!isOwner && Number(row.is_private) === 1) {
    return null;
  }

  const canViewFriend = viewerUserId ? areFriends(db, viewerUserId, owner.id) : false;
  const canViewPublic = Boolean(owner.public_share_enabled);
  if (!isOwner && !canViewFriend && !canViewPublic) {
    return null;
  }

  return {
    coord: hydrateCoord(db, row, isOwner, viewerUserId),
    owner,
  };
}

function queryCoordComments(db: Db, coordId: number) {
  return db
    .prepare(
      `SELECT c.id, c.coord_id, c.user_id, c.parent_id, c.reply_to_user_id, c.content, c.created_at,
              u.nickname AS author_nickname, u.avatar_url AS author_avatar,
              ru.nickname AS reply_to_nickname
       FROM coord_comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN users ru ON ru.id = c.reply_to_user_id
       WHERE c.coord_id = ?
       ORDER BY c.created_at ASC, c.id ASC`,
    )
    .all(coordId);
}

function filterOwnedItemIds(db: Db, userId: number, candidateIds: number[]): number[] {
  const unique = Array.from(new Set(candidateIds));
  if (unique.length === 0) return [];
  const checkStmt = db.prepare('SELECT id FROM wardrobe_items WHERE id = ? AND user_id = ?');
  return unique.filter((id) => Boolean(checkStmt.get(id, userId)));
}

export function createCoordsRouter(db: Db) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = makeAuthMiddleware(db);

  router.get('/coords', requireAuth, (req: AuthedRequest, res) => {
    const coords = queryUserCoords(db, req.user!.id, req.user!.id);
    res.json({ coords });
  });

  router.get('/coords/:id', optionalAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    if (!Number.isInteger(coordId) || coordId <= 0) {
      res.status(400).json({ error: '无效的穿搭编号' });
      return;
    }

    const result = getSingleEnrichedCoord(db, coordId, req.user?.id);
    if (!result) {
      res.status(404).json({ error: '未找到该穿搭日记或没有访问权限' });
      return;
    }

    res.json({
      coord: result.coord,
      owner: formatUserPublic(result.owner),
      comments: queryCoordComments(db, coordId),
    });
  });

  router.post('/coords/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    if (!Number.isInteger(coordId) || coordId <= 0) {
      res.status(400).json({ error: '无效的穿搭编号' });
      return;
    }

    const result = getSingleEnrichedCoord(db, coordId, req.user!.id);
    if (!result) {
      res.status(404).json({ error: '未找到该穿搭日记或暂无权限互动' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM coord_likes WHERE coord_id = ? AND user_id = ?')
      .get(coordId, req.user!.id);

    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM coord_likes WHERE coord_id = ? AND user_id = ?').run(coordId, req.user!.id);
      liked = false;
    } else {
      db.prepare('INSERT INTO coord_likes (coord_id, user_id, created_at) VALUES (?, ?, ?)').run(
        coordId,
        req.user!.id,
        new Date().toISOString(),
      );
      liked = true;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM coord_likes WHERE coord_id = ?')
      .get(coordId) as { cnt: number };

    res.json({ liked, like_count: Number(countRow.cnt) || 0 });
  });

  router.get('/coords/:id/comments', optionalAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    if (!Number.isInteger(coordId) || coordId <= 0) {
      res.status(400).json({ error: '无效的穿搭编号' });
      return;
    }

    const result = getSingleEnrichedCoord(db, coordId, req.user?.id);
    if (!result) {
      res.status(404).json({ error: '未找到该穿搭日记或暂无权限查看' });
      return;
    }

    res.json({ comments: queryCoordComments(db, coordId) });
  });

  router.post('/coords/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const coordId = Number(req.params.id);
    if (!Number.isInteger(coordId) || coordId <= 0) {
      res.status(400).json({ error: '无效的穿搭编号' });
      return;
    }

    const result = getSingleEnrichedCoord(db, coordId, me);
    if (!result) {
      res.status(404).json({ error: '未找到该穿搭日记或暂无权限评论' });
      return;
    }

    const parsed = commentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '评论格式有误' });
      return;
    }

    const { content, parent_id, reply_to_user_id } = parsed.data;
    let effectiveParentId: number | null = null;
    let effectiveReplyToUserId: number | null = null;
    let rootAuthorId: number | null = null;

    if (parent_id) {
      const target = db
        .prepare('SELECT id, user_id, parent_id FROM coord_comments WHERE id = ? AND coord_id = ?')
        .get(parent_id, coordId) as { id: number; user_id: number; parent_id: number | null } | undefined;

      if (!target) {
        res.status(404).json({ error: '未找到要回复的评论' });
        return;
      }

      effectiveParentId = target.parent_id ?? target.id;
      if (target.parent_id !== null) {
        const rootRow = db
          .prepare('SELECT user_id FROM coord_comments WHERE id = ? AND coord_id = ?')
          .get(target.parent_id, coordId) as { user_id: number } | undefined;
        rootAuthorId = rootRow?.user_id ?? null;
      } else {
        rootAuthorId = target.user_id;
      }

      const candidateReplyTo = reply_to_user_id ?? target.user_id;
      if (Number.isInteger(candidateReplyTo) && candidateReplyTo > 0) {
        const exists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(candidateReplyTo);
        effectiveReplyToUserId = exists ? candidateReplyTo : target.user_id;
      } else {
        effectiveReplyToUserId = target.user_id;
      }
    }

    const now = new Date().toISOString();
    const insertRes = db
      .prepare(
        `INSERT INTO coord_comments (coord_id, user_id, parent_id, reply_to_user_id, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(coordId, me, effectiveParentId, effectiveReplyToUserId, content, now);

    const newCommentId = Number(insertRes.lastInsertRowid);

    if (effectiveParentId === null) {
      if (me !== result.owner.id) {
        createSocialNotification(db, {
          recipientId: result.owner.id,
          actorId: me,
          kind: 'coord_comment',
          targetOwnerId: result.owner.id,
          coordId,
          coordCommentId: newCommentId,
          isPrivate: false,
          preview: content,
          createdAt: now,
        });
      }
    } else {
      const seen = new Set<number>();
      for (const recipientId of [effectiveReplyToUserId, rootAuthorId, result.owner.id]) {
        if (!recipientId || recipientId === me || seen.has(recipientId)) continue;
        seen.add(recipientId);
        createSocialNotification(db, {
          recipientId,
          actorId: me,
          kind: 'coord_comment_reply',
          targetOwnerId: result.owner.id,
          coordId,
          coordCommentId: newCommentId,
          isPrivate: false,
          preview: content,
          createdAt: now,
        });
      }
    }

    const comment = db
      .prepare(
        `SELECT c.id, c.coord_id, c.user_id, c.parent_id, c.reply_to_user_id, c.content, c.created_at,
                u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                ru.nickname AS reply_to_nickname
         FROM coord_comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN users ru ON ru.id = c.reply_to_user_id
         WHERE c.id = ?`,
      )
      .get(newCommentId);

    res.status(201).json({ comment });
  });

  router.delete('/coords/:id/comments/:commentId', requireAuth, (req: AuthedRequest, res) => {
    const coordId = Number(req.params.id);
    const commentId = Number(req.params.commentId);

    const comment = db
      .prepare(
        `SELECT c.id, c.user_id, co.user_id AS coord_owner_id
         FROM coord_comments c
         JOIN coords co ON co.id = c.coord_id
         WHERE c.id = ? AND c.coord_id = ?`,
      )
      .get(commentId, coordId) as { id: number; user_id: number; coord_owner_id: number } | undefined;

    if (!comment) {
      res.status(404).json({ error: '未找到该评论' });
      return;
    }

    if (comment.user_id !== req.user!.id && comment.coord_owner_id !== req.user!.id) {
      res.status(403).json({ error: '仅评论作者或穿搭主人可删除评论' });
      return;
    }

    db.prepare('DELETE FROM coord_comments WHERE id = ?').run(commentId);
    res.json({ ok: true });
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
