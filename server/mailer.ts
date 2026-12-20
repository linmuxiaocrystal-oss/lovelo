import nodemailer from 'nodemailer';
import type { Db } from './db.js';

export type MailProvider = '' | 'smtp' | 'resend';

export interface MailSettings {
  enabled: boolean;
  provider: MailProvider;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  smtp_user: string;
  smtp_pass: string;
  resend_api_key: string;
  from: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

type MailTransportOverride = (msg: MailMessage, settings: MailSettings) => Promise<void> | void;

let transportOverride: MailTransportOverride | null = null;

export function setMailTransportOverride(fn: MailTransportOverride | null): void {
  transportOverride = fn;
}

function maskSecret(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.length <= 8) return `${s.slice(0, 2)}****`;
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

function normalizeProvider(raw: string): MailProvider {
  const v = raw.trim().toLowerCase();
  if (v === 'smtp' || v === 'resend') return v;
  return '';
}

export function getMailSettings(db: Db): MailSettings {
  const rows = db
    .prepare("SELECT key, value FROM app_settings WHERE key LIKE 'mail_%'")
    .all() as unknown as Array<{ key: string; value: string }>;

  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;

  const portNum = Number(map.mail_smtp_port ?? '465');
  const smtp_port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 465;

  return {
    enabled: map.mail_enabled === '1' || map.mail_enabled === 'true',
    provider: normalizeProvider(map.mail_provider ?? ''),
    smtp_host: (map.mail_smtp_host ?? '').trim(),
    smtp_port,
    smtp_secure: map.mail_smtp_secure !== '0' && map.mail_smtp_secure !== 'false',
    smtp_user: (map.mail_smtp_user ?? '').trim(),
    smtp_pass: (map.mail_smtp_pass ?? '').trim(),
    resend_api_key: (map.mail_resend_api_key ?? '').trim(),
    from: (map.mail_from ?? '').trim(),
  };
}

export function saveMailSettings(
  db: Db,
  patch: {
    enabled?: boolean;
    provider?: MailProvider;
    smtp_host?: string;
    smtp_port?: number;
    smtp_secure?: boolean;
    smtp_user?: string;
    smtp_pass?: string;
    clear_smtp_pass?: boolean;
    resend_api_key?: string;
    clear_resend_api_key?: boolean;
    from?: string;
  },
): void {
  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );

  if (patch.enabled !== undefined) upsert.run('mail_enabled', patch.enabled ? '1' : '0', now);
  if (patch.provider !== undefined) upsert.run('mail_provider', patch.provider, now);
  if (patch.smtp_host !== undefined) upsert.run('mail_smtp_host', patch.smtp_host.trim(), now);
  if (patch.smtp_port !== undefined) upsert.run('mail_smtp_port', String(patch.smtp_port), now);
  if (patch.smtp_secure !== undefined) upsert.run('mail_smtp_secure', patch.smtp_secure ? '1' : '0', now);
  if (patch.smtp_user !== undefined) upsert.run('mail_smtp_user', patch.smtp_user.trim(), now);
  if (patch.clear_smtp_pass) {
    upsert.run('mail_smtp_pass', '', now);
  } else if (patch.smtp_pass !== undefined && patch.smtp_pass.trim() !== '') {
    upsert.run('mail_smtp_pass', patch.smtp_pass.trim(), now);
  }
  if (patch.clear_resend_api_key) {
    upsert.run('mail_resend_api_key', '', now);
  } else if (patch.resend_api_key !== undefined && patch.resend_api_key.trim() !== '') {
    upsert.run('mail_resend_api_key', patch.resend_api_key.trim(), now);
  }
  if (patch.from !== undefined) upsert.run('mail_from', patch.from.trim(), now);
}

export function formatAdminMailSettings(db: Db) {
  const s = getMailSettings(db);
  return {
    enabled: s.enabled,
    provider: s.provider,
    smtp_host: s.smtp_host,
    smtp_port: s.smtp_port,
    smtp_secure: s.smtp_secure,
    smtp_user: s.smtp_user,
    has_smtp_pass: Boolean(s.smtp_pass),
    smtp_pass_masked: maskSecret(s.smtp_pass),
    has_resend_api_key: Boolean(s.resend_api_key),
    resend_api_key_masked: maskSecret(s.resend_api_key),
    from: s.from,
  };
}

