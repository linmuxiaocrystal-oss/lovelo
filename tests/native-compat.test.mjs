import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../dist/server/app.js';
import { createDatabase } from '../dist/server/db.js';
import { seedIfEmpty } from '../dist/server/seed.js';

test('Native APK compat: exact-origin CORS, cross-origin CORP on uploads, and Bearer session lifecycle', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-native-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, 'sample.txt'), 'ok');

  const db = createDatabase(dbPath);
  seedIfEmpty(db);
  const app = createApp({ db, uploadsDir, basePath: '/lovelo' });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}/lovelo`;

  t.after(() => {
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. Exact-origin CORS preflight for Capacitor local origin
  const preflight = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://localhost',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type, Authorization, X-Lovelo-Client',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
  assert.match(preflight.headers.get('access-control-allow-headers') || '', /X-Lovelo-Client/i);

  // Unknown origin must not get wildcard or echoed CORS header
  const deniedPreflight = await fetch(`${baseUrl}/api/health`, {
    method: 'GET',
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(deniedPreflight.headers.get('access-control-allow-origin'), null);

  // 2. Uploads expose Cross-Origin-Resource-Policy: cross-origin
  const uploadRes = await fetch(`${baseUrl}/uploads/sample.txt`);
  assert.equal(uploadRes.status, 200);
  assert.equal(uploadRes.headers.get('cross-origin-resource-policy'), 'cross-origin');

  // 3. Ordinary browser register/login must NOT expose sessionToken in JSON body
  const webReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'webuser_nat',
      password: 'Password123',
      nickname: 'WebUser',
    }),
  });
  assert.equal(webReg.status, 201);
  const webRegJson = await webReg.json();
  assert.equal(webRegJson.sessionToken, undefined);

  // 4. Native client login returns sessionToken and works via Authorization: Bearer without Cookie
  const nativeLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://localhost',
      'X-Lovelo-Client': 'native',
    },
    body: JSON.stringify({
      username: 'webuser_nat',
      password: 'Password123',
    }),
  });
  assert.equal(nativeLogin.status, 200);
  const nativeLoginJson = await nativeLogin.json();
  assert.equal(typeof nativeLoginJson.sessionToken, 'string');
  assert.ok(nativeLoginJson.sessionToken.length >= 32);
  const token = nativeLoginJson.sessionToken;

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: 'https://localhost',
      'X-Lovelo-Client': 'native',
    },
  });
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.user.username, 'webuser_nat');

  // 5. Logout with Bearer token revokes that session
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: 'https://localhost',
      'X-Lovelo-Client': 'native',
    },
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(afterLogout.status, 401);
});
