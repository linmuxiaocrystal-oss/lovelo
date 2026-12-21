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

export type SocialNotificationKind =
  | 'guestbook_new'
  | 'guestbook_reply'
  | 'item_comment'
  | 'item_comment_reply'
  | 'coord_comment'
  | 'coord_comment_reply';

export interface CreateSocialNotificationParams {
  recipientId: number;
  actorId: number;
  kind: SocialNotificationKind;
  targetOwnerId: number;
  guestbookId?: number | null;
  guestbookRootId?: number | null;
  itemId?: number | null;
  itemCommentId?: number | null;
  coordId?: number | null;
  coordCommentId?: number | null;
  isPrivate?: boolean;
  preview: string;
  createdAt?: string;
}

export function createSocialNotification(db: Db, params: CreateSocialNotificationParams): void {
  if (!Number.isInteger(params.recipientId) || params.recipientId <= 0) return;
  if (params.recipientId === params.actorId) return;
  const preview = params.preview.trim().replace(/\s+/g, ' ').slice(0, 120);
  const createdAt = params.createdAt || new Date().toISOString();

  db.prepare(
    `INSERT INTO social_notifications (
      recipient_id, actor_id, kind, target_owner_id,
      guestbook_id, guestbook_root_id, item_id, item_comment_id,
      coord_id, coord_comment_id,
      is_private, preview, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    params.recipientId,
    params.actorId,
    params.kind,
    params.targetOwnerId,
    params.guestbookId ?? null,
    params.guestbookRootId ?? null,
    params.itemId ?? null,
    params.itemCommentId ?? null,
    params.coordId ?? null,
    params.coordCommentId ?? null,
    params.isPrivate ? 1 : 0,
    preview,
    createdAt,
  );
}

const guestbookPostSchema = z.object({
  content: z.string().trim().min(1, '留言内容不能为空').max(500, '留言最多 500 字'),
  is_private: z.boolean().optional(),
  parent_id: z.number().int().positive().nullable().optional(),
  reply_to_user_id: z.number().int().positive().nullable().optional(),
});

interface GuestbookJoinedRow {
  id: number;
  owner_id: number;
  author_id: number;
  parent_id: number | null;
  reply_to_user_id: number | null;
  content: string;
  is_private: number;
  is_pinned: number;
  pinned_at: string | null;
  created_at: string;
  author_nickname: string;
  author_avatar: string;
  reply_to_nickname: string | null;
}

function formatGuestbookRow(row: GuestbookJoinedRow) {
  return {
    id: row.id,
    owner_id: row.owner_id,
    author_id: row.author_id,
    parent_id: row.parent_id,
    reply_to_user_id: row.reply_to_user_id,
    reply_to_nickname: row.reply_to_nickname ?? null,
    content: row.content,
    is_private: Boolean(row.is_private),
    is_pinned: Boolean(row.is_pinned),
    pinned_at: row.pinned_at,
    created_at: row.created_at,
    author_nickname: row.author_nickname,
    author_avatar: row.author_avatar,
  };
}

function getUnreadMessagesCount(db: Db, userId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS cnt FROM social_notifications WHERE recipient_id = ? AND is_read = 0')
    .get(userId) as { cnt: number } | undefined;
  return Number(row?.cnt) || 0;
}

function getPendingRequestsCount(db: Db, userId: number): number {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM friendships WHERE addressee_id = ? AND status = 'pending'")
    .get(userId) as { cnt: number } | undefined;
  return Number(row?.cnt) || 0;
}

export function createGuestbookRouter(db: Db) {
  const router = express.Router();
  const { requireAuth } = makeAuthMiddleware(db);

  router.get('/friends/:userId/guestbook', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const ownerId = Number(req.params.userId);
    if (!Number.isInteger(ownerId) || ownerId <= 0) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId) as UserRow | undefined;
    if (!owner) {
      res.status(404).json({ error: '用户不存在' });
      return;
    }

    if (ownerId !== me && !areFriends(db, me, ownerId)) {
      res.status(403).json({ error: '互加亲友后才可以查看对方留言板哦' });
      return;
    }

    const rootRows = db
      .prepare(
        `SELECT m.id, m.owner_id, m.author_id, m.parent_id, m.reply_to_user_id,
                m.content, m.is_private, m.is_pinned, m.pinned_at, m.created_at,
                u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                ru.nickname AS reply_to_nickname
         FROM guestbook_messages m
         JOIN users u ON u.id = m.author_id
         LEFT JOIN users ru ON ru.id = m.reply_to_user_id
         WHERE m.owner_id = ?
           AND m.parent_id IS NULL
           AND (m.is_private = 0 OR m.owner_id = ? OR m.author_id = ?)
         ORDER BY m.is_pinned DESC, COALESCE(m.pinned_at, '') DESC, m.created_at DESC, m.id DESC`,
      )
      .all(ownerId, me, me) as unknown as GuestbookJoinedRow[];

    const repliesByRoot = new Map<number, ReturnType<typeof formatGuestbookRow>[]>();
    if (rootRows.length > 0) {
      const rootIds = rootRows.map((r) => r.id);
      const placeholders = rootIds.map(() => '?').join(',');
      const replyRows = db
        .prepare(
          `SELECT m.id, m.owner_id, m.author_id, m.parent_id, m.reply_to_user_id,
                  m.content, m.is_private, m.is_pinned, m.pinned_at, m.created_at,
                  u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                  ru.nickname AS reply_to_nickname
           FROM guestbook_messages m
           JOIN users u ON u.id = m.author_id
           LEFT JOIN users ru ON ru.id = m.reply_to_user_id
           WHERE m.parent_id IN (${placeholders})
           ORDER BY m.created_at ASC, m.id ASC`,
        )
        .all(...rootIds) as unknown as GuestbookJoinedRow[];

      for (const r of replyRows) {
        if (r.parent_id === null) continue;
        const arr = repliesByRoot.get(r.parent_id) || [];
        arr.push(formatGuestbookRow(r));
        repliesByRoot.set(r.parent_id, arr);
      }
    }

    const messages = rootRows.map((r) => ({
      ...formatGuestbookRow(r),
      replies: repliesByRoot.get(r.id) || [],
    }));

    res.json({
      owner: formatUserPublic(owner),
      messages,
      totalCount: messages.length,
    });
  });

  router.post('/friends/:userId/guestbook', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const ownerId = Number(req.params.userId);
    if (!Number.isInteger(ownerId) || ownerId <= 0) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId) as UserRow | undefined;
    if (!owner) {
      res.status(404).json({ error: '用户不存在' });
      return;
    }

    if (ownerId !== me && !areFriends(db, me, ownerId)) {
      res.status(403).json({ error: '互加亲友后才可以留言哦' });
      return;
    }

    const parsed = guestbookPostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '留言格式有误' });
      return;
    }

    const { content, is_private, parent_id, reply_to_user_id } = parsed.data;
    const now = new Date().toISOString();

    let effectiveParentId: number | null = null;
    let effectiveReplyToUserId: number | null = null;
    let effectiveIsPrivate = 0;
    let rootRow: { id: number; author_id: number; is_private: number } | null = null;

    if (parent_id) {
      const target = db
        .prepare(
          'SELECT id, owner_id, author_id, parent_id, is_private FROM guestbook_messages WHERE id = ? AND owner_id = ?',
        )
        .get(parent_id, ownerId) as
        | { id: number; owner_id: number; author_id: number; parent_id: number | null; is_private: number }
        | undefined;

      if (!target) {
        res.status(404).json({ error: '未找到要回复的留言' });
        return;
      }

      if (target.parent_id !== null) {
        const fetchedRoot = db
          .prepare('SELECT id, author_id, is_private FROM guestbook_messages WHERE id = ? AND owner_id = ?')
          .get(target.parent_id, ownerId) as
          | { id: number; author_id: number; is_private: number }
          | undefined;
        if (!fetchedRoot) {
          res.status(404).json({ error: '未找到主留言' });
          return;
        }
        rootRow = fetchedRoot;
      } else {
        rootRow = { id: target.id, author_id: target.author_id, is_private: target.is_private };
      }

      if (Number(rootRow.is_private) === 1 && me !== ownerId && me !== rootRow.author_id) {
        res.status(403).json({ error: '无权回复该悄悄话' });
        return;
      }

      effectiveParentId = rootRow.id;
      effectiveIsPrivate = Number(rootRow.is_private) === 1 ? 1 : 0;

      const candidateReplyTo = reply_to_user_id ?? target.author_id;
      if (Number.isInteger(candidateReplyTo) && candidateReplyTo > 0) {
        const exists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(candidateReplyTo);
        effectiveReplyToUserId = exists ? candidateReplyTo : target.author_id;
      } else {
        effectiveReplyToUserId = target.author_id;
      }
    } else {
      effectiveParentId = null;
      effectiveReplyToUserId = null;
      effectiveIsPrivate = me === ownerId ? 0 : is_private ? 1 : 0;
    }

    const insertRes = db
      .prepare(
        `INSERT INTO guestbook_messages (
          owner_id, author_id, parent_id, reply_to_user_id,
          content, is_private, is_pinned, pinned_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
      )
      .run(ownerId, me, effectiveParentId, effectiveReplyToUserId, content, effectiveIsPrivate, now);

    const newId = Number(insertRes.lastInsertRowid);

    if (effectiveParentId === null) {
      if (me !== ownerId) {
        createSocialNotification(db, {
          recipientId: ownerId,
          actorId: me,
          kind: 'guestbook_new',
          targetOwnerId: ownerId,
          guestbookId: newId,
          guestbookRootId: newId,
          isPrivate: Boolean(effectiveIsPrivate),
          preview: content,
          createdAt: now,
        });
      }
    } else if (rootRow) {
      const seen = new Set<number>();
      const candidates = [effectiveReplyToUserId, rootRow.author_id, ownerId];
      for (const recipientId of candidates) {
        if (!recipientId || recipientId === me || seen.has(recipientId)) continue;
        if (effectiveIsPrivate === 1 && recipientId !== ownerId && recipientId !== rootRow.author_id) {
          continue;
        }
        seen.add(recipientId);
        createSocialNotification(db, {
          recipientId,
          actorId: me,
          kind: 'guestbook_reply',
          targetOwnerId: ownerId,
          guestbookId: newId,
          guestbookRootId: rootRow.id,
          isPrivate: Boolean(effectiveIsPrivate),
          preview: content,
          createdAt: now,
        });
      }
    }

    const inserted = db
      .prepare(
        `SELECT m.id, m.owner_id, m.author_id, m.parent_id, m.reply_to_user_id,
                m.content, m.is_private, m.is_pinned, m.pinned_at, m.created_at,
                u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                ru.nickname AS reply_to_nickname
         FROM guestbook_messages m
         JOIN users u ON u.id = m.author_id
         LEFT JOIN users ru ON ru.id = m.reply_to_user_id
         WHERE m.id = ?`,
      )
      .get(newId) as unknown as GuestbookJoinedRow;

    const formatted = formatGuestbookRow(inserted);
    res.status(201).json({
      message: effectiveParentId === null ? { ...formatted, replies: [] } : formatted,
    });
  });

  router.patch('/guestbook/:id/pin', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const messageId = Number(req.params.id);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      res.status(400).json({ error: '无效的留言编号' });
      return;
    }

    const row = db
      .prepare('SELECT id, owner_id, parent_id, is_pinned FROM guestbook_messages WHERE id = ?')
      .get(messageId) as
      | { id: number; owner_id: number; parent_id: number | null; is_pinned: number }
      | undefined;

    if (!row) {
      res.status(404).json({ error: '未找到该留言' });
      return;
    }

    if (row.owner_id !== me) {
      res.status(403).json({ error: '仅留言板主人可以置顶留言' });
      return;
    }

    if (row.parent_id !== null) {
      res.status(400).json({ error: '仅支持置顶主留言' });
      return;
    }

    const nextPinned = typeof req.body?.pinned === 'boolean' ? req.body.pinned : !Boolean(row.is_pinned);
    const pinnedAt = nextPinned ? new Date().toISOString() : null;

    db.prepare('UPDATE guestbook_messages SET is_pinned = ?, pinned_at = ? WHERE id = ?').run(
      nextPinned ? 1 : 0,
      pinnedAt,
      messageId,
    );

    res.json({
      ok: true,
      id: messageId,
      is_pinned: nextPinned,
      pinned_at: pinnedAt,
    });
  });

  router.delete('/guestbook/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const messageId = Number(req.params.id);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      res.status(400).json({ error: '无效的留言编号' });
      return;
    }

    const row = db
      .prepare('SELECT id, owner_id, author_id FROM guestbook_messages WHERE id = ?')
      .get(messageId) as { id: number; owner_id: number; author_id: number } | undefined;

    if (!row) {
      res.status(404).json({ error: '未找到该留言' });
      return;
    }

    if (row.owner_id !== me && row.author_id !== me) {
      res.status(403).json({ error: '仅留言作者或留言板主人可删除留言' });
      return;
    }

    db.prepare('DELETE FROM guestbook_messages WHERE id = ?').run(messageId);
    res.json({ ok: true });
  });

  router.get('/notifications/unread-count', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const unreadMessages = getUnreadMessagesCount(db, me);
    const pendingRequests = getPendingRequestsCount(db, me);
    res.json({
      unreadMessages,
      pendingRequests,
      totalBadge: unreadMessages + pendingRequests,
    });
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 50;

    const rows = db
      .prepare(
        `SELECT n.id, n.recipient_id, n.actor_id, n.kind, n.target_owner_id,
                n.guestbook_id, n.guestbook_root_id, n.item_id, n.item_comment_id,
                n.coord_id, n.coord_comment_id,
                n.is_private, n.preview, n.is_read, n.created_at,
                actor.nickname AS actor_nickname, actor.avatar_url AS actor_avatar,
                owner.nickname AS target_owner_nickname,
                wi.name AS item_name, wi.images_json AS item_images_json,
                co.title AS coord_title, co.photos_json AS coord_photos_json
         FROM social_notifications n
         JOIN users actor ON actor.id = n.actor_id
         JOIN users owner ON owner.id = n.target_owner_id
         LEFT JOIN wardrobe_items wi ON wi.id = n.item_id
         LEFT JOIN coords co ON co.id = n.coord_id
         WHERE n.recipient_id = ?
         ORDER BY n.is_read ASC, n.created_at DESC, n.id DESC
         LIMIT ?`,
      )
      .all(me, limit) as unknown as Array<{
      id: number;
      recipient_id: number;
      actor_id: number;
      kind: SocialNotificationKind;
      target_owner_id: number;
      guestbook_id: number | null;
      guestbook_root_id: number | null;
      item_id: number | null;
      item_comment_id: number | null;
      coord_id: number | null;
      coord_comment_id: number | null;
      is_private: number;
      preview: string;
      is_read: number;
      created_at: string;
      actor_nickname: string;
      actor_avatar: string;
      target_owner_nickname: string;
      item_name: string | null;
      item_images_json: string | null;
      coord_title: string | null;
      coord_photos_json: string | null;
    }>;

    const notifications = rows.map((r) => {
      const images = r.item_images_json ? safeJsonParseArray(r.item_images_json) : [];
      const coordPhotos = r.coord_photos_json ? safeJsonParseArray(r.coord_photos_json) : [];
      return {
        id: r.id,
        recipient_id: r.recipient_id,
        actor_id: r.actor_id,
        actor_nickname: r.actor_nickname,
        actor_avatar: r.actor_avatar,
        kind: r.kind,
        target_owner_id: r.target_owner_id,
        target_owner_nickname: r.target_owner_nickname,
        guestbook_id: r.guestbook_id,
        guestbook_root_id: r.guestbook_root_id,
        item_id: r.item_id,
        item_comment_id: r.item_comment_id,
        item_name: r.item_name ?? null,
        item_thumbnail: images[0] || '',
        coord_id: r.coord_id,
        coord_comment_id: r.coord_comment_id,
        coord_title: r.coord_title ?? null,
        coord_thumbnail: coordPhotos[0] || '',
        is_private: Boolean(r.is_private),
        preview: r.preview,
        is_read: Boolean(r.is_read),
        created_at: r.created_at,
      };
    });

    res.json({
      notifications,
      unreadCount: getUnreadMessagesCount(db, me),
    });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const notifId = Number(req.params.id);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      res.status(400).json({ error: '无效的通知编号' });
      return;
    }

    db.prepare('UPDATE social_notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?').run(notifId, me);
    res.json({
      ok: true,
      unreadCount: getUnreadMessagesCount(db, me),
    });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    db.prepare('UPDATE social_notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0').run(me);
    res.json({
      ok: true,
      unreadCount: 0,
    });
  });

  return router;
}