export function isMailConfigured(settings: MailSettings): boolean {
  if (!settings.enabled || !settings.provider) return false;
  if (settings.provider === 'smtp') {
    return Boolean(
      settings.smtp_host && settings.smtp_user && settings.smtp_pass && (settings.from || settings.smtp_user),
    );
  }
  if (settings.provider === 'resend') {
    return Boolean(settings.resend_api_key && settings.from);
  }
  return false;
}

export async function sendMailWithSettings(
  settings: MailSettings,
  msg: MailMessage,
): Promise<void> {
  if (transportOverride) {
    await transportOverride(msg, settings);
    return;
  }

  if (!isMailConfigured(settings)) {
    throw new Error('邮件服务尚未启用或配置不完整');
  }

  if (settings.provider === 'smtp') {
    const fromAddr = settings.from || settings.smtp_user;
    const transporter = nodemailer.createTransport({
      host: settings.smtp_host,
      port: settings.smtp_port,
      secure: settings.smtp_secure,
      auth: {
        user: settings.smtp_user,
        pass: settings.smtp_pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 12000,
    });
    await transporter.sendMail({
      from: fromAddr,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });
    return;
  }

  if (settings.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.resend_api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: settings.from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Resend 发信失败：HTTP ${res.status} ${body.slice(0, 140)}`.trim());
    }
    return;
  }

  throw new Error('不支持的邮件服务类型');
}

export async function sendMail(db: Db, msg: MailMessage): Promise<void> {
  return sendMailWithSettings(getMailSettings(db), msg);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapCreamEmailHtml(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<body style="margin:0;padding:24px;background:#FFF7F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#3D242C;">
  <div style="max-width:460px;margin:0 auto;background:#FFFFFF;border:2px solid #E9B6C4;border-radius:20px;overflow:hidden;">
    <div style="background:#FFF0F5;padding:20px 24px;text-align:center;border-bottom:1px dashed #E9B6C4;">
      <div style="font-size:20px;font-weight:700;letter-spacing:1px;color:#B83B5E;">LOVELO</div>
      <div style="font-size:13px;color:#7A5C66;margin-top:4px;">${escapeHtml(title)}</div>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.7;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#FFF9F7;text-align:center;font-size:11px;color:#9E7E88;">
      如非本人操作，请忽略此邮件。
    </div>
  </div>
</body>
</html>`;
}

export function buildVerificationCodeEmail(input: {
  purpose: 'bind_email' | 'reset_password';
  code: string;
  nickname?: string;
}): { subject: string; text: string; html: string } {
  const isReset = input.purpose === 'reset_password';
  const subject = isReset ? '【LOVELO】重置密码验证码' : '【LOVELO】绑定邮箱验证码';
  const greeting = input.nickname ? `你好，${input.nickname}：` : '你好：';
  const actionLabel = isReset ? '重置你的 LOVELO 登录密码' : '验证并绑定你的 LOVELO 邮箱';
  const text = `${greeting}\n你正在${actionLabel}，验证码为：${input.code}\n验证码 10 分钟内有效，请勿泄露给他人。\n如非本人操作，请忽略此邮件。`;
  const html = wrapCreamEmailHtml(
    isReset ? '重置密码验证' : '邮箱绑定验证',
    `<p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
     <p style="margin:0 0 16px;">你正在${escapeHtml(actionLabel)}，请输入下方 6 位验证码：</p>
     <div style="margin:16px 0;padding:14px;background:#FFF0F5;border:1px solid #F2C9D7;border-radius:14px;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#B83B5E;font-family:monospace;">${escapeHtml(input.code)}</div>
     <p style="margin:12px 0 0;font-size:12px;color:#7A5C66;">验证码 10 分钟内有效，请勿转发给他人。</p>`,
  );
  return { subject, text, html };
}

export function buildTestEmail(): { subject: string; text: string; html: string } {
  return {
    subject: '【LOVELO】邮件服务测试',
    text: '这是一封来自 LOVELO 的测试邮件，说明你的邮件服务配置已正常工作。',
    html: wrapCreamEmailHtml(
      '邮件服务测试',
      '<p style="margin:0;">这是一封来自 <strong>LOVELO</strong> 的测试邮件，说明你的发信配置已经正常工作啦。</p>',
    ),
  };
}
