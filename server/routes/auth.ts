import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import {
  clearSessionCookie,
  createSession,
  deleteAllUserSessions,
  deleteSession,
  extractSessionToken,
  formatUserSelf,
  generateFriendCode,
  generateShareSlug,
  hashPassword,
  isNativeTokenClient,
  makeAuthMiddleware,
  setSessionCookie,
  verifyPassword,
  type AuthedRequest,
  type UserRow,
} from '../auth.js';
import type { Db } from '../db.js';
import {
  buildTestEmail,
  buildVerificationCodeEmail,
  formatAdminMailSettings,
  getMailSettings,
  isMailConfigured,
  saveMailSettings,
  sendMail,
  sendMailWithSettings,
} from '../mailer.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function generate6DigitCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function maskUsername(raw: string): string {
  if (!raw) return '';
  if (raw.length <= 2) return `${raw[0]}*`;
  return `${raw[0]}${'*'.repeat(Math.min(4, raw.length - 2))}${raw[raw.length - 1]}`;
}

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '用户名至少需要 3 个字符')
    .max(24, '用户名不能超过 24 个字符')
    .regex(/^[a-zA-Z0-9_]+$/, '用户名仅支持英文字母、数字和下划线'),
  password: z.string().min(6, '密码至少需要 6 位').max(64, '密码长度过长'),
  nickname: z.string().trim().min(1, '请填写昵称').max(24, '昵称不能超过 24 个字符'),
  email: z
    .string()
    .trim()
    .max(120, '邮箱长度过长')
    .optional()
    .default('')
    .refine((v) => v === '' || EMAIL_RE.test(v), '邮箱格式不正确'),
  inviteCode: z.string().trim().max(32).optional().default(''),
});

const emailOnlySchema = z.object({
  email: z.string().trim().max(120).refine((v) => EMAIL_RE.test(v), '请填写有效的邮箱地址'),
});

const emailVerifySchema = z.object({
  email: z.string().trim().max(120).refine((v) => EMAIL_RE.test(v), '请填写有效的邮箱地址'),
  code: z.string().trim().regex(/^\d{6}$/, '请输入 6 位数字验证码'),
});

const passwordResetConfirmSchema = z.object({
  email: z.string().trim().max(120).refine((v) => EMAIL_RE.test(v), '请填写有效的邮箱地址'),
  code: z.string().trim().regex(/^\d{6}$/, '请输入 6 位数字验证码'),
  newPassword: z.string().min(6, '新密码至少需要 6 位').max(64, '密码长度过长'),
});

const resetTokenConfirmSchema = z.object({
  token: z.string().trim().min(16, '重置链接无效'),
  newPassword: z.string().min(6, '新密码至少需要 6 位').max(64, '密码长度过长'),
});

const adminMailUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(['', 'smtp', 'resend']).optional(),
  smtp_host: z.string().trim().max(160).optional(),
  smtp_port: z.number().int().min(1).max(65535).optional(),
  smtp_secure: z.boolean().optional(),
  smtp_user: z.string().trim().max(160).optional(),
  smtp_pass: z.string().trim().max(400).optional(),
  clear_smtp_pass: z.boolean().optional(),
  resend_api_key: z.string().trim().max(400).optional(),
  clear_resend_api_key: z.boolean().optional(),
  from: z.string().trim().max(200).optional(),
});

const adminMailTestSchema = z.object({
  to: z.string().trim().max(120).refine((v) => EMAIL_RE.test(v), '请填写有效的测试收件邮箱'),
  provider: z.enum(['', 'smtp', 'resend']).optional(),
  smtp_host: z.string().trim().max(160).optional(),
  smtp_port: z.number().int().min(1).max(65535).optional(),
  smtp_secure: z.boolean().optional(),
  smtp_user: z.string().trim().max(160).optional(),
  smtp_pass: z.string().trim().max(400).optional(),
  resend_api_key: z.string().trim().max(400).optional(),
  from: z.string().trim().max(200).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, '请填写用户名'),
  password: z.string().min(1, '请填写密码'),
});

