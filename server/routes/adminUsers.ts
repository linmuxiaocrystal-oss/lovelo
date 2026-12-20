import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { deleteAllUserSessions, hashPassword, makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import type { Db } from '../db.js';

interface AdminUserQueryRow {
  id: number;
  username: string;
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
  email: string;
  email_verified: number;
  inviter_nickname: string | null;
  created_at: string;
  item_count: number;
  public_item_count: number;
  coord_count: number;
  friend_count: number;
  last_login_at: string | null;
}

const updateUserSchema = z.object({
  role: z.enum(['admin', 'user']).optional(),
  is_disabled: z.boolean().optional(),
  nickname: z.string().trim().min(1, '昵称不能为空').max(24).optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, '新密码至少需要 6 位').max(64, '密码长度过长'),
});

const adjustBowsSchema = z.object({
  delta: z
    .number()
    .int('调整数量必须是整数')
    .refine((n) => n !== 0, '调整数量不能为 0')
    .refine((n) => Math.abs(n) <= 100000, '单次调整数量过大'),
  note: z.string().trim().max(120, '备注不能超过 120 字').optional().default(''),
});

function formatAdminUser(row: AdminUserQueryRow) {
  return {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    avatar_url: row.avatar_url,
    bio: row.bio,
    role: row.role,
    friend_code: row.friend_code,
    share_slug: row.share_slug,
    public_share_enabled: Boolean(row.public_share_enabled),
    hide_prices_from_friends: Boolean(row.hide_prices_from_friends),
    is_demo: Boolean(row.is_demo),
    is_disabled: Boolean(row.is_disabled),
    bows: Number(row.bows) || 0,
    email: row.email || '',
    email_verified: Boolean(row.email_verified),
    inviter_nickname: row.inviter_nickname || null,
    created_at: row.created_at,
    item_count: Number(row.item_count) || 0,
    public_item_count: Number(row.public_item_count) || 0,
    coord_count: Number(row.coord_count) || 0,
    friend_count: Number(row.friend_count) || 0,
    last_login_at: row.last_login_at || null,
  };
}

const ADMIN_USER_SELECT = `
  SELECT
    u.id, u.username, u.nickname, u.avatar_url, u.bio, u.role,
    u.friend_code, u.share_slug, u.public_share_enabled, u.hide_prices_from_friends,
    u.is_demo, u.is_disabled, u.bows, u.email, u.email_verified, u.created_at,
    inv.nickname AS inviter_nickname,
    (SELECT COUNT(*) FROM wardrobe_items w WHERE w.user_id = u.id) AS item_count,
    (SELECT COUNT(*) FROM wardrobe_items w WHERE w.user_id = u.id AND w.is_private = 0) AS public_item_count,
    (SELECT COUNT(*) FROM coords c WHERE c.user_id = u.id) AS coord_count,
    (SELECT COUNT(*) FROM friendships f WHERE f.status = 'accepted' AND (f.requester_id = u.id OR f.addressee_id = u.id)) AS friend_count,
    (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at
  FROM users u
  LEFT JOIN users inv ON inv.id = u.invited_by
`;

