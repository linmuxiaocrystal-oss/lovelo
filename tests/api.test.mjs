import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  extractDreamvsSearchCandidates,
  extractStoreSearchCandidates,
  extractStoreSearchProductUrls,
  isReliableAiIdentification,
  parseAiJsonResponse,
  selectOfficialImageSources,
} from '../dist/server/ai.js';
import { createApp } from '../dist/server/app.js';
import { createDatabase } from '../dist/server/db.js';
import {
  parseAcroTokyoHtml,
  parseDreamvsBoostProduct,
  parseKryBaseHtml,
  parseLilimparkHtml,
  parseLolibraryHtml,
  parseShopifyProductJson,
  parseTokyoKawaiiLifeHtml,
  validateLolibraryItemUrl,
} from '../dist/server/lolibrary.js';
import { seedIfEmpty } from '../dist/server/seed.js';
import { cleanupOrphanUploads } from '../dist/server/uploadCleanup.js';
import {
  isPrivateOrReservedIp,
  parseSearchApiLensResponse,
  parseSerpApiLensResponse,
  parseSerperLensResponse,
  validatePublicHttpsUrl,
} from '../dist/server/webSearch.js';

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

test('LOVELO fullstack API & privacy boundary suite', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = createDatabase(dbPath);
  seedIfEmpty(db);

  const app = createApp({
    db,
    uploadsDir,
    basePath: '/lovelo',
  });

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

  // 1. Health endpoint
  const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.basePath, '/lovelo');

  // 2. Invalid invite code rejected; empty inviteCode (open registration) succeeds with 0 bows
  const alice = createCookieClient(baseUrl);
  const badReg = await alice('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'alice_lo',
      password: 'password123',
      nickname: '爱丽丝',
      inviteCode: 'WRONG_CODE',
    }),
  });
  assert.equal(badReg.status, 400);

  const goodReg = await alice('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'alice_lo',
      password: 'password123',
      nickname: '爱丽丝',
      inviteCode: '',
    }),
  });
  assert.equal(goodReg.status, 201);
  assert.equal(goodReg.json.user.nickname, '爱丽丝');
  assert.equal(goodReg.json.user.bows, 0);
  const setCookieHeader = goodReg.headers.get('set-cookie') || '';
  assert.match(setCookieHeader, /Path=\/lovelo/);

  // 3. Create preorder item -> complete balance -> check stats
  const createdItem = await alice('/api/items', {
    method: 'POST',
    body: JSON.stringify({
      name: '蜜桃蕾丝茶会 JSK',
      brand: 'Angelic Pretty',
      category: 'JSK',
      status: 'preorder',
      color: '樱花粉',
      deposit_price: 400,
      balance_price: 1200,
      balance_due_date: new Date().toISOString().slice(0, 10),
      is_private: false,
    }),
  });
  assert.equal(createdItem.status, 201);
  assert.equal(createdItem.json.item.total_price, 1600);
  const itemId = createdItem.json.item.id;

  const statsBefore = await alice('/api/stats/summary');
  assert.equal(statsBefore.json.totals.pendingBalance, 1200);
  assert.equal(statsBefore.json.dueReminders.length, 1);

  const completed = await alice(`/api/items/${itemId}/complete-balance`, { method: 'POST' });
  assert.equal(completed.status, 200);
  assert.equal(completed.json.item.status, 'owned');

  // 4. Create coord -> verify wear_count and cost_per_wear
  const coordRes = await alice('/api/coords', {
    method: 'POST',
    body: JSON.stringify({
      title: '周末茶会返图',
      occasion: '下午茶',
      item_ids: [itemId],
      is_private: false,
    }),
  });
  assert.equal(coordRes.status, 201);
  const itemAfterCoord = await alice(`/api/items/${itemId}`);
  assert.equal(itemAfterCoord.json.item.wear_count, 1);
  assert.equal(itemAfterCoord.json.item.cost_per_wear, 1600);

  // 5. Privacy boundaries: demo visits momo (hide_prices_from_friends=1 + 1 private item)
  const demo = createCookieClient(baseUrl);
  const demoLogin = await demo('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'demo', password: '123456' }),
  });
  assert.equal(demoLogin.status, 200);

  const friendsRes = await demo('/api/friends');
  const momoEntry = friendsRes.json.friends.find((f) => f.user.username === 'momo');
  assert.ok(momoEntry, 'demo should be friends with momo');

  const momoCloset = await demo(`/api/friends/${momoEntry.user.id}/wardrobe`);
  assert.equal(momoCloset.status, 200);
  assert.equal(
    momoCloset.json.items.some((i) => i.is_private === true || i.name.includes('隐藏小金库')),
    false,
    'Private item must NEVER appear in friend wardrobe response',
  );
  for (const item of momoCloset.json.items) {
    assert.equal(item.price_hidden, true);
    assert.equal(item.total_price, null);
    assert.equal(item.deposit_price, null);
    assert.equal(item.balance_price, null);
    assert.equal(item.cost_per_wear, null);
  }

  // 6. Public share link also enforces privacy & hidden prices (even when owner previews it)
  const publicMomo = await fetch(`${baseUrl}/api/public/share/momo-pudding`).then((r) => r.json());
  assert.equal(
    publicMomo.items.some((i) => i.name.includes('隐藏小金库')),
    false,
    'Private item must NEVER appear on public share endpoint',
  );
  for (const item of publicMomo.items) {
    assert.equal(item.price_hidden, true);
    assert.equal(item.total_price, null);
  }
  const publicDemoPreview = await demo('/api/public/share/berry-cream');
  assert.equal(
    publicDemoPreview.json.items.some((i) => i.name.includes('私密备忘')),
    false,
    'Private item must NEVER appear on public share preview even for the logged-in owner',
  );

  // 7. Social interactions: like, comment, copy to wishlist
  const targetId = momoCloset.json.items[0].id;
  const commentRes = await demo(`/api/items/${targetId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content: '这条超级可爱！' }),
  });
  assert.equal(commentRes.status, 201);

  const wishRes = await demo(`/api/items/${targetId}/copy-to-wishlist`, { method: 'POST' });
  assert.equal(wishRes.status, 201);
  assert.equal(wishRes.json.item.status, 'wishlist');
  assert.equal(wishRes.json.item.total_price, null, 'Copied wishlist item must not leak hidden price');

  // 8. Friendship request flow between alice and demo
  const friendReq = await alice('/api/friends/request', {
    method: 'POST',
    body: JSON.stringify({ query: 'LO-1001' }),
  });
  assert.equal(friendReq.status, 201);

  const demoFriends = await demo('/api/friends');
  const incoming = demoFriends.json.incomingRequests.find((r) => r.user.username === 'alice_lo');
  assert.ok(incoming);
  const acceptRes = await demo(`/api/friends/${incoming.friendship_id}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptRes.status, 200);

  // 9. Shared Lolita Catalog (search, contribute without leaking price, sync-mine, to-wishlist, CSV import, admin auth)
  const catList = await alice('/api/catalog?q=草莓');
  assert.equal(catList.status, 200);
  assert.ok(catList.json.items.length >= 1, 'Starter catalog should include seeded strawberry item');

  const contribItem = await alice('/api/items', {
    method: 'POST',
    body: JSON.stringify({
      name: '黑糖曲奇小熊 JSK',
      brand: '仲夏物语',
      category: 'JSK',
      status: 'owned',
      color: '奶茶棕',
      total_price: 599,
      notes: '这是私人秘密备注',
      images: ['/demo-assets/strawberry-jsk.svg'],
      is_private: false,
      contribute_to_catalog: true,
    }),
  });
  assert.equal(contribItem.status, 201);

  const secretItem = await alice('/api/items', {
    method: 'POST',
    body: JSON.stringify({
      name: '私人绝密裙子',
      brand: '保密店铺',
      category: 'OP',
      status: 'owned',
      is_private: true,
      contribute_to_catalog: true,
    }),
  });
  assert.equal(secretItem.status, 201);

  const catAfter = await demo('/api/catalog?q=黑糖曲奇');
  assert.equal(catAfter.json.items.length, 1);
  assert.equal(catAfter.json.items[0].reference_price, null, 'Contributed item must NOT copy personal price');
  assert.equal(catAfter.json.items[0].notes, '', 'Contributed item must NOT copy personal notes');

  const catSecret = await demo('/api/catalog?q=私人绝密');
  assert.equal(catSecret.json.items.length, 0, 'Private item must NEVER be added to public catalog');

  const syncRes = await alice('/api/catalog/sync-mine', { method: 'POST' });
  assert.equal(syncRes.status, 200);
  assert.ok(syncRes.json.added >= 1);

  const catSecretAfterSync = await demo('/api/catalog?q=私人绝密');
  assert.equal(catSecretAfterSync.json.items.length, 0, 'sync-mine must NEVER sync private items');

  const pickedCatId = catAfter.json.items[0].id;
  const wishFromCat = await demo(`/api/catalog/${pickedCatId}/to-wishlist`, { method: 'POST' });
  assert.equal(wishFromCat.status, 201);

  const nonAdminDel = await alice(`/api/catalog/${pickedCatId}`, { method: 'DELETE' });
  assert.equal(nonAdminDel.status, 403, 'Non-admin must not delete catalog entries');

  const csvRes = await demo('/api/catalog/import-csv', {
    method: 'POST',
    body: JSON.stringify({
      csvText: '名称,品牌,品类,色系,风格,发售年份,参考价\n星辰大海 OP,Angelic Pretty,OP,晴空蓝,甜系,2025,1980\n黑糖曲奇小熊 JSK,仲夏物语,JSK,奶茶棕,甜系,2025,599\n',
    }),
  });
  assert.equal(csvRes.status, 200);
  assert.equal(csvRes.json.added, 1);
  assert.equal(csvRes.json.skipped, 1);

  // 10. Lolibrary parser + SSRF protection + batch limit
  const sampleHtml = `
    <html>
      <head>
        <meta property="og:title" content="Strawberry Whip JSK by Angelic Pretty">
        <meta property="og:image" content="https://cdn.lolibrary.org/images/TEST1234.jpeg">
      </head>
      <body>
        <h1>Strawberry Whip JSK</h1>
        <a href="https://lolibrary.org/categories/jsk">Jumper Skirt</a>
        <a href="https://lolibrary.org/colors/pink">Pink</a>
        <div>Released in 2024</div>
        <div>Originally listed for ¥29800 JPY</div>
        <img src="https://cdn.lolibrary.org/assets/favicon.png" />
        <img src="https://cdn.lolibrary.org/images/TEST5678.jpeg" />
      </body>
    </html>
  `;
  const parsed = parseLolibraryHtml(sampleHtml, 'https://lolibrary.org/items/ap-strawberry-whip-jsk');
  assert.equal(parsed.name, 'Strawberry Whip JSK');
  assert.equal(parsed.brand, 'Angelic Pretty');
  assert.equal(parsed.category, 'JSK');
  assert.equal(parsed.color, '樱花粉');
  assert.equal(parsed.release_year, '2024');
  assert.deepEqual(parsed.imageUrls, [
    'https://cdn.lolibrary.org/images/TEST1234.jpeg',
    'https://cdn.lolibrary.org/images/TEST5678.jpeg',
  ]);
  assert.throws(() => validateLolibraryItemUrl('https://evil.example.com/items/x'));

  const ssrfAttempt = await alice('/api/catalog/import-lolibrary', {
    method: 'POST',
    body: JSON.stringify({ urls: ['http://127.0.0.1:3080/lovelo/api/health'] }),
  });
  assert.equal(ssrfAttempt.status, 400);

  const tooMany = await alice('/api/catalog/import-lolibrary', {
    method: 'POST',
    body: JSON.stringify({
      urls: Array.from({ length: 11 }, (_, i) => `https://lolibrary.org/items/dress-${i}`),
    }),
  });
  assert.equal(tooMany.status, 400);

  // 11. Admin user management (RBAC, self-protection, reset password, disable/enable, delete)
  const nonAdminUsers = await alice('/api/admin/users');
  assert.equal(nonAdminUsers.status, 403, 'Non-admin must get 403 on admin user list');

  const adminUsersRes = await demo('/api/admin/users');
  assert.equal(adminUsersRes.status, 200);
  assert.ok(adminUsersRes.json.users.length >= 3);
  for (const u of adminUsersRes.json.users) {
    assert.equal('password_hash' in u, false, 'Admin user list must never leak password_hash');
  }

  const demoSelf = adminUsersRes.json.users.find((u) => u.username === 'demo');
  const aliceRecord = adminUsersRes.json.users.find((u) => u.username === 'alice_lo');
  assert.ok(demoSelf && aliceRecord);

  // Self-protection assertions
  const selfDemote = await demo(`/api/admin/users/${demoSelf.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ role: 'user' }),
  });
  assert.equal(selfDemote.status, 400);

  const selfDisable = await demo(`/api/admin/users/${demoSelf.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_disabled: true }),
  });
  assert.equal(selfDisable.status, 400);

  const selfDelete = await demo(`/api/admin/users/${demoSelf.id}`, { method: 'DELETE' });
  assert.equal(selfDelete.status, 400);

  // Reset password for alice_lo
  const resetRes = await demo(`/api/admin/users/${aliceRecord.id}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword: 'newpass456' }),
  });
  assert.equal(resetRes.status, 200);

  const aliceOldLogin = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_lo', password: 'password123' }),
  });
  assert.equal(aliceOldLogin.status, 401);

  const aliceNewLogin = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_lo', password: 'newpass456' }),
  });
  assert.equal(aliceNewLogin.status, 200);

  // Disable alice_lo -> active session invalidated & login blocked with 403
  const disableRes = await demo(`/api/admin/users/${aliceRecord.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_disabled: true }),
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.json.user.is_disabled, true);

  const aliceBlockedMe = await alice('/api/auth/me');
  assert.equal(aliceBlockedMe.status, 401);

  const aliceBlockedLogin = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_lo', password: 'newpass456' }),
  });
  assert.equal(aliceBlockedLogin.status, 403);

  // Re-enable alice_lo -> login works again
  const enableRes = await demo(`/api/admin/users/${aliceRecord.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_disabled: false }),
  });
  assert.equal(enableRes.status, 200);
  const aliceRestored = await alice('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_lo', password: 'newpass456' }),
  });
  assert.equal(aliceRestored.status, 200);

  // Delete alice_lo
  const delRes = await demo(`/api/admin/users/${aliceRecord.id}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);

  // 12. Developer feedback (user submit + admin inbox, reply & authorization)
  const anon = createCookieClient(baseUrl);
  const anonFeedback = await anon('/api/feedback');
  assert.equal(anonFeedback.status, 401);

  const momo = createCookieClient(baseUrl);
  const momoLogin = await momo('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'momo', password: '123456' }),
  });
  assert.equal(momoLogin.status, 200);

  const invalidFb = await momo('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({ category: 'suggestion', content: 'a' }),
  });
  assert.equal(invalidFb.status, 400);

  const createFb = await momo('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({
      category: 'catalog',
      content: '希望公共图鉴可以补充更多甜系小物~',
      contact: 'qq:12345',
    }),
  });
  assert.equal(createFb.status, 201);
  assert.equal(createFb.json.message.status, 'unread');
  const fbId = createFb.json.message.id;

  // Non-admin cannot patch feedback status/reply
  const forbiddenPatch = await momo(`/api/feedback/${fbId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'read' }),
  });
  assert.equal(forbiddenPatch.status, 403);

  // Admin sees unread count & message in inbox
  const unreadRes = await demo('/api/feedback/unread-count');
  assert.equal(unreadRes.status, 200);
  assert.equal(unreadRes.json.unreadCount, 1);

  const adminInbox = await demo('/api/feedback?status=unread');
  assert.equal(adminInbox.status, 200);
  assert.equal(adminInbox.json.unreadCount, 1);
  assert.ok(adminInbox.json.messages.some((m) => m.id === fbId && m.author_username === 'momo'));

  // Admin replies -> status becomes replied and unreadCount drops to 0
  const replyRes = await demo(`/api/feedback/${fbId}`, {
    method: 'PATCH',
    body: JSON.stringify({ adminReply: '收到！下周更新时会一起补上哦~' }),
  });
  assert.equal(replyRes.status, 200);
  assert.equal(replyRes.json.message.status, 'replied');
  assert.equal(replyRes.json.message.admin_reply, '收到！下周更新时会一起补上哦~');
  assert.equal(replyRes.json.unreadCount, 0);

  // Author (momo) sees only her own feedback with admin reply
  const momoList = await momo('/api/feedback');
  assert.equal(momoList.status, 200);
  assert.ok(
    momoList.json.messages.some(
      (m) => m.id === fbId && m.status === 'replied' && m.admin_reply.includes('下周更新')
    )
  );

  // Demo creates a note and momo cannot delete demo's note, while momo can delete her own
  const demoFb = await demo('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({ category: 'other', content: '管理员测试备忘录' }),
  });
  assert.equal(demoFb.status, 201);
  const demoFbId = demoFb.json.message.id;

  const momoDeleteDemo = await momo(`/api/feedback/${demoFbId}`, { method: 'DELETE' });
  assert.equal(momoDeleteDemo.status, 403);

  const momoDeleteOwn = await momo(`/api/feedback/${fbId}`, { method: 'DELETE' });
  assert.equal(momoDeleteOwn.status, 200);

  const adminDeleteNote = await demo(`/api/feedback/${demoFbId}`, { method: 'DELETE' });
  assert.equal(adminDeleteNote.status, 200);

  // 13. Universal invites + bow rewards (+5 inviter / +2 invitee) + admin adjustment
  const momoCreateInv = await momo('/api/invites', {
    method: 'POST',
    body: JSON.stringify({ max_uses: 5, note: '桃桃的邀请码' }),
  });
  assert.equal(momoCreateInv.status, 201);
  const momoCode = momoCreateInv.json.invite.code;

  // Non-admin cannot toggle someone else's invite code
  const forbidToggle = await momo('/api/invites/LOVELO2026', {
    method: 'PATCH',
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(forbidToggle.status, 403);

  // New user registers with momo's invite code
  const riko = createCookieClient(baseUrl);
  const rikoReg = await riko('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'riko_lo',
      password: 'password123',
      nickname: '莉可',
      inviteCode: momoCode,
    }),
  });
  assert.equal(rikoReg.status, 201);
  assert.equal(rikoReg.json.user.bows, 2);
  const rikoId = rikoReg.json.user.id;

  // Inviter (momo) got +5 bows & invitee (riko) got +2 bows, and both are now friends
  const momoBows = await momo('/api/bows/transactions');
  assert.equal(momoBows.status, 200);
  assert.equal(momoBows.json.bows, 5);
  assert.ok(momoBows.json.transactions.some((t) => t.reason === 'invite_reward' && t.delta === 5));

  const rikoBows = await riko('/api/bows/transactions');
  assert.equal(rikoBows.status, 200);
  assert.equal(rikoBows.json.bows, 2);
  assert.ok(rikoBows.json.transactions.some((t) => t.reason === 'invitee_reward' && t.delta === 2));

  const rikoFriends = await riko('/api/friends');
  assert.equal(rikoFriends.status, 200);
  assert.ok(rikoFriends.json.friends.some((f) => f.user.username === 'momo'));

  // Admin sees all invites with ?scope=all
  const allInvites = await demo('/api/invites?scope=all');
  assert.equal(allInvites.status, 200);
  assert.ok(allInvites.json.invites.some((i) => i.code === 'LOVELO2026'));
  assert.ok(allInvites.json.invites.some((i) => i.code === momoCode && i.creator_nickname === '桃桃布丁'));

  // Admin adjusts riko's bows (+3 -> 5, prevents negative, -2 -> 3)
  const addBows = await demo(`/api/admin/users/${rikoId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: 3, note: '活动加赠' }),
  });
  assert.equal(addBows.status, 200);
  assert.equal(addBows.json.user.bows, 5);
  assert.equal(addBows.json.user.inviter_nickname, '桃桃布丁');

  const overDeduct = await demo(`/api/admin/users/${rikoId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: -10, note: '测试超额扣减' }),
  });
  assert.equal(overDeduct.status, 400);

  const subBows = await demo(`/api/admin/users/${rikoId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: -2, note: '兑换扣减' }),
  });
  assert.equal(subBows.status, 200);
  assert.equal(subBows.json.user.bows, 3);

  // 14. Admin announcements (publish, unread fetch, mark read, repush, deactivate, delete)
  const anonAnn = await anon('/api/announcements/unread');
  assert.equal(anonAnn.status, 401);

  const nonAdminAnnCreate = await momo('/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify({ title: '越权测试', content: '不应成功' }),
  });
  assert.equal(nonAdminAnnCreate.status, 403);

  const createAnn = await demo('/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify({
      tag: '版本更新',
      title: '新版本已上线',
      content: '欢迎体验最新公告功能！',
    }),
  });
  assert.equal(createAnn.status, 201);
  const annId = createAnn.json.announcement.id;

  // Normal user (momo) receives unread announcement
  const momoUnread1 = await momo('/api/announcements/unread');
  assert.equal(momoUnread1.status, 200);
  assert.ok(momoUnread1.json.announcements.some((a) => a.id === annId && a.title === '新版本已上线'));

  // momo marks it as read -> unread list clears and admin sees read_count === 1
  const markRead = await momo(`/api/announcements/${annId}/read`, { method: 'POST' });
  assert.equal(markRead.status, 200);

  const momoUnread2 = await momo('/api/announcements/unread');
  assert.equal(momoUnread2.json.announcements.some((a) => a.id === annId), false);

  const adminListAnn = await demo('/api/admin/announcements');
  assert.equal(adminListAnn.status, 200);
  const annInAdmin = adminListAnn.json.announcements.find((a) => a.id === annId);
  assert.equal(annInAdmin.read_count, 1);

  // Admin repushes announcement -> momo sees it again
  const repushRes = await demo(`/api/admin/announcements/${annId}`, {
    method: 'PATCH',
    body: JSON.stringify({ repush: true }),
  });
  assert.equal(repushRes.status, 200);
  assert.equal(repushRes.json.announcement.revision, 2);

  const momoUnread3 = await momo('/api/announcements/unread');
  assert.ok(momoUnread3.json.announcements.some((a) => a.id === annId));

  // Admin deactivates -> hidden from unread; then delete
  const offRes = await demo(`/api/admin/announcements/${annId}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(offRes.status, 200);
  const momoUnread4 = await momo('/api/announcements/unread');
  assert.equal(momoUnread4.json.announcements.some((a) => a.id === annId), false);

  const delAnn = await demo(`/api/admin/announcements/${annId}`, { method: 'DELETE' });
  assert.equal(delAnn.status, 200);

  // 15. AI identification & admin AI settings (mock OpenAI-compatible 2-stage VLM server)
  process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP = '1';
  let mockFail = false;
  let mockUnrecognized = false;
  let mockHits = 0;
  let lastSawImageUrl = false;
  let lastStage1ImageCount = 0;
  let lastStage1SawFeedback = false;
  let lastStage2SawCandidates = false;
  const mockServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      mockHits += 1;
      if (mockFail) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'mock upstream failure' } }));
        return;
      }
      const body = JSON.parse(raw || '{}');
      const sysMsg = Array.isArray(body.messages) ? String(body.messages[0]?.content || '') : '';
      const userMsg = Array.isArray(body.messages) ? body.messages[body.messages.length - 1] : null;
      const isStage2 = sysMsg.includes('视觉查重');

      if (isStage2) {
        lastStage2SawCandidates = true;
        const promptText = Array.isArray(userMsg?.content)
          ? String(userMsg.content[0]?.text || '')
          : String(userMsg?.content || '');
        const ids = [...promptText.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
        const ranked = mockUnrecognized
          ? ids.map((id, idx) => ({
              id,
              matchLevel: idx === 0 ? 'similar' : 'unrelated',
              matchScore: idx === 0 ? 52 : 10,
            }))
          : ids.map((id, idx) => ({
              id,
              matchLevel: idx === 0 ? 'exact' : 'unrelated',
              matchScore: idx === 0 ? 92 : 12,
            }));
        const final = mockUnrecognized
          ? {
              name: '粉色碎花泡泡袖方领连衣裙 OP',
              brand: '',
              category: 'OP',
              color: '樱花粉',
              style_tag: '甜系',
              reference_price: null,
              confidence: 'medium',
              recognized: false,
              notes: '',
            }
          : {
              name: '草莓鲜奶油蛋糕 JSK',
              brand: 'Angelic Pretty',
              category: 'JSK',
              color: '樱花粉',
              style_tag: '甜系',
              reference_price: 1880,
              confidence: 'high',
              recognized: true,
              notes: '奶油蛋糕甜系柄图款',
            };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    ranked,
                    final,
                  }),
                },
              },
            ],
          }),
        );
        return;
      }

      const contentText = Array.isArray(userMsg?.content)
        ? String(userMsg.content[0]?.text || '')
        : String(userMsg?.content || '');
      lastStage1SawFeedback = contentText.includes('纠偏线索');

      if (userMsg && Array.isArray(userMsg.content)) {
        const imgParts = userMsg.content.filter(
          (p) => p?.type === 'image_url' && typeof p?.image_url?.url === 'string' && p.image_url.url.startsWith('data:image/'),
        );
        lastSawImageUrl = imgParts.length > 0;
        lastStage1ImageCount = imgParts.length;
      } else {
        lastSawImageUrl = false;
        lastStage1ImageCount = 0;
      }
      const stage1Content = mockUnrecognized
        ? {
            name: '粉色碎花泡泡袖方领连衣裙 OP',
            brand: '',
            category: 'OP',
            color: '樱花粉',
            style_tag: '甜系',
            reference_price: null,
            confidence: 'low',
            recognized: false,
            visual_features: '粉色碎花、泡泡袖、方领',
            notes: '',
            search_keywords: ['粉色 泡泡袖 连衣裙'],
          }
        : {
            name: '草莓鲜奶油蛋糕 JSK',
            brand: 'Angelic Pretty',
            category: 'JSK',
            color: '樱花粉',
            style_tag: '甜系',
            reference_price: 1880,
            confidence: 'medium',
            recognized: false,
            visual_features: '草莓蛋糕印花',
            notes: '',
            search_keywords: ['Strawberry Whip Cream JSK', 'Angelic Pretty'],
          };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  ...stage1Content,
                }),
              },
            },
          ],
        }),
      );
    });
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockAddr = mockServer.address();
  const mockBaseUrl = `http://127.0.0.1:${mockAddr.port}/v1`;
  t.after(() => {
    delete process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP;
    mockServer.close();
  });

  // Recognition evidence matrix: only reliable matches count as success
  const weakParsed = {
    name: '粉色碎花泡泡袖方领连衣裙 OP',
    confidence: 'medium',
    recognized: false,
  };
  assert.equal(
    isReliableAiIdentification({ parsed: weakParsed, candidates: [{ matchLevel: 'exact' }] }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'high', recognized: true },
    }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'high', recognized: false },
    }),
    false,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: weakParsed,
      candidates: [{ matchLevel: 'similar' }, { matchLevel: 'unrelated' }],
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    false,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'medium', recognized: false },
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '蕾丝', confidence: 'medium', recognized: false },
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    false,
  );
  const parsedNoName = parseAiJsonResponse(
    JSON.stringify({
      recognized: false,
      name: '',
      brand: '',
      category: 'OP',
      color: '樱花粉',
      style_tag: '甜系',
      confidence: 'low',
      search_keywords: ['粉色 泡泡袖 连衣裙'],
    }),
  );
  assert.equal(parsedNoName.recognized, false);
  assert.equal(parsedNoName.name, '');
  const parsedLegacyHigh = parseAiJsonResponse(
    JSON.stringify({ name: '某款 JSK', confidence: 'high' }),
  );
  assert.equal(parsedLegacyHigh.recognized, true);

  // Fresh non-admin user with 0 bows for AI tests
  const hana = createCookieClient(baseUrl);
  const hanaReg = await hana('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'hana_ai',
      password: 'password123',
      nickname: '花花',
      inviteCode: '',
    }),
  });
  assert.equal(hanaReg.status, 201);
  assert.equal(hanaReg.json.user.bows, 0);
  const hanaId = hanaReg.json.user.id;

  // Non-admin cannot access AI settings
  const nonAdminAiGet = await hana('/api/admin/ai-settings');
  assert.equal(nonAdminAiGet.status, 403);
  const nonAdminAiPut = await hana('/api/admin/ai-settings', {
    method: 'PUT',
    body: JSON.stringify({ enabled: true }),
  });
  assert.equal(nonAdminAiPut.status, 403);

  // Admin saves AI settings & masks key on GET
  const saveAiRes = await demo('/api/admin/ai-settings', {
    method: 'PUT',
    body: JSON.stringify({
      enabled: true,
      api_base_url: mockBaseUrl,
      api_key: 'sk-test-secret-9988',
      model: 'mock-vision-v1',
      bow_cost: 1,
    }),
  });
  assert.equal(saveAiRes.status, 200);
  assert.equal(saveAiRes.json.settings.has_api_key, true);
  assert.equal(saveAiRes.json.settings.api_key_masked, 'sk-t****9988');

  const getAiRes = await demo('/api/admin/ai-settings');
  assert.equal(getAiRes.status, 200);
  assert.equal(getAiRes.json.settings.api_key_masked, 'sk-t****9988');
  assert.equal(getAiRes.json.settings.api_key, undefined);

  // Admin connection test succeeds
  const testAiRes = await demo('/api/admin/ai-settings/test', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(testAiRes.status, 200);
  assert.equal(testAiRes.json.ok, true);

  // Hana has 0 bows -> rejected before hitting mock server
  const hitsBefore = mockHits;
  const zeroBowAi = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓鲜奶油蛋糕' }),
  });
  assert.equal(zeroBowAi.status, 400);
  assert.equal(mockHits, hitsBefore);

  // Grant Hana 2 bows -> name-only AI identify succeeds, returns matched catalog official image, deducts 1 bow
  const grantHana = await demo(`/api/admin/users/${hanaId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: 2, note: 'AI 测试赠送' }),
  });
  assert.equal(grantHana.status, 200);

  const aiNameRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓鲜奶油蛋糕' }),
  });
  assert.equal(aiNameRes.status, 200);
  assert.equal(aiNameRes.json.recognized, true);
  assert.equal(aiNameRes.json.result.name, '草莓鲜奶油蛋糕 JSK');
  assert.equal(aiNameRes.json.result.brand, 'Angelic Pretty');
  assert.equal(aiNameRes.json.result.category, 'JSK');
  assert.equal(aiNameRes.json.result.color, '樱花粉');
  assert.equal(aiNameRes.json.result.style_tag, '甜系');
  assert.equal(aiNameRes.json.result.reference_price, 1880);
  assert.ok(aiNameRes.json.result.images.length > 0);
  assert.ok(aiNameRes.json.matchedCatalog.length > 0);
  assert.equal(aiNameRes.json.bowsCharged, 1);
  assert.equal(aiNameRes.json.bows, 1);

  const hanaBowTx = await hana('/api/bows/transactions');
  assert.equal(hanaBowTx.status, 200);
  assert.ok(hanaBowTx.json.transactions.some((tx) => tx.reason === 'ai_identify' && tx.delta === -1));

  // Hana uploads an image and calls AI identify with imageUrl -> mock sees data URI, deducts 1 bow
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const uploadForm = new FormData();
  uploadForm.append('files', new Blob([tinyPng], { type: 'image/png' }), 'dress.png');
  const upRes = await hana('/api/upload', { method: 'POST', body: uploadForm });
  assert.equal(upRes.status, 201);
  const uploadedUrl = upRes.json.urls[0];

  const aiImgRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ imageUrls: [uploadedUrl, uploadedUrl] }),
  });
  // Second upload with 2 different images
  const uploadForm2 = new FormData();
  uploadForm2.append('files', new Blob([tinyPng], { type: 'image/png' }), 'tag.png');
  const upRes2 = await hana('/api/upload', { method: 'POST', body: uploadForm2 });
  assert.equal(upRes2.status, 201);
  const uploadedUrl2 = upRes2.json.urls[0];

  assert.equal(aiImgRes.status, 200);
  assert.equal(lastSawImageUrl, true);
  assert.equal(aiImgRes.json.result.images[0], uploadedUrl);
  assert.equal(aiImgRes.json.officialMatch, null);
  assert.equal(aiImgRes.json.bows, 0);
  assert.ok(aiImgRes.json.refineToken);
  assert.equal(aiImgRes.json.freeRetriesLeft, 1);

  // Dual image test + Stage 2 re-ranking filtering unrelated items + 1x free retry
  const grantDual = await demo(`/api/admin/users/${hanaId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: 2, note: '双图与免费重搜测试' }),
  });
  assert.equal(grantDual.status, 200);

  const dualRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓鲜奶油蛋糕', imageUrls: [uploadedUrl, uploadedUrl2] }),
  });
  assert.equal(dualRes.status, 200);
  assert.equal(dualRes.json.recognized, true);
  assert.equal(lastStage1ImageCount, 2);
  assert.equal(lastStage2SawCandidates, true);
  assert.equal(dualRes.json.result.confidence, 'high');
  assert.ok(Array.isArray(dualRes.json.candidates));
  assert.equal(dualRes.json.candidates.length, 1); // Stage 2 marked only index 0 exact, others unrelated -> filtered out
  assert.equal(dualRes.json.candidates[0].matchLevel, 'exact');
  assert.equal(dualRes.json.freeRetriesLeft, 1);
  assert.equal(dualRes.json.bows, 1);

  // Cross-user cannot hijack Hana's refineToken for a free retry
  const stolenRetry = await momo('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓鲜奶油蛋糕',
      refineToken: dualRes.json.refineToken,
      feedback: '试试盗用',
    }),
  });
  assert.equal(stolenRetry.status, 200);
  assert.equal(stolenRetry.json.bowsCharged, 1); // Momo was charged, did NOT get Hana's free retry

  // Hana uses her own refineToken -> 1st retry costs 0 bows!
  const freeRetryRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓鲜奶油蛋糕',
      imageUrls: [uploadedUrl],
      refineToken: dualRes.json.refineToken,
      feedback: '这是草莓鲜奶油蛋糕不是别的',
    }),
  });
  assert.equal(freeRetryRes.status, 200);
  assert.equal(freeRetryRes.json.recognized, true);
  assert.equal(lastStage1SawFeedback, true);
  assert.equal(freeRetryRes.json.bowsCharged, 0);
  assert.equal(freeRetryRes.json.freeRetriesLeft, 0);
  assert.equal(freeRetryRes.json.bows, 1);

  // 2nd retry on the SAME refineToken costs 1 bow normally
  const paidRetryRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓鲜奶油蛋糕',
      refineToken: dualRes.json.refineToken,
      feedback: '再核对一次',
    }),
  });
  assert.equal(paidRetryRes.status, 200);
  assert.equal(paidRetryRes.json.recognized, true);
  assert.equal(paidRetryRes.json.bowsCharged, 1);
  assert.equal(paidRetryRes.json.bows, 0);

  // Admin search-provider settings save, mask, and clear
  const saveSearchRes = await demo('/api/admin/ai-settings', {
    method: 'PUT',
    body: JSON.stringify({
      search_provider: 'serper',
      search_api_key: 'serp-secret-1234',
      public_base_url: 'https://ovochat.xyz/lovelo',
    }),
  });
  assert.equal(saveSearchRes.status, 200);
  assert.equal(saveSearchRes.json.settings.search_provider, 'serper');
  assert.equal(saveSearchRes.json.settings.has_search_api_key, true);
  assert.equal(saveSearchRes.json.settings.search_api_key_masked, 'serp****1234');
  assert.equal(saveSearchRes.json.settings.public_base_url, 'https://ovochat.xyz/lovelo');

  const clearSearchRes = await demo('/api/admin/ai-settings', {
    method: 'PUT',
    body: JSON.stringify({ search_provider: '', clear_search_api_key: true }),
  });
  assert.equal(clearSearchRes.status, 200);
  assert.equal(clearSearchRes.json.settings.has_search_api_key, false);
  assert.equal(clearSearchRes.json.settings.search_provider, '');

  // Grant Hana 1 bow -> upstream 500 error -> bows MUST NOT be deducted
  const g3 = await demo(`/api/admin/users/${hanaId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: 1, note: '失败不扣费测试' }),
  });
  assert.equal(g3.status, 200);
  mockFail = true;
  const aiFailRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '香草蕾丝' }),
  });
  assert.equal(aiFailRes.status, 502);
  const hanaAfterFail = await hana('/api/auth/me');
  assert.equal(hanaAfterFail.json.user.bows, 1);

  // Admin calling AI identify is exempt (bowsCharged === 0)
  mockFail = false;
  const demoBefore = await demo('/api/auth/me');
  const demoAiRes = await demo('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓鲜奶油蛋糕' }),
  });
  assert.equal(demoAiRes.status, 200);
  assert.equal(demoAiRes.json.recognized, true);
  assert.equal(demoAiRes.json.bowsCharged, 0);
  const demoAfter = await demo('/api/auth/me');
  assert.equal(demoAfter.json.user.bows, demoBefore.json.user.bows);

  // Unrecognized result: structured failure, no fabricated fields/candidates, no charge or ledger entry
  const aiIdentifyTxCount = (txRes) =>
    txRes.json.transactions.filter((tx) => tx.reason === 'ai_identify').length;
  const hanaTxBeforeUnrec = await hana('/api/bows/transactions');
  const hanaTxCountBeforeUnrec = aiIdentifyTxCount(hanaTxBeforeUnrec);
  const hanaBeforeUnrec = await hana('/api/auth/me');
  mockUnrecognized = true;
  const unrecRes = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓', imageUrls: [uploadedUrl] }),
  });
  assert.equal(unrecRes.status, 422);
  assert.equal(unrecRes.json.recognized, false);
  assert.equal(unrecRes.json.code, 'AI_NOT_RECOGNIZED');
  assert.match(unrecRes.json.error, /搜索失败/);
  assert.match(unrecRes.json.error, /未消耗蝴蝶结/);
  assert.equal('result' in unrecRes.json, false);
  assert.equal('candidates' in unrecRes.json, false);
  assert.equal('matchedCatalog' in unrecRes.json, false);
  assert.equal(unrecRes.json.bowsCharged, 0);
  assert.equal(unrecRes.json.bows, hanaBeforeUnrec.json.user.bows);
  assert.equal(unrecRes.json.freeRetriesLeft, 0);
  assert.equal(unrecRes.json.refineToken, undefined);
  const hanaAfterUnrec = await hana('/api/auth/me');
  assert.equal(hanaAfterUnrec.json.user.bows, hanaBeforeUnrec.json.user.bows);
  const hanaTxAfterUnrec = await hana('/api/bows/transactions');
  assert.equal(aiIdentifyTxCount(hanaTxAfterUnrec), hanaTxCountBeforeUnrec);

  // Admin failure follows the same recognition rule without any balance change
  const demoBeforeUnrec = await demo('/api/auth/me');
  const demoUnrecRes = await demo('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓', imageUrls: [uploadedUrl] }),
  });
  assert.equal(demoUnrecRes.status, 422);
  assert.equal(demoUnrecRes.json.code, 'AI_NOT_RECOGNIZED');
  assert.equal(demoUnrecRes.json.bowsCharged, 0);
  const demoAfterUnrec = await demo('/api/auth/me');
  assert.equal(demoAfterUnrec.json.user.bows, demoBeforeUnrec.json.user.bows);

  // A failed free retry must not consume the free retry; the same token can still retry for free.
  mockUnrecognized = false;
  const freshOk = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({ query: '草莓鲜奶油蛋糕', imageUrls: [uploadedUrl] }),
  });
  assert.equal(freshOk.status, 200);
  assert.equal(freshOk.json.recognized, true);
  assert.equal(freshOk.json.bowsCharged, 1);
  assert.equal(freshOk.json.bows, 0);
  assert.equal(freshOk.json.freeRetriesLeft, 1);
  const freshToken = freshOk.json.refineToken;
  assert.ok(freshToken);

  mockUnrecognized = true;
  const freeRetryFail = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓',
      imageUrls: [uploadedUrl],
      refineToken: freshToken,
      feedback: '再帮我找找看',
    }),
  });
  assert.equal(freeRetryFail.status, 422);
  assert.equal(freeRetryFail.json.code, 'AI_NOT_RECOGNIZED');
  assert.equal(freeRetryFail.json.bowsCharged, 0);
  assert.equal(freeRetryFail.json.bows, 0);
  assert.equal(freeRetryFail.json.freeRetriesLeft, 1);
  assert.equal(freeRetryFail.json.refineToken, freshToken);

  mockUnrecognized = false;
  const freeRetryStillFree = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓鲜奶油蛋糕',
      imageUrls: [uploadedUrl],
      refineToken: freshToken,
      feedback: '其实是草莓鲜奶油蛋糕',
    }),
  });
  assert.equal(freeRetryStillFree.status, 200);
  assert.equal(freeRetryStillFree.json.recognized, true);
  assert.equal(freeRetryStillFree.json.bowsCharged, 0);
  assert.equal(freeRetryStillFree.json.bows, 0);
  assert.equal(freeRetryStillFree.json.freeRetriesLeft, 0);
  assert.equal(freeRetryStillFree.json.refineToken, freshToken);

  // A failed paid retry must not deduct bows or add a transaction.
  const grantPaidFailure = await demo(`/api/admin/users/${hanaId}/bows`, {
    method: 'POST',
    body: JSON.stringify({ delta: 1, note: '付费重搜失败不扣费测试' }),
  });
  assert.equal(grantPaidFailure.status, 200);
  const hanaTxBeforePaidFail = await hana('/api/bows/transactions');
  const hanaTxCountBeforePaidFail = aiIdentifyTxCount(hanaTxBeforePaidFail);
  mockUnrecognized = true;
  const paidRetryFail = await hana('/api/ai/identify', {
    method: 'POST',
    body: JSON.stringify({
      query: '草莓',
      imageUrls: [uploadedUrl],
      refineToken: freshToken,
      feedback: '再核对一次',
    }),
  });
  assert.equal(paidRetryFail.status, 422);
  assert.equal(paidRetryFail.json.code, 'AI_NOT_RECOGNIZED');
  assert.equal(paidRetryFail.json.bowsCharged, 0);
  assert.equal(paidRetryFail.json.bows, 1);
  assert.equal(paidRetryFail.json.freeRetriesLeft, 0);
  const hanaAfterPaidFail = await hana('/api/auth/me');
  assert.equal(hanaAfterPaidFail.json.user.bows, 1);
  const hanaTxAfterPaidFail = await hana('/api/bows/transactions');
  assert.equal(aiIdentifyTxCount(hanaTxAfterPaidFail), hanaTxCountBeforePaidFail);
  mockUnrecognized = false;

  // 16. Official store URL validation & HTML/JSON parsers (Liz Lisa, Ank Rouge, DearMyLove, MA*RS)
  assert.ok(validateLolibraryItemUrl('https://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/461-6370-0'));
  assert.ok(validateLolibraryItemUrl('https://ailand-store.jp/products/ank-rouge-dress-01'));
  assert.ok(validateLolibraryItemUrl('https://dreamvs.jp/collections/dearmylove/products/536344?variant=123'));
  assert.ok(validateLolibraryItemUrl('https://lilimpark.jp/shopdetail/000000007288'));
  assert.ok(validateLolibraryItemUrl('https://www.acrotokyo.com/c/item/rf26-i19'));
  assert.ok(validateLolibraryItemUrl('https://www.kry.tokyo/items/167274287'));
  assert.ok(validateLolibraryItemUrl('https://a-am-studio.jp/collections/amilige/products/amilige-setup-01'));
  assert.throws(() => validateLolibraryItemUrl('https://www.acrotokyo.com/c/reflem'));
  assert.throws(() => validateLolibraryItemUrl('http://127.0.0.1/products/evil'));
  assert.throws(() => validateLolibraryItemUrl('https://evil.example.com/products/foo'));
  assert.throws(() => validateLolibraryItemUrl('https://www.tokyokawaiilife.jp/fs/lizlisaadmin/c/all-dresses'));

  const tklHtml = `
    <html><head>
      <meta property="og:title" content="Salon de Fraise セットアップ" />
      <meta property="og:image" content="https://lizlisaadmin.fs-storage.jp/fs2cabinet/461/461-6370-0/461-6370-0-m-01-pl.jpg" />
    </head><body>
      <div>送料3,850円以上で無料</div>
      <div>24,200円</div>
      <img src="https://lizlisaadmin.fs-storage.jp/fs2cabinet/461/461-6370-0/461-6370-0-m-01-ds.jpg" />
      <img src="https://lizlisaadmin.fs-storage.jp/fs2cabinet/461/461-6370-0/461-6370-0-m-02-pl.jpg" />
      <img src="https://evil.example.com/tracker.jpg" />
    </body></html>
  `;
  const tklParsed = parseTokyoKawaiiLifeHtml(
    tklHtml,
    'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/461-6370-0',
  );
  assert.equal(tklParsed.brand, 'Liz Lisa');
  assert.equal(tklParsed.name, 'Salon de Fraise セットアップ');
  assert.equal(tklParsed.category, 'SET');
  assert.equal(tklParsed.style_tag, '量产系');
  assert.ok(tklParsed.notes.includes('24,200 JPY'));
  assert.ok(tklParsed.imageUrls.every((u) => u.startsWith('https://lizlisaadmin.fs-storage.jp/')));
  assert.equal(tklParsed.imageUrls.length, 3);

  const ankParsed = parseShopifyProductJson(
    {
      product: {
        title: '【予約商品】Ank Rouge ピンクツイードジャンスカ',
        vendor: 'Ailand（アイランド）',
        product_type: 'ジャンパースカート',
        variants: [{ price: '13200', title: 'ピンク' }],
        images: [
          { src: 'https://cdn.shopify.com/s/files/1/1006/6096/9836/files/ank1.jpg' },
          { src: 'https://evil.example.com/bad.jpg' },
        ],
      },
    },
    'https://ailand-store.jp/products/ank-rouge-tweed-jsk',
    'ailand',
  );
  assert.equal(ankParsed.brand, 'Ank Rouge');
  assert.equal(ankParsed.name, 'Ank Rouge ピンクツイードジャンスカ');
  assert.equal(ankParsed.category, 'JSK');
  assert.equal(ankParsed.color, '樱花粉');
  assert.equal(ankParsed.style_tag, '地雷系');
  assert.deepEqual(ankParsed.imageUrls, ['https://cdn.shopify.com/s/files/1/1006/6096/9836/files/ank1.jpg']);

  const dmlParsed = parseShopifyProductJson(
    {
      product: {
        title: '【感謝祭クーポン対象】【公式サイト限定】セーラーレースアップフリルビジューセットアップ',
        vendor: 'DearMyLove',
        product_type: 'ワンピース',
        variants: [{ price: '12340', title: 'ブラック' }],
        images: [{ src: 'https://cdn.shopify.com/s/files/1/0568/5025/1938/files/536344-01.jpg' }],
      },
    },
    'https://dreamvs.jp/products/536344',
    'dreamvs',
  );
  assert.equal(dmlParsed.brand, 'DearMyLove');
  assert.equal(dmlParsed.category, 'SET');
  assert.equal(dmlParsed.color, '纯黑');
  assert.equal(dmlParsed.style_tag, '量产系');

  const marsHtml = `
    <html><head>
      <meta property="og:title" content="【MA*RS】ハートバックルリボンワンピース - BLK size-F-Ma*rs WebStore by LiLimPark" />
      <meta property="og:image" content="https://makeshop-multi-images.akamaized.net/lilimpark/itemimages/0001.jpg" />
    </head><body>
      <div>9,790円</div>
      <img src="https://gigaplus.makeshop.jp/lilimpark/banner.jpg" />
    </body></html>
  `;
  const marsParsed = parseLilimparkHtml(marsHtml, 'https://lilimpark.jp/shopdetail/000000007288');
  assert.equal(marsParsed.brand, 'MA*RS');
  assert.equal(marsParsed.name, 'ハートバックルリボンワンピース - BLK');
  assert.equal(marsParsed.category, 'OP');
  assert.equal(marsParsed.style_tag, '地雷系');
  assert.deepEqual(marsParsed.imageUrls, ['https://makeshop-multi-images.akamaized.net/lilimpark/itemimages/0001.jpg']);

  const acroHtml = `
    <html><head>
      <meta property="og:title" content="REFLEM【レフレム】クロスラインストーンダメージデニムキャップ/全3色" />
    </head><body>
      <span class="fs-c-price__value">6,490</span>
      <img src="https://acrotokyo.itembox.cloud/product/028/000000002855/000000002855-01.jpg?size&#x3D;xs&amp;w&#x3D;MTAw" />
      <img src="https://acrotokyo.itembox.cloud/product/028/000000002855/000000002855-01.jpg?size&#x3D;xl&amp;w&#x3D;MTIwMA" />
      <img src="https://acrotokyo.itembox.cloud/item/acro.png" />
    </body></html>
  `;
  const acroParsed = parseAcroTokyoHtml(acroHtml, 'https://www.acrotokyo.com/c/item/rf26-i19');
  assert.equal(acroParsed.brand, 'REFLEM');
  assert.equal(acroParsed.name, 'クロスラインストーンダメージデニムキャップ');
  assert.equal(acroParsed.category, 'KC');
  assert.equal(acroParsed.style_tag, '地雷系');
  assert.ok(acroParsed.notes.includes('6,490 JPY'));
  assert.equal(
    acroParsed.imageUrls[0],
    'https://acrotokyo.itembox.cloud/product/028/000000002855/000000002855-01.jpg?size=xl&w=MTIwMA',
  );

  const kryHtml = `
    <html><head>
      <meta property="og:title" content="【予約】「BRISTLE」ハーネスリュック | KRY clothing " />
      <meta property="og:image" content="https://baseec-img-mng.akamaized.net/images/item/origin/a35d5ecc.jpg?imformat=generic" />
    </head><body>
      <div>¥15,000</div>
      <img src="https://baseec-img-mng.akamaized.net/images/item/origin/adfe0e54.jpg" />
    </body></html>
  `;
  const kryParsed = parseKryBaseHtml(kryHtml, 'https://www.kry.tokyo/items/167274287');
  assert.equal(kryParsed.brand, 'KRY clothing');
  assert.equal(kryParsed.name, '「BRISTLE」ハーネスリュック');
  assert.equal(kryParsed.category, 'ACCESSORY');
  assert.equal(kryParsed.style_tag, '地雷系');
  assert.ok(kryParsed.notes.includes('15,000 JPY'));
  assert.equal(kryParsed.imageUrls.length, 2);

  const amiligeParsed = parseShopifyProductJson(
    {
      product: {
        title: 'ネクタイ付きブラウス＆フリルパンツセットアップ',
        vendor: 'Amilige',
        product_type: 'セットアップ',
        variants: [{ price: '16280', title: 'ブラック' }],
        images: [{ src: 'https://cdn.shopify.com/s/files/1/0490/3970/4226/files/amilige1.jpg' }],
      },
    },
    'https://a-am-studio.jp/collections/amilige/products/amilige-setup-01',
    'amilige',
  );
  assert.equal(amiligeParsed.brand, 'Amilige');
  assert.equal(amiligeParsed.category, 'SET');
  assert.equal(amiligeParsed.color, '纯黑');
  assert.equal(amiligeParsed.style_tag, '地雷系');
  assert.deepEqual(amiligeParsed.imageUrls, ['https://cdn.shopify.com/s/files/1/0490/3970/4226/files/amilige1.jpg']);

  // 17. Timed signup bonus promotion (7-day +10 bows without invite code; +12 with invite code; 0 after expiry)
  const promoInitial = await anon('/api/auth/promo');
  assert.equal(promoInitial.status, 200);
  assert.equal(promoInitial.json.active, false);

  const sevenDaysAhead = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO app_settings (key, value) VALUES ('signup_bonus_bows', '10') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  db.prepare("INSERT INTO app_settings (key, value) VALUES ('signup_bonus_until', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(sevenDaysAhead);

  const promoActive = await anon('/api/auth/promo');
  assert.equal(promoActive.status, 200);
  assert.equal(promoActive.json.active, true);
  assert.equal(promoActive.json.bonus_bows, 10);

  const promoPlain = createCookieClient(baseUrl);
  const promoPlainReg = await promoPlain('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'promo_plain',
      password: 'password123',
      nickname: '福利萌新',
      inviteCode: '',
    }),
  });
  assert.equal(promoPlainReg.status, 201);
  assert.equal(promoPlainReg.json.user.bows, 10);

  const promoPlainTx = await promoPlain('/api/bows/transactions');
  assert.equal(promoPlainTx.status, 200);
  assert.ok(
    promoPlainTx.json.transactions.some(
      (tx) => tx.reason === 'signup_promo' && tx.delta === 10 && tx.balance_after === 10,
    ),
  );

  const promoInvited = createCookieClient(baseUrl);
  const promoInvitedReg = await promoInvited('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'promo_invited',
      password: 'password123',
      nickname: '受邀福利',
      inviteCode: momoCode,
    }),
  });
  assert.equal(promoInvitedReg.status, 201);
  assert.equal(promoInvitedReg.json.user.bows, 12);

  const promoInvitedTx = await promoInvited('/api/bows/transactions');
  assert.equal(promoInvitedTx.status, 200);
  assert.ok(
    promoInvitedTx.json.transactions.some(
      (tx) => tx.reason === 'signup_promo' && tx.delta === 10 && tx.balance_after === 10,
    ),
  );
  assert.ok(
    promoInvitedTx.json.transactions.some(
      (tx) => tx.reason === 'invitee_reward' && tx.delta === 2 && tx.balance_after === 12,
    ),
  );

  db.prepare("UPDATE app_settings SET value = '2020-01-01T00:00:00.000Z' WHERE key = 'signup_bonus_until'").run();
  const promoExpiredCheck = await anon('/api/auth/promo');
  assert.equal(promoExpiredCheck.json.active, false);

  const promoExpiredUser = createCookieClient(baseUrl);
  const promoExpiredReg = await promoExpiredUser('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: 'promo_expired',
      password: 'password123',
      nickname: '过期测试',
      inviteCode: '',
    }),
  });
  assert.equal(promoExpiredReg.status, 201);
  assert.equal(promoExpiredReg.json.user.bows, 0);

  // 18. AI brand routing & official store search result link extraction
  assert.deepEqual(selectOfficialImageSources('Liz Lisa'), ['tokyokawaiilife']);
  assert.deepEqual(selectOfficialImageSources('REFLEM'), ['acrotokyo']);
  assert.deepEqual(selectOfficialImageSources('DimMoire'), ['acrotokyo']);
  assert.deepEqual(selectOfficialImageSources('GALFY'), ['acrotokyo']);
  assert.deepEqual(selectOfficialImageSources('TRAVAS TOKYO'), ['acrotokyo']);
  assert.deepEqual(selectOfficialImageSources('KRY clothing'), ['kry']);
  assert.deepEqual(selectOfficialImageSources('MA*RS'), ['lilimpark']);
  assert.deepEqual(selectOfficialImageSources('Princess Melody'), ['lilimpark']);
  assert.deepEqual(selectOfficialImageSources('Angelic Pretty'), ['lolibrary']);
  assert.deepEqual(selectOfficialImageSources(''), ['lolibrary']);
  assert.deepEqual(selectOfficialImageSources('', 'DimMoire パーカー'), ['acrotokyo']);
  assert.deepEqual(selectOfficialImageSources('', 'liz lisa セットアップ'), ['tokyokawaiilife']);

  assert.deepEqual(
    extractStoreSearchProductUrls(
      'lolibrary',
      `<a href="https://lolibrary.org/items/ap-sugar-jsk">A</a><a href="https://lolibrary.org/items/ap-sugar-jsk">Dup</a>`,
    ),
    ['https://lolibrary.org/items/ap-sugar-jsk'],
  );
  assert.deepEqual(
    extractStoreSearchProductUrls(
      'tokyokawaiilife',
      `<a href="https://www.tokyokawaiilife.jp/fs/lizlisaadmin/c/all-dresses">Cat</a>
       <a href="https://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/461-6370-0">Item1</a>
       <a href="/fs/lizlisaadmin/461-6370-0">Item1Dup</a>
       <a href="/fs/lizlisaadmin/all-dresses/361-6251-0">Item2</a>`,
    ),
    [
      'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/461-6370-0',
      'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/461-6370-0',
      'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/361-6251-0',
    ],
  );
  assert.deepEqual(
    extractStoreSearchProductUrls(
      'acrotokyo',
      `<a href="/c/item/outer/blouson">Cat</a>
       <a href="/c/item/dim26-020blk">Dim</a>
       <a href="https://www.acrotokyo.com/c/item/rf26-h18">Ref</a>
       <a href="/c/item/rf26-h18">RefDup</a>`,
    ),
    [
      'https://www.acrotokyo.com/c/item/dim26-020blk',
      'https://www.acrotokyo.com/c/item/rf26-h18',
    ],
  );
  assert.deepEqual(
    extractStoreSearchProductUrls(
      'kry',
      `<a href="https://www.kry.tokyo/items/167109617">1</a><a href="/items/167109617">Dup</a>`,
    ),
    ['https://www.kry.tokyo/items/167109617'],
  );
  assert.deepEqual(
    extractStoreSearchProductUrls(
      'lilimpark',
      `<a href=/shop/shopdetail.html?brandcode=000000007379&search=MA&sort=>1</a>
       <a href="https://lilimpark.jp/shopdetail/000000007379">Dup</a>
       <a href="https://lilimpark.jp/shopdetail/000000007330">2</a>`,
    ),
    [
      'https://lilimpark.jp/shopdetail/000000007379',
      'https://lilimpark.jp/shopdetail/000000007330',
    ],
  );

  // 19. Multi-candidate store search card extraction + web search parsers + SSRF guards
  const tklCardHtml = `
    <div class="gl_Item">
      <a href="https://www.tokyokawaiilife.jp/fs/lizlisaadmin/461-6370-0"><img src="https://lizlisaadmin.fs-storage.jp/fs2cabinet/461/461-6370-0/461-6370-0-m-01-ll.jpg" /></a>
      <h2 class="itemGroup"><a href="https://www.tokyokawaiilife.jp/fs/lizlisaadmin/461-6370-0">Salon de Fraise セットアップ</a></h2>
      <span class="itemPrice">24,200円</span>
    </div>`;
  const tklCards = extractStoreSearchCandidates('tokyokawaiilife', tklCardHtml);
  assert.equal(tklCards.length, 1);
  assert.equal(tklCards[0].title, 'Salon de Fraise セットアップ');
  assert.equal(tklCards[0].priceText, '24,200円');

  const acroCardHtml = `
    <div class="fs-c-productListItem" data-product-id="2718">
      <a href="/c/item/rf26-h18"><img data-layzr="https://acrotokyo.itembox.cloud/product/027/000000002718/000000002718-37.jpg?size&#x3D;m" /></a>
      <h3 class="fs-c-productNameHeading">REFLEM ハーネスパーカー</h3>
      <span class="fs-c-price__value">17,380</span>
    </div>`;
  const acroCards = extractStoreSearchCandidates('acrotokyo', acroCardHtml);
  assert.equal(acroCards.length, 1);
  assert.equal(acroCards[0].brand, 'REFLEM');
  assert.equal(acroCards[0].imageUrl, 'https://acrotokyo.itembox.cloud/product/027/000000002718/000000002718-37.jpg?size=m');

  const kryCardHtml = `
    <div class="item"><a href="https://www.kry.tokyo/items/145269909">
      <div class="item-image">
        <img data-src="https://baseec-img-mng.akamaized.net/images/item/origin/d0c6.jpg?q=90" alt="【即納】「ピカピカロンT」" />
      </div>
      <div class="item-title">【即納】「ピカピカロンT」</div>
      <div class="item-price"><span class="price">JPY 11,550</span></div>
    </a></div>`;
  const kryCards = extractStoreSearchCandidates('kry', kryCardHtml);
  assert.equal(kryCards.length, 1);
  assert.equal(kryCards[0].title, '「ピカピカロンT」');
  assert.equal(kryCards[0].priceText, '11,550円');

  const lilimCardHtml = `
    <div class="innerBox">
      <a href=/shop/shopdetail.html?brandcode=000000007379&search=MA><img src="https://makeshop-multi-images.akamaized.net/lilimpark/itemimages/000000007379_pfzlr5i.jpg"></a>
      <p class="name"><a href=/shop/shopdetail.html?brandcode=000000007379>【MA*RS】ショートファーブルゾン - ブラック size-F</a></p>
      <p class="price">16,500円</p>
    </div>`;
  const lilimCards = extractStoreSearchCandidates('lilimpark', lilimCardHtml);
  assert.equal(lilimCards.length, 1);
  assert.equal(lilimCards[0].brand, 'MA*RS');
  assert.equal(lilimCards[0].url, 'https://lilimpark.jp/shopdetail/000000007379');

  const loliCardHtml = `
    <div class="card">
      <img src="https://cdn.lolibrary.org/uploads/item-1.jpg" />
      <a href="https://lolibrary.org/items/indie-sherry-baby-strawberry-newspaper-jsk">Strawberry Newspaper JSK</a>
    </div>`;
  const loliCards = extractStoreSearchCandidates('lolibrary', loliCardHtml);
  assert.equal(loliCards.length, 1);
  assert.equal(loliCards[0].imageUrl, 'https://cdn.lolibrary.org/uploads/item-1.jpg');

  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  await assert.rejects(() => validatePublicHttpsUrl('http://example.com/a.jpg'));
  await assert.rejects(() => validatePublicHttpsUrl('https://127.0.0.1/a.jpg'));
  await assert.rejects(() => validatePublicHttpsUrl('https://localhost/a.jpg'));

  const serperParsed = parseSerperLensResponse({
    organic: [
      {
        title: '仲夏物语 甜美草莓茶会 JSK',
        link: 'https://example.com/item/1',
        source: 'Taobao',
        imageUrl: 'https://img.example.com/1.jpg',
      },
    ],
  });
  assert.equal(serperParsed.length, 1);
  assert.equal(serperParsed[0].origin, 'web_lens');

  const serpApiParsed = parseSerpApiLensResponse({
    visual_matches: [
      {
        title: 'Angelic Pretty Strawberry JSK',
        link: 'https://lolibrary.org/items/ap-1',
        source: 'Lolibrary',
        thumbnail: 'https://encrypted-tbn0.gstatic.com/images?q=1',
      },
    ],
  });
  assert.equal(serpApiParsed.length, 1);

  const searchApiParsed = parseSearchApiLensResponse({
    visual_matches: [
      {
        title: 'Liz Lisa Salon de Fraise Setup',
        link: 'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/461-6370-0',
        source: 'tokyokawaiilife',
        image: { link: 'https://lizlisaadmin.fs-storage.jp/a.jpg' },
      },
    ],
  });
  assert.equal(searchApiParsed.length, 1);

  // 20. DreamVS (梦展望 / DearMyLove) brand routing, Boost search parser & product parser
  assert.deepEqual(selectOfficialImageSources('DearMyLove'), ['dreamvs']);
  assert.deepEqual(selectOfficialImageSources('梦展望'), ['dreamvs']);
  assert.deepEqual(selectOfficialImageSources('', '梦展望 蝴蝶结连衣裙'), ['dreamvs']);

  const dreamvsSearchCands = extractDreamvsSearchCandidates({
    products: [
      {
        title: 'ガウンワンピース',
        handle: '529836',
        vendor: 'Newlyme',
        price_min: 3990,
        images_info: [{ src: 'https://cdn.shopify.com/s/files/1/0568/5025/1938/files/529836-01.jpg' }],
      },
      {
        title: '【感謝祭クーポン対象】バルーン袖リボンリボンワンピース',
        handle: '531127',
        vendor: 'DearMyLove',
        price_min: 6990,
        images_info: [{ src: 'https://cdn.shopify.com/s/files/1/0568/5025/1938/files/531127-01.jpg' }],
      },
    ],
  });
  assert.equal(dreamvsSearchCands.length, 2);
  assert.equal(dreamvsSearchCands[0].brand, 'DearMyLove'); // Girly line ranked ahead of Newlyme
  assert.equal(dreamvsSearchCands[0].title, 'バルーン袖リボンリボンワンピース');
  assert.equal(dreamvsSearchCands[0].url, 'https://dreamvs.jp/products/531127');

  const dmlBoostParsed = parseDreamvsBoostProduct(
    {
      title: '【感謝祭クーポン対象】バルーン袖リボンリボンワンピース',
      handle: '531127',
      vendor: 'DearMyLove',
      product_type: 'ワンピース',
      price_min: 6990,
      tags: ['量産型'],
      images_info: [{ src: 'https://cdn.shopify.com/s/files/1/0568/5025/1938/files/531127-01.jpg' }],
    },
    'https://dreamvs.jp/products/531127',
  );
  assert.equal(dmlBoostParsed.brand, 'DearMyLove');
  assert.equal(dmlBoostParsed.category, 'OP');
  assert.equal(dmlBoostParsed.style_tag, '量产系');
  assert.ok(dmlBoostParsed.notes.includes('6990 JPY'));
  assert.equal(dmlBoostParsed.imageUrls.length, 1);

  const diableBoostParsed = parseDreamvsBoostProduct(
    {
      title: '裾ドロストオーバーサイズ合皮ブルゾン',
      handle: '535779',
      vendor: 'Diable baiser',
      product_type: 'アウター',
      price_min: 7990,
      images: { '1': 'https://cdn.shopify.com/s/files/1/0568/5025/1938/files/535779-01.jpg' },
    },
    'https://dreamvs.jp/products/535779',
  );
  assert.equal(diableBoostParsed.brand, 'Diable baiser');
  assert.equal(diableBoostParsed.style_tag, '地雷系');
  assert.equal(diableBoostParsed.imageUrls.length, 1);

  // 21. Orphan upload cleanup & optional pagination on /api/items and /api/catalog
  const pagedItems = await demo('/api/items?page=1&pageSize=2');
  assert.equal(pagedItems.status, 200);
  assert.equal(pagedItems.json.page, 1);
  assert.equal(pagedItems.json.pageSize, 2);
  assert.ok(pagedItems.json.items.length <= 2);
  assert.equal(typeof pagedItems.json.total, 'number');
  assert.equal(typeof pagedItems.json.hasMore, 'boolean');

  const pagedCatalog = await demo('/api/catalog?page=1&pageSize=2');
  assert.equal(pagedCatalog.status, 200);
  assert.equal(pagedCatalog.json.page, 1);
  assert.equal(pagedCatalog.json.pageSize, 2);
  assert.ok(pagedCatalog.json.items.length <= 2);
  assert.equal(typeof pagedCatalog.json.total, 'number');
  assert.equal(typeof pagedCatalog.json.hasMore, 'boolean');

  const keepRefName = 'keep-ref.png';
  const freshOrphanName = 'fresh-orphan.jpg';
  const oldOrphanName = 'old-orphan.jpg';
  fs.writeFileSync(path.join(uploadsDir, keepRefName), 'ref');
  fs.writeFileSync(path.join(uploadsDir, freshOrphanName), 'fresh');
  fs.writeFileSync(path.join(uploadsDir, oldOrphanName), 'old');
  const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
  fs.utimesSync(path.join(uploadsDir, oldOrphanName), oldDate, oldDate);
  db.prepare("UPDATE users SET avatar_url = ? WHERE username = 'demo'").run(`/uploads/${keepRefName}`);

  const cleanupRes = cleanupOrphanUploads(db, uploadsDir, { maxAgeMs: 24 * 60 * 60 * 1000 });
  assert.ok(cleanupRes.deletedFiles.includes(oldOrphanName));
  assert.equal(cleanupRes.deletedFiles.includes(keepRefName), false);
  assert.equal(cleanupRes.deletedFiles.includes(freshOrphanName), false);
  assert.equal(fs.existsSync(path.join(uploadsDir, keepRefName)), true);
  assert.equal(fs.existsSync(path.join(uploadsDir, freshOrphanName)), true);
  assert.equal(fs.existsSync(path.join(uploadsDir, oldOrphanName)), false);
});
