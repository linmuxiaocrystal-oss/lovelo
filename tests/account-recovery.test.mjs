import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../dist/server/app.js';
import { createDatabase } from '../dist/server/db.js';
import { setMailTransportOverride } from '../dist/server/mailer.js';
import { seedIfEmpty } from '../dist/server/seed.js';

function createCookieClient(baseUrl) {
  let cookieHeader = '';
  return async function req(pathname, options = {}) {
    const headers = new Headers(options.headers || {});
    if (cookieHeader) headers.set('Cookie', cookieHeader);
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${baseUrl}${pathname}`, {
      ...options,
      headers,
      redirect: 'manual',
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cookieHeader = setCookie.split(';')[0];
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, json };
  };
}

function extract6DigitCode(text) {
  const m = String(text || '').match(/\b(\d{6})\b/);
  return m ? m[1] : '';
}

test('Account recovery: email bind/login, code reset, cooldown, lockout, and admin one-time reset link', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-auth-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = createDatabase(dbPath);
  seedIfEmpty(db);

  const sentMails = [];
  setMailTransportOverride((msg) => {
    sentMails.push(msg);
  });

  const app = createApp({ db, uploadsDir, basePath: '/lovelo' });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/lovelo`;

  t.after(() => {
    setMailTransportOverride(null);
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const admin = createCookieClient(baseUrl);
  const adminLogin = await admin('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'demo', password: '123456' }),
  });
  assert.equal(adminLogin.status, 200);

  // Recovery disabled initially
  const statusOff = await admin('/api/auth/recovery-status');
  assert.equal(statusOff.status, 200);
  assert.equal(statusOff.json.emailResetEnabled, false);

  // Non-admin cannot access mail settings
  const alice = createCookieClient(baseUrl);
  const aliceReg = await alice('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'alice_mail',
      password: 'password123',
      nickname: '爱丽丝',
      email: 'alice@example.com',
    }),
  });
  assert.equal(aliceReg.status, 201);
  assert.equal(aliceReg.json.user.email, 'alice@example.com');
  assert.equal(aliceReg.json.user.email_verified, false);

  const nonAdminMailGet = await alice('/api/admin/mail-settings');
  assert.equal(nonAdminMailGet.status, 403);

  // Admin configures SMTP & secrets are masked
  const saveMail = await admin('/api/admin/mail-settings', {
    method: 'PUT',
    body: JSON.stringify({
      enabled: true,
      provider: 'smtp',
      smtp_host: 'smtp.example.com',
      smtp_port: 465,
      smtp_secure: true,
      smtp_user: 'noreply@example.com',
      smtp_pass: 'super-secret-smtp-pass',
      from: 'LOVELO <noreply@example.com>',
    }),
  });
  assert.equal(saveMail.status, 200);
  assert.equal(saveMail.json.settings.has_smtp_pass, true);
  assert.equal(saveMail.json.settings.smtp_pass_masked, 'supe****pass');
  assert.equal(saveMail.json.settings.smtp_pass, undefined);

  const statusOn = await alice('/api/auth/recovery-status');
  assert.equal(statusOn.json.emailResetEnabled, true);

  // Send bind code + cooldown enforcement + verify
  const sendBind1 = await alice('/api/auth/email/send-code', {
    method: 'POST',
    body: JSON.stringify({ email: 'alice@example.com' }),
  });
  assert.equal(sendBind1.status, 200);
  assert.equal(sentMails.length, 1);
  const bindCode = extract6DigitCode(sentMails[0].text);
  assert.match(bindCode, /^\d{6}$/);

  const sendBindTooSoon = await alice('/api/auth/email/send-code', {
    method: 'POST',
    body: JSON.stringify({ email: 'alice@example.com' }),
  });
  assert.equal(sendBindTooSoon.status, 429);

  const verifyBind = await alice('/api/auth/email/verify', {
    method: 'POST',
    body: JSON.stringify({ email: 'alice@example.com', code: bindCode }),
  });
  assert.equal(verifyBind.status, 200);
  assert.equal(verifyBind.json.user.email_verified, true);

  // Public share endpoint must NOT expose email
  const shareRes = await fetch(`${baseUrl}/api/public/share/${encodeURIComponent(aliceReg.json.user.share_slug)}`);
  assert.equal(shareRes.status, 200);
  const shareJson = await shareRes.json();
  assert.equal(shareJson.owner.email, undefined);

  // Another user cannot register with or bind Alice's verified email
  const bob = createCookieClient(baseUrl);
  const bobDupReg = await bob('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'bob_mail',
      password: 'password123',
      nickname: '鲍勃',
      email: 'alice@example.com',
    }),
  });
  assert.equal(bobDupReg.status, 409);

  // Login with verified email succeeds
  const emailLogin = createCookieClient(baseUrl);
  const elRes = await emailLogin('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'ALICE@example.com', password: 'password123' }),
  });
  assert.equal(elRes.status, 200);
  assert.equal(elRes.json.user.username, 'alice_mail');

  // Password reset anti-enumeration for unknown email
  const mailsBeforeUnknown = sentMails.length;
  const unknownReset = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com' }),
  });
  assert.equal(unknownReset.status, 200);
  assert.equal(sentMails.length, mailsBeforeUnknown);

  // Password reset for Alice: 5 wrong attempts invalidate code
  const reqReset1 = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com' }),
  });
  assert.equal(reqReset1.status, 200);
  const resetCode1 = extract6DigitCode(sentMails[sentMails.length - 1].text);
  assert.match(resetCode1, /^\d{6}$/);

  const wrongCode = resetCode1 === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    const bad = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        code: wrongCode,
        newPassword: 'newpassword1',
      }),
    });
    assert.equal(bad.status, 400);
  }
  const lockedOut = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      code: resetCode1,
      newPassword: 'newpassword1',
    }),
  });
  assert.equal(lockedOut.status, 400);

  // Reset cooldown timestamp in DB to test a fresh valid reset flow
  db.prepare(
    "UPDATE email_verification_codes SET created_at = '2020-01-01T00:00:00.000Z' WHERE email = 'alice@example.com' AND purpose = 'reset_password'",
  ).run();

  const reqReset2 = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com' }),
  });
  assert.equal(reqReset2.status, 200);
  const resetCode2 = extract6DigitCode(sentMails[sentMails.length - 1].text);

  const okReset = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      code: resetCode2,
      newPassword: 'newpassword1',
    }),
  });
  assert.equal(okReset.status, 200);

  // Old sessions are revoked after password reset
  const aliceMeAfter = await alice('/api/auth/me');
  assert.equal(aliceMeAfter.status, 401);
  const emailMeAfter = await emailLogin('/api/auth/me');
  assert.equal(emailMeAfter.status, 401);

  // Login with new password succeeds
  const relogin = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice@example.com', password: 'newpassword1' }),
  });
  assert.equal(relogin.status, 200);

  // Admin one-time reset link flow
  const nonAdminResetLink = await alice(`/api/admin/users/${aliceReg.json.user.id}/reset-link`, {
    method: 'POST',
  });
  assert.equal(nonAdminResetLink.status, 403);

  const genLink = await admin(`/api/admin/users/${aliceReg.json.user.id}/reset-link`, {
    method: 'POST',
  });
  assert.equal(genLink.status, 200);
  assert.ok(genLink.json.token.length >= 32);

  const verifyLink = await fetch(
    `${baseUrl}/api/auth/reset-token/verify?token=${encodeURIComponent(genLink.json.token)}`,
  );
  assert.equal(verifyLink.status, 200);
  const verifyLinkJson = await verifyLink.json();
  assert.equal(verifyLinkJson.valid, true);
  assert.equal(verifyLinkJson.nickname, '爱丽丝');

  const confirmLink = await fetch(`${baseUrl}/api/auth/reset-token/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: genLink.json.token, newPassword: 'linkpassword2' }),
  });
  assert.equal(confirmLink.status, 200);

  // Old session revoked & token cannot be reused
  const aliceAfterLink = await alice('/api/auth/me');
  assert.equal(aliceAfterLink.status, 401);

  const replayLink = await fetch(`${baseUrl}/api/auth/reset-token/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: genLink.json.token, newPassword: 'linkpassword3' }),
  });
  assert.equal(replayLink.status, 400);

  // Login with link-reset password succeeds
  const loginAfterLink = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_mail', password: 'linkpassword2' }),
  });
  assert.equal(loginAfterLink.status, 200);
});