export function createAdminUsersRouter(db: Db) {
  const router = express.Router();
  const { requireAdmin } = makeAuthMiddleware(db);

  router.get('/admin/users', requireAdmin, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = db
      .prepare(`${ADMIN_USER_SELECT} ORDER BY u.created_at DESC, u.id DESC`)
      .all() as unknown as AdminUserQueryRow[];

    const allFormatted = rows.map(formatAdminUser);
    const summary = {
      totalUsers: allFormatted.length,
      adminCount: allFormatted.filter((u) => u.role === 'admin').length,
      disabledCount: allFormatted.filter((u) => u.is_disabled).length,
      totalItems: allFormatted.reduce((acc, u) => acc + u.item_count, 0),
    };

    const users = q
      ? allFormatted.filter(
          (u) =>
            u.username.toLowerCase().includes(q) ||
            u.nickname.toLowerCase().includes(q) ||
            u.friend_code.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q),
        )
      : allFormatted;

    res.json({ users, summary });
  });

  router.patch('/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const existing = db
      .prepare(`${ADMIN_USER_SELECT} WHERE u.id = ?`)
      .get(targetId) as unknown as AdminUserQueryRow | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到该用户' });
      return;
    }

    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '更新参数有误' });
      return;
    }

    const d = parsed.data;
    const isSelf = targetId === req.user!.id;
    if (isSelf && d.role === 'user') {
      res.status(400).json({ error: '不能取消当前正在登录的管理员权限' });
      return;
    }
    if (isSelf && d.is_disabled === true) {
      res.status(400).json({ error: '不能停用当前正在登录的管理员账号' });
      return;
    }

    const nextRole = d.role ?? existing.role;
    const nextDisabled = d.is_disabled !== undefined ? (d.is_disabled ? 1 : 0) : existing.is_disabled;
    const nextNickname = d.nickname ?? existing.nickname;

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET role = ?, is_disabled = ?, nickname = ? WHERE id = ?').run(
        nextRole,
        nextDisabled,
        nextNickname,
        targetId,
      );
      if (nextDisabled === 1) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db
      .prepare(`${ADMIN_USER_SELECT} WHERE u.id = ?`)
      .get(targetId) as unknown as AdminUserQueryRow;

    res.json({ user: formatAdminUser(updated) });
  });

  router.post('/admin/users/:id/reset-password', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '密码格式有误' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
    if (!existing) {
      res.status(404).json({ error: '未找到该用户' });
      return;
    }

    const nextHash = hashPassword(parsed.data.newPassword);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, targetId);
      if (targetId !== req.user!.id) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  router.post('/admin/users/:id/reset-link', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const existing = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(targetId) as
      | { id: number; nickname: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: '未找到该用户' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    db.exec('BEGIN');
    try {
      db.prepare(
        'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
      ).run(nowIso, targetId);
      db.prepare(
        `INSERT INTO password_reset_tokens (token_hash, user_id, created_by, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, NULL, ?)`,
      ).run(tokenHash, targetId, req.user!.id, expiresAt, nowIso);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ token: rawToken, expires_at: expiresAt });
  });

  router.post('/admin/users/:id/bows', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }

    const parsed = adjustBowsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '调整参数有误' });
      return;
    }

    const existing = db
      .prepare('SELECT id, nickname, bows FROM users WHERE id = ?')
      .get(targetId) as { id: number; nickname: string; bows: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到该用户' });
      return;
    }

    const { delta, note } = parsed.data;
    const currentBows = Number(existing.bows) || 0;
    const nextBows = currentBows + delta;
    if (nextBows < 0) {
      res.status(400).json({ error: `当前仅有 ${currentBows} 个蝴蝶结，不足以扣减 ${Math.abs(delta)} 个` });
      return;
    }

    const now = new Date().toISOString();
    const finalNote = note || (delta > 0 ? '管理员发放蝴蝶结' : '管理员扣减蝴蝶结');

    db.exec('BEGIN');
    let txId = 0;
    try {
      db.prepare('UPDATE users SET bows = ? WHERE id = ?').run(nextBows, targetId);
      const txRes = db
        .prepare(
          `INSERT INTO bow_transactions (
            user_id, delta, balance_after, reason, note, related_user_id, invite_code, created_at
          ) VALUES (?, ?, ?, 'admin_adjust', ?, ?, '', ?)`,
        )
        .run(targetId, delta, nextBows, finalNote, req.user!.id, now);
      txId = Number(txRes.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db
      .prepare(`${ADMIN_USER_SELECT} WHERE u.id = ?`)
      .get(targetId) as unknown as AdminUserQueryRow;
    const tx = db.prepare('SELECT * FROM bow_transactions WHERE id = ?').get(txId);

    res.json({ user: formatAdminUser(updated), transaction: tx });
  });

  router.delete('/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) {
      res.status(400).json({ error: '无效的用户编号' });
      return;
    }
    if (targetId === req.user!.id) {
      res.status(400).json({ error: '不能删除当前正在登录的管理员账号' });
      return;
    }

    const result = db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到该用户' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
