import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../dist/server/app.js';
import { createDatabase } from '../dist/server/db.js';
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

async function registerUser(baseUrl, username, nickname) {
  const client = createCookieClient(baseUrl);
  const res = await client('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      password: 'password123',
      nickname,
      inviteCode: '',
    }),
  });
  assert.equal(res.status, 201, `register ${username} failed: ${JSON.stringify(res.json)}`);
  return { client, user: res.json.user };
}

async function makeFriends(clientA, userA, clientB, userB) {
  const reqRes = await clientA('/api/friends/request', {
    method: 'POST',
    body: JSON.stringify({ query: userB.friend_code }),
  });
  assert.equal(reqRes.status, 201);
  const listB = await clientB('/api/friends');
  const incoming = listB.json.incomingRequests.find((r) => r.user.id === userA.id);
  assert.ok(incoming, 'expected incoming friend request');
  const acceptRes = await clientB(`/api/friends/${incoming.friendship_id}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptRes.status, 200);
}

test('Friend guestbook, whispers, pinning, item comment replies, and notifications', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-guestbook-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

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

  const alice = await registerUser(baseUrl, 'gb_alice', '爱丽丝');
  const bob = await registerUser(baseUrl, 'gb_bob', '波波');
  const carol = await registerUser(baseUrl, 'gb_carol', '卡罗尔');
  const stranger = await registerUser(baseUrl, 'gb_stranger', '路人');

  await makeFriends(bob.client, bob.user, alice.client, alice.user);
  await makeFriends(carol.client, carol.user, alice.client, alice.user);

  // 1. Non-friend blocked from viewing/posting on Alice's guestbook
  const strangerGet = await stranger.client(`/api/friends/${alice.user.id}/guestbook`);
  assert.equal(strangerGet.status, 403);
  const strangerPost = await stranger.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({ content: '想偷偷留言' }),
  });
  assert.equal(strangerPost.status, 403);

  // 2. Bob posts a public message on Alice's guestbook -> Alice gets unread notification
  const bobMsgRes = await bob.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({ content: '爱丽丝的新裙子好可爱！' }),
  });
  assert.equal(bobMsgRes.status, 201);
  const bobMsg = bobMsgRes.json.message;
  assert.equal(bobMsg.is_private, false);
  assert.equal(bobMsg.is_pinned, false);

  const aliceUnread1 = await alice.client('/api/notifications/unread-count');
  assert.equal(aliceUnread1.status, 200);
  assert.equal(aliceUnread1.json.unreadMessages, 1);
  assert.equal(aliceUnread1.json.totalBadge, 1);

  const aliceNotifs1 = await alice.client('/api/notifications');
  assert.equal(aliceNotifs1.json.notifications[0].kind, 'guestbook_new');
  assert.equal(aliceNotifs1.json.notifications[0].actor_id, bob.user.id);

  // 3. Carol replies to Bob's message, then Bob replies to Carol's reply (flattens to root)
  const carolReplyRes = await carol.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({
      content: '我也觉得超好看！',
      parent_id: bobMsg.id,
      reply_to_user_id: bob.user.id,
    }),
  });
  assert.equal(carolReplyRes.status, 201);
  const carolReply = carolReplyRes.json.message;
  assert.equal(carolReply.parent_id, bobMsg.id);
  assert.equal(carolReply.reply_to_user_id, bob.user.id);
  assert.equal(carolReply.reply_to_nickname, '波波');

  const bobReplyRes = await bob.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({
      content: '下次一起约茶会！',
      parent_id: carolReply.id,
      reply_to_user_id: carol.user.id,
    }),
  });
  assert.equal(bobReplyRes.status, 201);
  const bobReply = bobReplyRes.json.message;
  assert.equal(bobReply.parent_id, bobMsg.id);
  assert.equal(bobReply.reply_to_user_id, carol.user.id);
  assert.equal(bobReply.reply_to_nickname, '卡罗尔');

  // Verify Bob didn't self-notify, Carol got notified for Bob's reply
  const carolUnread = await carol.client('/api/notifications/unread-count');
  assert.equal(carolUnread.json.unreadMessages, 1);

  const bobUnread = await bob.client('/api/notifications/unread-count');
  assert.equal(bobUnread.json.unreadMessages, 1); // only Carol's reply

  // 4. Whisper isolation: Bob sends private message to Alice
  const whisperRes = await bob.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({ content: '悄悄告诉你一个惊喜', is_private: true }),
  });
  assert.equal(whisperRes.status, 201);
  const whisper = whisperRes.json.message;
  assert.equal(whisper.is_private, true);

  // Alice and Bob see whisper; Carol does NOT
  const aliceBoard = await alice.client(`/api/friends/${alice.user.id}/guestbook`);
  const bobBoard = await bob.client(`/api/friends/${alice.user.id}/guestbook`);
  const carolBoard = await carol.client(`/api/friends/${alice.user.id}/guestbook`);
  assert.ok(aliceBoard.json.messages.some((m) => m.id === whisper.id));
  assert.ok(bobBoard.json.messages.some((m) => m.id === whisper.id));
  assert.ok(!carolBoard.json.messages.some((m) => m.id === whisper.id));

  // Carol gets 403 trying to reply to whisper
  const carolHackReply = await carol.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({ content: '偷看', parent_id: whisper.id }),
  });
  assert.equal(carolHackReply.status, 403);

  // Alice replies to whisper -> inherits is_private = true and stays hidden from Carol
  const aliceWhisperReply = await alice.client(`/api/friends/${alice.user.id}/guestbook`, {
    method: 'POST',
    body: JSON.stringify({ content: '收到啦！好期待', parent_id: whisper.id }),
  });
  assert.equal(aliceWhisperReply.status, 201);
  assert.equal(aliceWhisperReply.json.message.is_private, true);
  const carolBoardAfter = await carol.client(`/api/friends/${alice.user.id}/guestbook`);
  assert.ok(!carolBoardAfter.json.messages.some((m) => m.id === whisper.id));

  // 5. Pin / unpin permissions and ordering
  const bobPin = await bob.client(`/api/guestbook/${bobMsg.id}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ pinned: true }),
  });
  assert.equal(bobPin.status, 403);

  const pinReply = await alice.client(`/api/guestbook/${carolReply.id}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ pinned: true }),
  });
  assert.equal(pinReply.status, 400);

  const alicePin = await alice.client(`/api/guestbook/${bobMsg.id}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ pinned: true }),
  });
  assert.equal(alicePin.status, 200);
  assert.equal(alicePin.json.is_pinned, true);

  const aliceBoardPinned = await alice.client(`/api/friends/${alice.user.id}/guestbook`);
  assert.equal(aliceBoardPinned.json.messages[0].id, bobMsg.id);

  // 6. Delete permissions & cascade
  const carolDel = await carol.client(`/api/guestbook/${bobMsg.id}`, { method: 'DELETE' });
  assert.equal(carolDel.status, 403);

  const aliceDel = await alice.client(`/api/guestbook/${bobMsg.id}`, { method: 'DELETE' });
  assert.equal(aliceDel.status, 200);
  const leftoverReplies = db
    .prepare('SELECT COUNT(*) AS cnt FROM guestbook_messages WHERE parent_id = ?')
    .get(bobMsg.id);
  assert.equal(Number(leftoverReplies.cnt), 0);
  const leftoverNotifs = db
    .prepare('SELECT COUNT(*) AS cnt FROM social_notifications WHERE guestbook_root_id = ?')
    .get(bobMsg.id);
  assert.equal(Number(leftoverNotifs.cnt), 0);

  // 7. Item comments reply upgrade
  const itemRes = await alice.client('/api/items', {
    method: 'POST',
    body: JSON.stringify({
      name: '茶会草莓裙',
      brand: 'Baby',
      category: 'JSK',
      status: 'owned',
      is_private: false,
    }),
  });
  assert.equal(itemRes.status, 201);
  const itemId = itemRes.json.item.id;

  const rootCommentRes = await bob.client(`/api/items/${itemId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content: '这件绝版了！' }),
  });
  assert.equal(rootCommentRes.status, 201);
  const rootComment = rootCommentRes.json.comment;

  const replyCommentRes = await carol.client(`/api/items/${itemId}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      content: '我也想收同款！',
      parent_id: rootComment.id,
      reply_to_user_id: bob.user.id,
    }),
  });
  assert.equal(replyCommentRes.status, 201);
  assert.equal(replyCommentRes.json.comment.parent_id, rootComment.id);
  assert.equal(replyCommentRes.json.comment.reply_to_nickname, '波波');

  const detailRes = await alice.client(`/api/items/${itemId}`);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.json.comments.length, 2);
  assert.equal(detailRes.json.comments[1].parent_id, rootComment.id);
  assert.equal(detailRes.json.comments[1].reply_to_nickname, '波波');

  const commentsListRes = await alice.client(`/api/items/${itemId}/comments`);
  assert.equal(commentsListRes.status, 200);
  assert.equal(commentsListRes.json.comments.length, 2);
  assert.equal(commentsListRes.json.comments[1].reply_to_nickname, '波波');

  // 8. Mark single notification read & mark all read
  const aliceNotifs2 = await alice.client('/api/notifications');
  assert.ok(aliceNotifs2.json.unreadCount >= 2);
  const firstNotifId = aliceNotifs2.json.notifications[0].id;
  const readOne = await alice.client(`/api/notifications/${firstNotifId}/read`, { method: 'POST' });
  assert.equal(readOne.status, 200);
  assert.equal(readOne.json.unreadCount, aliceNotifs2.json.unreadCount - 1);

  const readAll = await alice.client('/api/notifications/read-all', { method: 'POST' });
  assert.equal(readAll.status, 200);
  assert.equal(readAll.json.unreadCount, 0);

  const finalBadge = await alice.client('/api/notifications/unread-count');
  assert.equal(finalBadge.json.unreadMessages, 0);
  assert.equal(finalBadge.json.totalBadge, 0);
});