const profileSchema = z.object({
  nickname: z.string().trim().min(1).max(24).optional(),
  bio: z.string().trim().max(200).optional(),
  avatar_url: z.string().trim().max(300).optional(),
  public_share_enabled: z.boolean().optional(),
  hide_prices_from_friends: z.boolean().optional(),
  share_slug: z
    .string()
    .trim()
    .min(3, '分享后缀至少 3 个字符')
    .max(32, '分享后缀最多 32 个字符')
    .regex(/^[a-zA-Z0-9-]+$/, '分享后缀仅支持英文字母、数字和短横线')
    .optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, '新密码至少 6 位').max(64).optional(),
});

const inviteCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(4, '邀请码至少 4 个字符')
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, '邀请码仅支持字母、数字、短横线或下划线')
    .optional(),
  max_uses: z.number().int().min(1).max(500).default(10),
  note: z.string().trim().max(80).default(''),
});

export function getActiveSignupPromo(
  db: Db,
  nowIso = new Date().toISOString(),
): { active: boolean; bonus_bows: number; ends_at: string } {
  const rows = db
    .prepare("SELECT key, value FROM app_settings WHERE key IN ('signup_bonus_bows', 'signup_bonus_until')")
    .all() as unknown as Array<{ key: string; value: string }>;

  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  const rawBows = map.signup_bonus_bows ?? process.env.SIGNUP_BONUS_BOWS ?? '0';
  const parsedBows = Number(rawBows);
  const bonusBows =
    Number.isFinite(parsedBows) && parsedBows > 0
      ? Math.min(1000, Math.round(parsedBows))
      : 0;

  const endsAt = (map.signup_bonus_until ?? process.env.SIGNUP_BONUS_UNTIL ?? '').trim();
  const endsMs = endsAt ? Date.parse(endsAt) : NaN;
  const nowMs = Date.parse(nowIso);
  const active = bonusBows > 0 && Number.isFinite(endsMs) && Number.isFinite(nowMs) && nowMs <= endsMs;

  return {
    active,
    bonus_bows: active ? bonusBows : 0,
    ends_at: active ? endsAt : '',
  };
}

