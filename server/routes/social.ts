import express from 'express';
import { z } from 'zod';
import {
  areFriends,
  formatUserPublic,
  makeAuthMiddleware,
  type AuthedRequest,
  type UserRow,
  type WardrobeItemRow,
} from '../auth.js';
import type { Db } from '../db.js';
import { queryUserCoords } from './coords.js';
import { createSocialNotification } from './guestbook.js';
import { getSingleEnrichedItem, queryEnrichedItems } from './items.js';

const commentSchema = z.object({
  content: z.string().trim().min(1, '评论内容不能为空').max(300, '评论最多 300 字'),
  parent_id: z.number().int().positive().nullable().optional(),
  reply_to_user_id: z.number().int().positive().nullable().optional(),
});

export function createSocialRouter(db: Db) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = makeAuthMiddleware(db);

  router.get('/friends', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;

    const acceptedRows = db
      .prepare(
        `SELECT f.id AS friendship_id, u.*,
                (SELECT COUNT(*) FROM wardrobe_items w WHERE w.user_id = u.id AND w.is_private = 0) AS public_item_count,
                (SELECT COUNT(*) FROM guestbook_messages gm
                 WHERE gm.owner_id = u.id AND gm.parent_id IS NULL
                   AND (gm.is_private = 0 OR gm.author_id = ?)) AS guestbook_count
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
         ORDER BY u.nickname ASC`,
      )
      .all(me, me, me, me) as unknown as Array<
      UserRow & { friendship_id: number; public_item_count: number; guestbook_count: number }
    >;

    const incomingRows = db
      .prepare(
        `SELECT f.id AS friendship_id, f.created_at AS requested_at, u.*
         FROM friendships f
         JOIN users u ON u.id = f.requester_id
         WHERE f.addressee_id = ? AND f.status = 'pending'
         ORDER BY f.created_at DESC`,
      )
      .all(me) as unknown as Array<UserRow & { friendship_id: number; requested_at: string }>;

    const outgoingRows = db
      .prepare(
        `SELECT f.id AS friendship_id, f.created_at AS requested_at, u.*
         FROM friendships f
         JOIN users u ON u.id = f.addressee_id
         WHERE f.requester_id = ? AND f.status = 'pending'
         ORDER BY f.created_at DESC`,
      )
      .all(me) as unknown as Array<UserRow & { friendship_id: number; requested_at: string }>;

    res.json({
      friends: acceptedRows.map((r) => ({
        friendship_id: r.friendship_id,
        public_item_count: Number(r.public_item_count) || 0,
        guestbook_count: Number(r.guestbook_count) || 0,
        user: formatUserPublic(r),
      })),
      incomingRequests: incomingRows.map((r) => ({
        friendship_id: r.friendship_id,
        requested_at: r.requested_at,
        user: formatUserPublic(r),
      })),
      outgoingRequests: outgoingRows.map((r) => ({
        friendship_id: r.friendship_id,
        requested_at: r.requested_at,
        user: formatUserPublic(r),
      })),
    });
  });

  router.post('/friends/request', requireAuth, (req: AuthedRequest, res) => {
    const query = String(req.body?.query || '').trim();
    if (!query) {
      res.status(400).json({ error: '请输入好友码（如 LO-1002）或对方用户名' });
      return;
    }

    const target = db
      .prepare(
        `SELECT * FROM users
         WHERE UPPER(friend_code) = UPPER(?) OR LOWER(username) = LOWER(?)`,
      )
      .get(query, query) as UserRow | undefined;

    if (!target) {
      res.status(404).json({ error: '没有找到这位用户，请确认好友码或用户名是否正确' });
      return;
    }

    if (target.id === req.user!.id) {
      res.status(400).json({ error: '不能添加自己为亲友哦' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT * FROM friendships
         WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
      )
      .get(req.user!.id, target.id, target.id, req.user!.id) as
      | { id: number; requester_id: number; addressee_id: number; status: string }
      | undefined;

    if (existing) {
      if (existing.status === 'accepted') {
        res.status(409).json({ error: '你们已经是互关亲友啦' });
        return;
      }
      if (existing.status === 'pending') {
        if (existing.addressee_id === req.user!.id) {
          db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(existing.id);
          res.json({ status: 'accepted', message: `已自动同意 ${target.nickname} 的亲友申请！` });
          return;
        }
        res.status(409).json({ error: '已经发送过亲友申请，等待对方通过中' });
        return;
      }
      // Previously declined -> allow re-request
      db.prepare(
        `UPDATE friendships
         SET requester_id = ?, addressee_id = ?, status = 'pending', created_at = ?
         WHERE id = ?`,
      ).run(req.user!.id, target.id, new Date().toISOString(), existing.id);
      res.status(201).json({ status: 'pending', message: `已向 ${target.nickname} 重新发送亲友申请` });
      return;
    }

    db.prepare(
      `INSERT INTO friendships (requester_id, addressee_id, status, created_at)
       VALUES (?, ?, 'pending', ?)`,
    ).run(req.user!.id, target.id, new Date().toISOString());

    res.status(201).json({ status: 'pending', message: `已向 ${target.nickname} 发送亲友申请！` });
  });

  router.post('/friends/:id/respond', requireAuth, (req: AuthedRequest, res) => {
    const friendshipId = Number(req.params.id);
    const action = req.body?.action;
    if (action !== 'accept' && action !== 'decline') {
      res.status(400).json({ error: '无效的操作类型' });
      return;
    }

    const row = db
      .prepare("SELECT * FROM friendships WHERE id = ? AND addressee_id = ? AND status = 'pending'")
      .get(friendshipId, req.user!.id);

    if (!row) {
      res.status(404).json({ error: '未找到待处理的亲友申请' });
      return;
    }

    const nextStatus = action === 'accept' ? 'accepted' : 'declined';
    db.prepare('UPDATE friendships SET status = ? WHERE id = ?').run(nextStatus, friendshipId);
    res.json({ ok: true, status: nextStatus });
  });

  router.delete('/friends/:id', requireAuth, (req: AuthedRequest, res) => {
    const friendshipId = Number(req.params.id);
    const result = db
      .prepare('DELETE FROM friendships WHERE id = ? AND (requester_id = ? OR addressee_id = ?)')
      .run(friendshipId, req.user!.id, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到该亲友关系' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/friends/:userId/wardrobe', requireAuth, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的好友编号' });
      return;
    }

    if (!areFriends(db, req.user!.id, targetId)) {
      res.status(403).json({ error: '互加亲友后才可以逛对方的衣橱哦' });
      return;
    }

    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as UserRow | undefined;
    if (!owner) {
      res.status(404).json({ error: '用户不存在' });
      return;
    }

    const items = queryEnrichedItems(db, owner, req.user!.id, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    const coords = queryUserCoords(db, owner.id, req.user!.id);

    res.json({
      owner: formatUserPublic(owner),
      items,
      coords,
    });
  });

  router.post('/items/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const result = getSingleEnrichedItem(db, itemId, req.user!.id);
    if (!result) {
      res.status(404).json({ error: '未找到该单品或暂无权限互动' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM item_likes WHERE item_id = ? AND user_id = ?')
      .get(itemId, req.user!.id);

    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM item_likes WHERE item_id = ? AND user_id = ?').run(itemId, req.user!.id);
      liked = false;
    } else {
      db.prepare('INSERT INTO item_likes (item_id, user_id, created_at) VALUES (?, ?, ?)').run(
        itemId,
        req.user!.id,
        new Date().toISOString(),
      );
      liked = true;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM item_likes WHERE item_id = ?')
      .get(itemId) as { cnt: number };

    res.json({ liked, like_count: Number(countRow.cnt) || 0 });
  });

  router.get('/items/:id/comments', optionalAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const result = getSingleEnrichedItem(db, itemId, req.user?.id);
    if (!result) {
      res.status(404).json({ error: '未找到该单品或暂无权限查看' });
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
    res.json({ comments });
  });

  router.post('/items/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const me = req.user!.id;
    const itemId = Number(req.params.id);
    const result = getSingleEnrichedItem(db, itemId, me);
    if (!result) {
      res.status(404).json({ error: '未找到该单品或暂无权限评论' });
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
        .prepare('SELECT id, user_id, parent_id FROM item_comments WHERE id = ? AND item_id = ?')
        .get(parent_id, itemId) as { id: number; user_id: number; parent_id: number | null } | undefined;

      if (!target) {
        res.status(404).json({ error: '未找到要回复的评论' });
        return;
      }

      effectiveParentId = target.parent_id ?? target.id;
      if (target.parent_id !== null) {
        const rootRow = db
          .prepare('SELECT user_id FROM item_comments WHERE id = ? AND item_id = ?')
          .get(target.parent_id, itemId) as { user_id: number } | undefined;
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
        `INSERT INTO item_comments (item_id, user_id, parent_id, reply_to_user_id, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(itemId, me, effectiveParentId, effectiveReplyToUserId, content, now);

    const newCommentId = Number(insertRes.lastInsertRowid);

    if (effectiveParentId === null) {
      if (me !== result.owner.id) {
        createSocialNotification(db, {
          recipientId: result.owner.id,
          actorId: me,
          kind: 'item_comment',
          targetOwnerId: result.owner.id,
          itemId,
          itemCommentId: newCommentId,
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
          kind: 'item_comment_reply',
          targetOwnerId: result.owner.id,
          itemId,
          itemCommentId: newCommentId,
          isPrivate: false,
          preview: content,
          createdAt: now,
        });
      }
    }

    const comment = db
      .prepare(
        `SELECT c.id, c.item_id, c.user_id, c.parent_id, c.reply_to_user_id, c.content, c.created_at,
                u.nickname AS author_nickname, u.avatar_url AS author_avatar,
                ru.nickname AS reply_to_nickname
         FROM item_comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN users ru ON ru.id = c.reply_to_user_id
         WHERE c.id = ?`,
      )
      .get(newCommentId);

    res.status(201).json({ comment });
  });

  router.delete('/items/:id/comments/:commentId', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const commentId = Number(req.params.commentId);

    const comment = db
      .prepare(
        `SELECT c.id, c.user_id, w.user_id AS item_owner_id
         FROM item_comments c
         JOIN wardrobe_items w ON w.id = c.item_id
         WHERE c.id = ? AND c.item_id = ?`,
      )
      .get(commentId, itemId) as { id: number; user_id: number; item_owner_id: number } | undefined;

    if (!comment) {
      res.status(404).json({ error: '未找到该评论' });
      return;
    }

    if (comment.user_id !== req.user!.id && comment.item_owner_id !== req.user!.id) {
      res.status(403).json({ error: '仅评论作者或衣橱主人可删除评论' });
      return;
    }

    db.prepare('DELETE FROM item_comments WHERE id = ?').run(commentId);
    res.json({ ok: true });
  });

  router.post('/items/:id/copy-to-wishlist', requireAuth, (req: AuthedRequest, res) => {
    const itemId = Number(req.params.id);
    const result = getSingleEnrichedItem(db, itemId, req.user!.id);
    if (!result) {
      res.status(404).json({ error: '未找到该单品或暂无权限抄作业' });
      return;
    }

    const sourceRow = db
      .prepare('SELECT * FROM wardrobe_items WHERE id = ?')
      .get(itemId) as unknown as WardrobeItemRow;

    const now = new Date().toISOString();
    const copiedPrice = result.item.price_hidden ? null : result.item.total_price;
    const insertRes = db
      .prepare(
        `INSERT INTO wardrobe_items (
          user_id, name, brand, category, status, color, size, style_tag, channel,
          deposit_price, balance_price, total_price, balance_due_date, purchase_date, expected_ship_date,
          images_json, notes, is_private, is_demo, source_item_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'wishlist', ?, ?, ?, '', NULL, NULL, ?, '', '', '', ?, ?, 0, 0, ?, ?, ?)`,
      )
      .run(
        req.user!.id,
        sourceRow.name,
        sourceRow.brand,
        sourceRow.category,
        sourceRow.color,
        sourceRow.size,
        sourceRow.style_tag,
        copiedPrice,
        sourceRow.images_json,
        `种草自 ${result.owner.nickname}`,
        itemId,
        now,
        now,
      );

    const created = getSingleEnrichedItem(db, Number(insertRes.lastInsertRowid), req.user!.id);
    res.status(201).json({ item: created?.item });
  });

  router.get('/public/share/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const owner = db
      .prepare('SELECT * FROM users WHERE LOWER(share_slug) = ? AND public_share_enabled = 1')
      .get(slug) as UserRow | undefined;

    if (!owner) {
      res.status(404).json({ error: '该公开衣橱不存在或主人已关闭公开分享' });
      return;
    }

    const items = queryEnrichedItems(db, owner, undefined, {});
    const coords = queryUserCoords(db, owner.id, undefined);

    res.json({
      owner: formatUserPublic(owner),
      items,
      coords,
    });
  });

  return router;
}