test('Migration adds parent_id and reply_to_user_id to legacy item_comments table', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-legacy-db-'));
  const dbPath = path.join(tmpDir, 'legacy.db');
  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Seed a legacy schema without parent_id/reply_to_user_id
  const { DatabaseSync } = await import('node:sqlite');
  const legacy = new DatabaseSync(dbPath);
  legacy.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, nickname TEXT NOT NULL, avatar_url TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', friend_code TEXT UNIQUE NOT NULL, share_slug TEXT UNIQUE NOT NULL, public_share_enabled INTEGER NOT NULL DEFAULT 1, hide_prices_from_friends INTEGER NOT NULL DEFAULT 0, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE wardrobe_items (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'owned', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE item_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, user_id INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  legacy.close();

  const migrated = createDatabase(dbPath);
  const cols = migrated.prepare('PRAGMA table_info(item_comments)').all().map((c) => c.name);
  assert.ok(cols.includes('parent_id'));
  assert.ok(cols.includes('reply_to_user_id'));
  migrated.close();
});

test('Coords likes, 2-level comment replies, notifications, privacy, and legacy migration', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lovelo-coord-social-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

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

  const alice = await registerUser(baseUrl, 'co_alice', '爱丽丝');
  const bob = await registerUser(baseUrl, 'co_bob', '波波');
  const carol = await registerUser(baseUrl, 'co_carol', '卡罗尔');

  await makeFriends(bob.client, bob.user, alice.client, alice.user);
  await makeFriends(carol.client, carol.user, alice.client, alice.user);

  // Public & private coords
  const pubCoordRes = await alice.client('/api/coords', {
    method: 'POST',
    body: JSON.stringify({ title: '周日茶会穿搭', occasion: '茶会', notes: '粉白配', is_private: false }),
  });
  assert.equal(pubCoordRes.status, 201);
  const pubCoordId = pubCoordRes.json.coord.id;

  const privCoordRes = await alice.client('/api/coords', {
    method: 'POST',
    body: JSON.stringify({ title: '私密试穿', is_private: true }),
  });
  assert.equal(privCoordRes.status, 201);
  const privCoordId = privCoordRes.json.coord.id;

  // Private coord rejects friend like/comment
  const privLike = await bob.client(`/api/coords/${privCoordId}/like`, { method: 'POST' });
  assert.equal(privLike.status, 404);
  const privComment = await bob.client(`/api/coords/${privCoordId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content: '想看' }),
  });
  assert.equal(privComment.status, 404);

  // Bob likes public coord -> counts update on friend wardrobe
  const likeRes = await bob.client(`/api/coords/${pubCoordId}/like`, { method: 'POST' });
  assert.equal(likeRes.status, 200);
  assert.equal(likeRes.json.liked, true);
  assert.equal(likeRes.json.like_count, 1);

  const bobViewWardrobe = await bob.client(`/api/friends/${alice.user.id}/wardrobe`);
  const bobSeenCoord = bobViewWardrobe.json.coords.find((c) => c.id === pubCoordId);
  assert.equal(bobSeenCoord.like_count, 1);
  assert.equal(bobSeenCoord.liked_by_me, true);

  // Bob comments -> Carol replies to Bob -> Bob replies to Carol (flattens to root)
  const rootRes = await bob.client(`/api/coords/${pubCoordId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content: '这套搭配太甜了！' }),
  });
  assert.equal(rootRes.status, 201);
  const rootComment = rootRes.json.comment;

  const carolRepRes = await carol.client(`/api/coords/${pubCoordId}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      content: '附议，鞋袜配得也好好',
      parent_id: rootComment.id,
      reply_to_user_id: bob.user.id,
    }),
  });
  assert.equal(carolRepRes.status, 201);
  const carolRep = carolRepRes.json.comment;
  assert.equal(carolRep.parent_id, rootComment.id);
  assert.equal(carolRep.reply_to_nickname, '波波');

  const bobRepRes = await bob.client(`/api/coords/${pubCoordId}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      content: '谢谢你~',
      parent_id: carolRep.id,
      reply_to_user_id: carol.user.id,
    }),
  });
  assert.equal(bobRepRes.status, 201);
  assert.equal(bobRepRes.json.comment.parent_id, rootComment.id);
  assert.equal(bobRepRes.json.comment.reply_to_nickname, '卡罗尔');

  // Notifications created for Alice (coord_comment & coord_comment_reply)
  const aliceNotifs = await alice.client('/api/notifications');
  assert.ok(aliceNotifs.json.notifications.some((n) => n.kind === 'coord_comment' && n.coord_id === pubCoordId));
  assert.ok(aliceNotifs.json.notifications.some((n) => n.kind === 'coord_comment_reply' && n.coord_id === pubCoordId));

  // Unrelated user cannot delete Bob's root comment
  const carolDel = await carol.client(`/api/coords/${pubCoordId}/comments/${rootComment.id}`, { method: 'DELETE' });
  assert.equal(carolDel.status, 403);

  // Owner deletes root comment -> cascades replies and notifications
  const aliceDel = await alice.client(`/api/coords/${pubCoordId}/comments/${rootComment.id}`, { method: 'DELETE' });
  assert.equal(aliceDel.status, 200);
  const detailAfter = await alice.client(`/api/coords/${pubCoordId}`);
  assert.equal(detailAfter.json.comments.length, 0);
  assert.equal(detailAfter.json.coord.comment_count, 0);

  // Legacy social_notifications migration adds coord_id and coord_comment_id
  const legacyDbPath = path.join(tmpDir, 'legacy_notif.db');
  const { DatabaseSync } = await import('node:sqlite');
  const legacy = new DatabaseSync(legacyDbPath);
  legacy.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, nickname TEXT NOT NULL, avatar_url TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', friend_code TEXT UNIQUE NOT NULL, share_slug TEXT UNIQUE NOT NULL, public_share_enabled INTEGER NOT NULL DEFAULT 1, hide_prices_from_friends INTEGER NOT NULL DEFAULT 0, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE social_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_id INTEGER NOT NULL,
      actor_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      target_owner_id INTEGER NOT NULL,
      guestbook_id INTEGER,
      guestbook_root_id INTEGER,
      item_id INTEGER,
      item_comment_id INTEGER,
      is_private INTEGER NOT NULL DEFAULT 0,
      preview TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
  legacy.close();

  const migrated = createDatabase(legacyDbPath);
  const notifCols = migrated.prepare('PRAGMA table_info(social_notifications)').all().map((c) => c.name);
  assert.ok(notifCols.includes('coord_id'));
  assert.ok(notifCols.includes('coord_comment_id'));
  migrated.close();
});