export function createAuthRouter(db: Db, basePath: string) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = makeAuthMiddleware(db);

  router.get('/auth/promo', (_req, res) => {
    res.json(getActiveSignupPromo(db));
  });

  router.post('/auth/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '注册信息有误' });
      return;
    }

    const { username, password, nickname } = parsed.data;
    const rawEmail = (parsed.data.email || '').trim().toLowerCase();
    const rawInvite = parsed.data.inviteCode.trim().toUpperCase();

    if (rawEmail) {
      const emailTaken = db
        .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND email_verified = 1')
        .get(rawEmail);
      if (emailTaken) {
        res.status(409).json({ error: '该邮箱已被其他账号验证绑定，请更换或直接登录' });
        return;
      }
    }

    let invite:
      | { code: string; created_by: number | null; max_uses: number; used_count: number; is_active: number }
      | undefined;

    if (rawInvite) {
      invite = db
        .prepare('SELECT * FROM invite_codes WHERE UPPER(code) = ?')
        .get(rawInvite) as
        | { code: string; created_by: number | null; max_uses: number; used_count: number; is_active: number }
        | undefined;

      if (!invite || invite.is_active !== 1) {
        res.status(400).json({ error: '邀请码无效或已停用，留空可直接注册' });
        return;
      }
      if (invite.used_count >= invite.max_uses) {
        res.status(400).json({ error: '该邀请码使用次数已满，留空可直接注册' });
        return;
      }
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username);
    if (existing) {
      res.status(409).json({ error: '这个用户名已经被占用啦，换一个试试吧' });
      return;
    }

    const now = new Date().toISOString();
    const friendCode = generateFriendCode(db);
    const shareSlug = generateShareSlug(db, username);
    const passwordHash = hashPassword(password);

    const inviterRow = invite?.created_by
      ? (db.prepare('SELECT id, nickname, bows FROM users WHERE id = ?').get(invite.created_by) as
          | { id: number; nickname: string; bows: number }
          | undefined)
      : undefined;

    const promo = getActiveSignupPromo(db, now);
    const promoBows = promo.active ? promo.bonus_bows : 0;
    const inviteeBows = invite && inviterRow ? 2 : 0;
    const initialBows = promoBows + inviteeBows;

    db.exec('BEGIN');
    try {
      const insertRes = db
        .prepare(
          `INSERT INTO users (
            username, password_hash, nickname, avatar_url, bio, role,
            friend_code, share_slug, public_share_enabled, hide_prices_from_friends,
            is_demo, bows, invited_by, invite_code_used, email, email_verified, created_at
          ) VALUES (?, ?, ?, '', '', 'user', ?, ?, 1, 0, 0, ?, ?, ?, ?, 0, ?)`,
        )
        .run(
          username.toLowerCase(),
          passwordHash,
          nickname,
          friendCode,
          shareSlug,
          initialBows,
          inviterRow ? inviterRow.id : null,
          invite ? invite.code : '',
          rawEmail,
          now,
        );

      const userId = Number(insertRes.lastInsertRowid);

      if (promoBows > 0) {
        db.prepare(
          `INSERT INTO bow_transactions (
            user_id, delta, balance_after, reason, note, related_user_id, invite_code, created_at
          ) VALUES (?, ?, ?, 'signup_promo', '限时注册福利赠送', NULL, '', ?)`,
        ).run(userId, promoBows, promoBows, now);
      }

      if (invite) {
        db.prepare('UPDATE invite_codes SET used_count = used_count + 1 WHERE code = ?').run(invite.code);
        if (inviterRow && inviterRow.id !== userId) {
          const inviterNextBows = (Number(inviterRow.bows) || 0) + 5;
          db.prepare('UPDATE users SET bows = ? WHERE id = ?').run(inviterNextBows, inviterRow.id);

          db.prepare(
            `INSERT INTO bow_transactions (
              user_id, delta, balance_after, reason, note, related_user_id, invite_code, created_at
            ) VALUES (?, 5, ?, 'invite_reward', ?, ?, ?, ?)`,
          ).run(inviterRow.id, inviterNextBows, `邀请 ${nickname} 注册`, userId, invite.code, now);

          db.prepare(
            `INSERT INTO bow_transactions (
              user_id, delta, balance_after, reason, note, related_user_id, invite_code, created_at
            ) VALUES (?, 2, ?, 'invitee_reward', ?, ?, ?, ?)`,
          ).run(userId, promoBows + 2, `填写 ${inviterRow.nickname} 的邀请码注册`, inviterRow.id, invite.code, now);

          const existingFriend = db
            .prepare(
              `SELECT id FROM friendships
               WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`,
            )
            .get(inviterRow.id, userId, userId, inviterRow.id);
          if (!existingFriend) {
            db.prepare(
              `INSERT INTO friendships (requester_id, addressee_id, status, created_at)
               VALUES (?, ?, 'accepted', ?)`,
            ).run(inviterRow.id, userId, now);
          }
        }
      }

      db.exec('COMMIT');

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
      const token = createSession(db, user.id);
      setSessionCookie(res, req, token, basePath);
      const body: Record<string, unknown> = { user: formatUserSelf(user) };
      if (isNativeTokenClient(req)) {
        body.sessionToken = token;
      }
      res.status(201).json(body);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.post('/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '请填写完整账号密码' });
      return;
    }

    const identifier = parsed.data.username.trim();
    const user = identifier.includes('@')
      ? (db
          .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND email_verified = 1')
          .get(identifier) as UserRow | undefined)
      : (db
          .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
          .get(identifier) as UserRow | undefined);

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: '用户名/邮箱或密码不正确' });
      return;
    }

    if (Number(user.is_disabled) === 1) {
      res.status(403).json({ error: '该账号已被管理员停用，如有疑问请联系管理员' });
      return;
    }

    const token = createSession(db, user.id);
    setSessionCookie(res, req, token, basePath);
    const body: Record<string, unknown> = { user: formatUserSelf(user) };
    if (isNativeTokenClient(req)) {
      body.sessionToken = token;
    }
    res.json(body);
  });

  router.post('/auth/logout', (req: AuthedRequest, res) => {
    const token = extractSessionToken(req);
    if (typeof token === 'string' && token) {
      deleteSession(db, token);
    }
    clearSessionCookie(res, basePath);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: formatUserSelf(req.user!) });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '资料格式有误' });
      return;
    }

    const current = req.user!;
    const data = parsed.data;

    if (data.newPassword) {
      if (!data.currentPassword || !verifyPassword(data.currentPassword, current.password_hash)) {
        res.status(400).json({ error: '当前密码验证失败，无法修改密码' });
        return;
      }
    }

    if (data.share_slug && data.share_slug.toLowerCase() !== current.share_slug.toLowerCase()) {
      const taken = db
        .prepare('SELECT id FROM users WHERE LOWER(share_slug) = LOWER(?) AND id != ?')
        .get(data.share_slug, current.id);
      if (taken) {
        res.status(409).json({ error: '这个分享链接后缀已经被其他用户使用啦' });
        return;
      }
    }

    const nextPasswordHash = data.newPassword ? hashPassword(data.newPassword) : current.password_hash;
    db.prepare(
      `UPDATE users
       SET nickname = ?,
           bio = ?,
           avatar_url = ?,
           public_share_enabled = ?,
           hide_prices_from_friends = ?,
           share_slug = ?,
           password_hash = ?
       WHERE id = ?`,
    ).run(
      data.nickname ?? current.nickname,
      data.bio ?? current.bio,
      data.avatar_url ?? current.avatar_url,
      data.public_share_enabled !== undefined ? (data.public_share_enabled ? 1 : 0) : current.public_share_enabled,
      data.hide_prices_from_friends !== undefined
        ? data.hide_prices_from_friends
          ? 1
          : 0
        : current.hide_prices_from_friends,
      data.share_slug ? data.share_slug.toLowerCase() : current.share_slug,
      nextPasswordHash,
      current.id,
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id) as unknown as UserRow;
    res.json({ user: formatUserSelf(updated) });
  });

  router.post('/auth/clear-demo', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    db.exec('BEGIN');
    try {
      const coordsRes = db.prepare('DELETE FROM coords WHERE user_id = ? AND is_demo = 1').run(userId);
      const itemsRes = db.prepare('DELETE FROM wardrobe_items WHERE user_id = ? AND is_demo = 1').run(userId);
      db.prepare('UPDATE users SET is_demo = 0 WHERE id = ?').run(userId);
      db.exec('COMMIT');
      res.json({
        ok: true,
        removedItems: Number(itemsRes.changes),
        removedCoords: Number(coordsRes.changes),
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.get('/invites', requireAuth, (req: AuthedRequest, res) => {
    const isAdmin = req.user!.role === 'admin';
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'mine';

    if (isAdmin && scope === 'all') {
      const rows = db
        .prepare(
          `SELECT i.*, u.nickname AS creator_nickname
           FROM invite_codes i
           LEFT JOIN users u ON u.id = i.created_by
           ORDER BY i.created_at DESC`,
        )
        .all();
      res.json({ invites: rows });
      return;
    }

    const rows = db
      .prepare(
        `SELECT i.*, u.nickname AS creator_nickname
         FROM invite_codes i
         LEFT JOIN users u ON u.id = i.created_by
         WHERE i.created_by = ?
         ORDER BY i.created_at DESC`,
      )
      .all(req.user!.id);
    res.json({ invites: rows });
  });

  router.post('/invites', requireAuth, (req: AuthedRequest, res) => {
    const parsed = inviteCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '邀请码参数有误' });
      return;
    }

    const code = (
      parsed.data.code || `LO-${crypto.randomBytes(3).toString('hex')}`
    ).toUpperCase();

    const exists = db.prepare('SELECT 1 FROM invite_codes WHERE UPPER(code) = ?').get(code);
    if (exists) {
      res.status(409).json({ error: '该邀请码已存在，请换一个' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO invite_codes (code, created_by, max_uses, used_count, note, is_active, created_at)
       VALUES (?, ?, ?, 0, ?, 1, ?)`,
    ).run(code, req.user!.id, parsed.data.max_uses, parsed.data.note, now);

    const row = db
      .prepare(
        `SELECT i.*, u.nickname AS creator_nickname
         FROM invite_codes i
         LEFT JOIN users u ON u.id = i.created_by
         WHERE i.code = ?`,
      )
      .get(code);
    res.status(201).json({ invite: row });
  });

  router.patch('/invites/:code', requireAuth, (req: AuthedRequest, res) => {
    const code = String(req.params.code).toUpperCase();
    const existing = db
      .prepare('SELECT * FROM invite_codes WHERE UPPER(code) = ?')
      .get(code) as { code: string; created_by: number | null } | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到该邀请码' });
      return;
    }

    if (req.user!.role !== 'admin' && existing.created_by !== req.user!.id) {
      res.status(403).json({ error: '无权操作他人的邀请码' });
      return;
    }

    const active = Boolean(req.body?.is_active);
    db.prepare('UPDATE invite_codes SET is_active = ? WHERE code = ?').run(active ? 1 : 0, existing.code);
    const row = db
      .prepare(
        `SELECT i.*, u.nickname AS creator_nickname
         FROM invite_codes i
         LEFT JOIN users u ON u.id = i.created_by
         WHERE i.code = ?`,
      )
      .get(existing.code);
    res.json({ invite: row });
  });

  router.get('/bows/transactions', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT t.*, u.nickname AS related_nickname
         FROM bow_transactions t
         LEFT JOIN users u ON u.id = t.related_user_id
         WHERE t.user_id = ?
         ORDER BY t.id DESC
         LIMIT 100`,
      )
      .all(req.user!.id);
    res.json({
      bows: Number(req.user!.bows) || 0,
      transactions: rows,
    });
  });

  router.get('/admin/invites', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT i.*, u.nickname AS creator_nickname
         FROM invite_codes i
         LEFT JOIN users u ON u.id = i.created_by
         ORDER BY i.created_at DESC`,
      )
      .all();
    res.json({ invites: rows });
  });

  router.post('/admin/invites', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = inviteCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '邀请码参数有误' });
      return;
    }

    const code = (
      parsed.data.code || `LO-${crypto.randomBytes(3).toString('hex')}`
    ).toUpperCase();

    const exists = db.prepare('SELECT 1 FROM invite_codes WHERE UPPER(code) = ?').get(code);
    if (exists) {
      res.status(409).json({ error: '该邀请码已存在，请换一个' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO invite_codes (code, created_by, max_uses, used_count, note, is_active, created_at)
       VALUES (?, ?, ?, 0, ?, 1, ?)`,
    ).run(code, req.user!.id, parsed.data.max_uses, parsed.data.note, now);

    const row = db.prepare('SELECT * FROM invite_codes WHERE code = ?').get(code);
    res.status(201).json({ invite: row });
  });

  router.patch('/admin/invites/:code', requireAdmin, (req, res) => {
    const code = String(req.params.code).toUpperCase();
    const active = Boolean(req.body?.is_active);
    const result = db
      .prepare('UPDATE invite_codes SET is_active = ? WHERE UPPER(code) = ?')
      .run(active ? 1 : 0, code);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到该邀请码' });
      return;
    }
    const row = db.prepare('SELECT * FROM invite_codes WHERE UPPER(code) = ?').get(code);
    res.json({ invite: row });
  });

  // ---- Account recovery & email binding ----

  router.get('/auth/recovery-status', (_req, res) => {
    res.json({ emailResetEnabled: isMailConfigured(getMailSettings(db)) });
  });

  router.post('/auth/email/send-code', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = emailOnlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '邮箱格式不正确' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const userId = req.user!.id;

    const mailSettings = getMailSettings(db);
    if (!isMailConfigured(mailSettings)) {
      res.status(503).json({ error: '管理员尚未启用邮件服务，暂时无法发送验证码' });
      return;
    }

    const taken = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND email_verified = 1 AND id != ?')
      .get(email, userId);
    if (taken) {
      res.status(409).json({ error: '该邮箱已被其他账号验证绑定' });
      return;
    }

    const latest = db
      .prepare(
        `SELECT created_at FROM email_verification_codes
         WHERE email = ? AND purpose = 'bind_email'
         ORDER BY id DESC LIMIT 1`,
      )
      .get(email) as { created_at: string } | undefined;
    if (latest && Date.now() - Date.parse(latest.created_at) < 60 * 1000) {
      res.status(429).json({ error: '发送太频繁了，请 60 秒后再试' });
      return;
    }

    const code = generate6DigitCode();
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

    db.prepare(
      `UPDATE email_verification_codes SET used_at = ?
       WHERE email = ? AND purpose = 'bind_email' AND used_at IS NULL`,
    ).run(nowIso, email);
    db.prepare(
      `INSERT INTO email_verification_codes (user_id, email, purpose, code_hash, attempts, expires_at, used_at, created_at)
       VALUES (?, ?, 'bind_email', ?, 0, ?, NULL, ?)`,
    ).run(userId, email, sha256Hex(code), expiresAt, nowIso);

    const mail = buildVerificationCodeEmail({
      purpose: 'bind_email',
      code,
      nickname: req.user!.nickname,
    });
    try {
      await sendMail(db, { to: email, ...mail });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `邮件发送失败：${err.message}` : '邮件发送失败，请稍后重试',
      });
      return;
    }

    res.json({ ok: true, message: '验证码已发送至邮箱，10 分钟内有效' });
  });

  router.post('/auth/email/verify', requireAuth, (req: AuthedRequest, res) => {
    const parsed = emailVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '请填写完整邮箱和 6 位验证码' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const userId = req.user!.id;
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        `SELECT id, code_hash, attempts, expires_at FROM email_verification_codes
         WHERE user_id = ? AND email = ? AND purpose = 'bind_email' AND used_at IS NULL AND expires_at > ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(userId, email, nowIso) as
      | { id: number; code_hash: string; attempts: number; expires_at: string }
      | undefined;

    if (!row) {
      res.status(400).json({ error: '验证码无效或已过期，请重新发送' });
      return;
    }
    if (row.attempts >= 5) {
      db.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      res.status(400).json({ error: '尝试次数过多，请重新获取验证码' });
      return;
    }
    if (sha256Hex(parsed.data.code) !== row.code_hash) {
      db.prepare('UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      res.status(400).json({ error: '验证码不正确' });
      return;
    }

    const taken = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND email_verified = 1 AND id != ?')
      .get(email, userId);
    if (taken) {
      res.status(409).json({ error: '该邮箱已被其他账号验证绑定' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      db.prepare('UPDATE users SET email = ?, email_verified = 1 WHERE id = ?').run(email, userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
    res.json({ user: formatUserSelf(updated) });
  });

  router.post('/auth/password-reset/request', async (req, res) => {
    const parsed = emailOnlySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '邮箱格式不正确' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const mailSettings = getMailSettings(db);
    if (!isMailConfigured(mailSettings)) {
      res.status(503).json({ error: '暂未启用邮箱找回，请联系管理员获取一次性重置链接' });
      return;
    }

    const latest = db
      .prepare(
        `SELECT created_at FROM email_verification_codes
         WHERE email = ? AND purpose = 'reset_password'
         ORDER BY id DESC LIMIT 1`,
      )
      .get(email) as { created_at: string } | undefined;
    if (latest && Date.now() - Date.parse(latest.created_at) < 60 * 1000) {
      res.status(429).json({ error: '发送太频繁了，请 60 秒后再试' });
      return;
    }

    const unifiedMessage = '如果该邮箱已绑定并验证，验证码已发送至你的邮箱（10 分钟内有效）';
    const user = db
      .prepare('SELECT id, nickname, is_disabled FROM users WHERE LOWER(email) = LOWER(?) AND email_verified = 1')
      .get(email) as { id: number; nickname: string; is_disabled: number } | undefined;

    if (!user || Number(user.is_disabled) === 1) {
      res.json({ ok: true, message: unifiedMessage });
      return;
    }

    const code = generate6DigitCode();
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

    db.prepare(
      `UPDATE email_verification_codes SET used_at = ?
       WHERE email = ? AND purpose = 'reset_password' AND used_at IS NULL`,
    ).run(nowIso, email);
    db.prepare(
      `INSERT INTO email_verification_codes (user_id, email, purpose, code_hash, attempts, expires_at, used_at, created_at)
       VALUES (?, ?, 'reset_password', ?, 0, ?, NULL, ?)`,
    ).run(user.id, email, sha256Hex(code), expiresAt, nowIso);

    const mail = buildVerificationCodeEmail({
      purpose: 'reset_password',
      code,
      nickname: user.nickname,
    });
    try {
      await sendMail(db, { to: email, ...mail });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `邮件发送失败：${err.message}` : '邮件发送失败，请稍后重试',
      });
      return;
    }

    res.json({ ok: true, message: unifiedMessage });
  });

  router.post('/auth/password-reset/confirm', (req, res) => {
    const parsed = passwordResetConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '参数有误' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        `SELECT id, user_id, code_hash, attempts FROM email_verification_codes
         WHERE email = ? AND purpose = 'reset_password' AND used_at IS NULL AND expires_at > ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(email, nowIso) as
      | { id: number; user_id: number | null; code_hash: string; attempts: number }
      | undefined;

    if (!row || !row.user_id) {
      res.status(400).json({ error: '验证码无效或已过期，请重新获取' });
      return;
    }
    if (row.attempts >= 5) {
      db.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      res.status(400).json({ error: '尝试次数过多，验证码已失效，请重新获取' });
      return;
    }
    if (sha256Hex(parsed.data.code) !== row.code_hash) {
      const nextAttempts = row.attempts + 1;
      if (nextAttempts >= 5) {
        db.prepare(
          'UPDATE email_verification_codes SET attempts = ?, used_at = ? WHERE id = ?',
        ).run(nextAttempts, nowIso, row.id);
        res.status(400).json({ error: '错误次数已达上限，请重新获取验证码' });
      } else {
        db.prepare('UPDATE email_verification_codes SET attempts = ? WHERE id = ?').run(
          nextAttempts,
          row.id,
        );
        res.status(400).json({ error: '验证码不正确' });
      }
      return;
    }

    const nextHash = hashPassword(parsed.data.newPassword);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, row.user_id);
      db.prepare('UPDATE email_verification_codes SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      deleteAllUserSessions(db, row.user_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  router.get('/auth/reset-token/verify', (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ valid: false, error: '重置链接无效' });
      return;
    }
    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT t.expires_at, u.nickname, u.username, u.is_disabled
         FROM password_reset_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?`,
      )
      .get(sha256Hex(rawToken), nowIso) as
      | { expires_at: string; nickname: string; username: string; is_disabled: number }
      | undefined;

    if (!row || Number(row.is_disabled) === 1) {
      res.status(400).json({ valid: false, error: '重置链接无效或已过期，请联系管理员重新生成' });
      return;
    }

    res.json({
      valid: true,
      nickname: row.nickname,
      usernameMasked: maskUsername(row.username),
      expires_at: row.expires_at,
    });
  });

  router.post('/auth/reset-token/confirm', (req, res) => {
    const parsed = resetTokenConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '参数有误' });
      return;
    }

    const tokenHash = sha256Hex(parsed.data.token);
    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT t.user_id, u.is_disabled
         FROM password_reset_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?`,
      )
      .get(tokenHash, nowIso) as { user_id: number; is_disabled: number } | undefined;

    if (!row || Number(row.is_disabled) === 1) {
      res.status(400).json({ error: '重置链接无效或已过期，请联系管理员重新生成' });
      return;
    }

    const nextHash = hashPassword(parsed.data.newPassword);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, row.user_id);
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ?').run(
        nowIso,
        tokenHash,
      );
      deleteAllUserSessions(db, row.user_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  // ---- Admin mail settings ----

  router.get('/admin/mail-settings', requireAdmin, (_req, res) => {
    res.json({ settings: formatAdminMailSettings(db) });
  });

  router.put('/admin/mail-settings', requireAdmin, (req, res) => {
    const parsed = adminMailUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '邮件配置格式有误' });
      return;
    }
    saveMailSettings(db, parsed.data);
    res.json({ settings: formatAdminMailSettings(db) });
  });

  router.post('/admin/mail-settings/test', requireAdmin, async (req, res) => {
    const parsed = adminMailTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '请填写有效的测试邮箱' });
      return;
    }
    const stored = getMailSettings(db);
    const d = parsed.data;
    const candidate = {
      ...stored,
      enabled: true,
      provider: d.provider !== undefined ? d.provider : stored.provider,
      smtp_host: d.smtp_host?.trim() || stored.smtp_host,
      smtp_port: d.smtp_port ?? stored.smtp_port,
      smtp_secure: d.smtp_secure ?? stored.smtp_secure,
      smtp_user: d.smtp_user?.trim() || stored.smtp_user,
      smtp_pass: d.smtp_pass?.trim() || stored.smtp_pass,
      resend_api_key: d.resend_api_key?.trim() || stored.resend_api_key,
      from: d.from?.trim() || stored.from,
    };

    try {
      await sendMailWithSettings(candidate, { to: d.to.trim(), ...buildTestEmail() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : '测试邮件发送失败',
      });
    }
  });

  return router;
}
