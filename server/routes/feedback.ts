import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';

export interface FeedbackRow {
  id: number;
  user_id: number;
  category: string;
  content: string;
  contact: string;
  status: string;
  admin_reply: string;
  replied_by: number | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
  author_username: string;
  author_nickname: string;
  author_avatar_url: string;
  author_friend_code: string;
  replied_by_nickname: string | null;
}

const createFeedbackSchema = z.object({
  category: z.enum(['suggestion', 'bug', 'catalog', 'other']).optional().default('suggestion'),
  content: z
    .string()
    .trim()
    .min(2, '请填写至少 2 个字的留言内容')
    .max(2000, '留言内容不能超过 2000 字'),
  contact: z.string().trim().max(120, '联系方式不能超过 120 字').optional().default(''),
});

const patchFeedbackSchema = z
  .object({
    status: z.enum(['unread', 'read', 'replied']).optional(),
    adminReply: z.string().trim().max(2000, '回复内容不能超过 2000 字').optional(),
  })
  .refine((v) => v.status !== undefined || v.adminReply !== undefined, {
    message: '请提供要更新的状态或回复内容',
  });

const SELECT_FEEDBACK_SQL = `
  SELECT
    f.id,
    f.user_id,
    f.category,
    f.content,
    f.contact,
    f.status,
    f.admin_reply,
    f.replied_by,
    f.replied_at,
    f.created_at,
    f.updated_at,
    u.username AS author_username,
    u.nickname AS author_nickname,
    u.avatar_url AS author_avatar_url,
    u.friend_code AS author_friend_code,
    r.nickname AS replied_by_nickname
  FROM feedback_messages f
  JOIN users u ON u.id = f.user_id
  LEFT JOIN users r ON r.id = f.replied_by
`;

function getUnreadCount(db: DatabaseSync): number {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM feedback_messages WHERE status = 'unread'")
    .get() as unknown as { cnt: number };
  return row?.cnt ?? 0;
}

function getFeedbackById(db: DatabaseSync, id: number): FeedbackRow | undefined {
  return db
    .prepare(`${SELECT_FEEDBACK_SQL} WHERE f.id = ?`)
    .get(id) as unknown as FeedbackRow | undefined;
}

export function createFeedbackRouter(db: DatabaseSync): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = makeAuthMiddleware(db);

  router.get('/feedback/unread-count', requireAuth, (req: AuthedRequest, res) => {
    const unreadCount = req.user!.role === 'admin' ? getUnreadCount(db) : 0;
    res.json({ unreadCount });
  });

  router.get('/feedback', requireAuth, (req: AuthedRequest, res) => {
    const isAdmin = req.user!.role === 'admin';
    if (isAdmin) {
      const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
      const validStatuses = new Set(['unread', 'read', 'replied']);
      const rows = validStatuses.has(statusParam)
        ? (db
            .prepare(`${SELECT_FEEDBACK_SQL} WHERE f.status = ? ORDER BY f.id DESC`)
            .all(statusParam) as unknown as FeedbackRow[])
        : (db
            .prepare(
              `${SELECT_FEEDBACK_SQL}
               ORDER BY CASE WHEN f.status = 'unread' THEN 0 WHEN f.status = 'read' THEN 1 ELSE 2 END, f.id DESC`
            )
            .all() as unknown as FeedbackRow[]);
      res.json({ messages: rows, unreadCount: getUnreadCount(db) });
      return;
    }

    const rows = db
      .prepare(`${SELECT_FEEDBACK_SQL} WHERE f.user_id = ? ORDER BY f.id DESC`)
      .all(req.user!.id) as unknown as FeedbackRow[];
    res.json({ messages: rows, unreadCount: 0 });
  });

  router.post('/feedback', requireAuth, (req: AuthedRequest, res) => {
    const parsed = createFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '留言格式不正确' });
      return;
    }

    const { category, content, contact } = parsed.data;
    const info = db
      .prepare(
        `INSERT INTO feedback_messages (user_id, category, content, contact, status)
         VALUES (?, ?, ?, ?, 'unread')`
      )
      .run(req.user!.id, category, content, contact);

    const created = getFeedbackById(db, Number(info.lastInsertRowid));
    res.status(201).json({ message: created });
  });

  router.patch('/feedback/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的留言 ID' });
      return;
    }

    const existing = db
      .prepare('SELECT id, status, admin_reply, replied_by, replied_at FROM feedback_messages WHERE id = ?')
      .get(id) as unknown as
      | { id: number; status: string; admin_reply: string; replied_by: number | null; replied_at: string | null }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: '留言不存在' });
      return;
    }

    const parsed = patchFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '参数不正确' });
      return;
    }

    const { status, adminReply } = parsed.data;
    let nextStatus = status ?? existing.status;
    let nextReply = existing.admin_reply;
    let nextRepliedBy = existing.replied_by;
    let nextRepliedAt = existing.replied_at;

    if (adminReply !== undefined) {
      nextReply = adminReply;
      if (adminReply.length > 0) {
        nextStatus = status ?? 'replied';
        nextRepliedBy = req.user!.id;
        nextRepliedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
      } else {
        nextRepliedBy = null;
        nextRepliedAt = null;
        if (status === undefined && existing.status === 'replied') {
          nextStatus = 'read';
        }
      }
    }

    db.prepare(
      `UPDATE feedback_messages
       SET status = ?, admin_reply = ?, replied_by = ?, replied_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, nextReply, nextRepliedBy, nextRepliedAt, id);

    const updated = getFeedbackById(db, id);
    res.json({ message: updated, unreadCount: getUnreadCount(db) });
  });

  router.delete('/feedback/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的留言 ID' });
      return;
    }

    const existing = db
      .prepare('SELECT id, user_id FROM feedback_messages WHERE id = ?')
      .get(id) as unknown as { id: number; user_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: '留言不存在' });
      return;
    }

    if (req.user!.role !== 'admin' && existing.user_id !== req.user!.id) {
      res.status(403).json({ error: '无权删除他人留言' });
      return;
    }

    db.prepare('DELETE FROM feedback_messages WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  return router;
}
