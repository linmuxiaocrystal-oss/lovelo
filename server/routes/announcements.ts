import { Router } from 'express';
import { z } from 'zod';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import type { Db } from '../db.js';

export interface AnnouncementRow {
  id: number;
  title: string;
  content: string;
  tag: string;
  is_active: number;
  revision: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  creator_nickname?: string | null;
  read_count?: number;
}

const VALID_TAGS = ['版本更新', '公告通知', '活动福利'] as const;

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1, '请填写公告标题').max(80, '标题不能超过 80 字'),
  content: z.string().trim().min(1, '请填写公告正文').max(2000, '正文不能超过 2000 字'),
  tag: z.enum(VALID_TAGS).optional().default('公告通知'),
});

const patchAnnouncementSchema = z
  .object({
    title: z.string().trim().min(1, '标题不能为空').max(80, '标题不能超过 80 字').optional(),
    content: z.string().trim().min(1, '正文不能为空').max(2000, '正文不能超过 2000 字').optional(),
    tag: z.enum(VALID_TAGS).optional(),
    is_active: z.boolean().optional(),
    repush: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.content !== undefined ||
      v.tag !== undefined ||
      v.is_active !== undefined ||
      v.repush === true,
    { message: '请提供要更新的内容' },
  );

const ADMIN_SELECT_SQL = `
  SELECT
    a.id, a.title, a.content, a.tag, a.is_active, a.revision,
    a.created_by, a.created_at, a.updated_at,
    u.nickname AS creator_nickname,
    (
      SELECT COUNT(*) FROM announcement_reads r
      WHERE r.announcement_id = a.id AND r.read_revision >= a.revision
    ) AS read_count
  FROM announcements a
  LEFT JOIN users u ON u.id = a.created_by
`;

function formatAnnouncement(row: AnnouncementRow) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tag: row.tag,
    is_active: Number(row.is_active) === 1,
    revision: Number(row.revision) || 1,
    created_by: row.created_by,
    creator_nickname: row.creator_nickname ?? null,
    read_count: Number(row.read_count ?? 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createAnnouncementsRouter(db: Db): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = makeAuthMiddleware(db);

  // User: fetch unread active announcements (or announcements repushed since last read)
  router.get('/announcements/unread', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT a.id, a.title, a.content, a.tag, a.is_active, a.revision,
                a.created_by, a.created_at, a.updated_at
         FROM announcements a
         LEFT JOIN announcement_reads r
           ON r.announcement_id = a.id AND r.user_id = ?
         WHERE a.is_active = 1
           AND (r.read_revision IS NULL OR r.read_revision < a.revision)
         ORDER BY a.id DESC`,
      )
      .all(req.user!.id) as unknown as AnnouncementRow[];

    res.json({ announcements: rows.map(formatAnnouncement) });
  });

  // User: mark announcement as read at its current revision
  router.post('/announcements/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的公告 ID' });
      return;
    }

    const row = db
      .prepare('SELECT id, revision FROM announcements WHERE id = ?')
      .get(id) as unknown as { id: number; revision: number } | undefined;

    if (!row) {
      res.status(404).json({ error: '公告不存在' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO announcement_reads (announcement_id, user_id, read_revision, read_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(announcement_id, user_id)
       DO UPDATE SET read_revision = excluded.read_revision, read_at = excluded.read_at`,
    ).run(id, req.user!.id, Number(row.revision) || 1, now);

    res.json({ ok: true });
  });

  // Admin: list all announcements with read counts
  router.get('/admin/announcements', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(`${ADMIN_SELECT_SQL} ORDER BY a.id DESC`)
      .all() as unknown as AnnouncementRow[];
    res.json({ announcements: rows.map(formatAnnouncement) });
  });

  // Admin: create & publish announcement immediately
  router.post('/admin/announcements', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = createAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '公告参数有误' });
      return;
    }

    const { title, content, tag } = parsed.data;
    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO announcements (title, content, tag, is_active, revision, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 1, 1, ?, ?, ?)`,
      )
      .run(title, content, tag, req.user!.id, now, now);

    const created = db
      .prepare(`${ADMIN_SELECT_SQL} WHERE a.id = ?`)
      .get(Number(info.lastInsertRowid)) as unknown as AnnouncementRow;

    res.status(201).json({ announcement: formatAnnouncement(created) });
  });

  // Admin: update / toggle active / repush announcement
  router.patch('/admin/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的公告 ID' });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM announcements WHERE id = ?')
      .get(id) as unknown as AnnouncementRow | undefined;

    if (!existing) {
      res.status(404).json({ error: '公告不存在' });
      return;
    }

    const parsed = patchAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '参数有误' });
      return;
    }

    const d = parsed.data;
    const nextTitle = d.title ?? existing.title;
    const nextContent = d.content ?? existing.content;
    const nextTag = d.tag ?? existing.tag;
    const nextActive = d.repush
      ? 1
      : d.is_active !== undefined
        ? d.is_active
          ? 1
          : 0
        : existing.is_active;
    const nextRevision = d.repush ? Number(existing.revision) + 1 : Number(existing.revision);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE announcements
       SET title = ?, content = ?, tag = ?, is_active = ?, revision = ?, updated_at = ?
       WHERE id = ?`,
    ).run(nextTitle, nextContent, nextTag, nextActive, nextRevision, now, id);

    const updated = db
      .prepare(`${ADMIN_SELECT_SQL} WHERE a.id = ?`)
      .get(id) as unknown as AnnouncementRow;

    res.json({ announcement: formatAnnouncement(updated) });
  });

  // Admin: delete announcement
  router.delete('/admin/announcements/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的公告 ID' });
      return;
    }

    const result = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: '公告不存在' });
      return;
    }

    res.json({ ok: true });
  });

  return router;
}
