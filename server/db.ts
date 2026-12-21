import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

export function createDatabase(dbPath: string): Db {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      nickname TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      friend_code TEXT UNIQUE NOT NULL,
      share_slug TEXT UNIQUE NOT NULL,
      public_share_enabled INTEGER NOT NULL DEFAULT 1,
      hide_prices_from_friends INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_disabled INTEGER NOT NULL DEFAULT 0,
      bows INTEGER NOT NULL DEFAULT 0,
      invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      invite_code_used TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bow_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      related_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      invite_code TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bow_tx_user ON bow_transactions(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '公告通知',
      is_active INTEGER NOT NULL DEFAULT 1,
      revision INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcement_reads (
      announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_revision INTEGER NOT NULL DEFAULT 1,
      read_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (announcement_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(is_active, id DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invite_codes (
      code TEXT PRIMARY KEY,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      max_uses INTEGER NOT NULL DEFAULT 10,
      used_count INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wardrobe_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'owned',
      color TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL DEFAULT '',
      style_tag TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL DEFAULT '',
      deposit_price REAL,
      balance_price REAL,
      total_price REAL,
      balance_due_date TEXT NOT NULL DEFAULT '',
      purchase_date TEXT NOT NULL DEFAULT '',
      expected_ship_date TEXT NOT NULL DEFAULT '',
      images_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      source_item_id INTEGER,
      catalog_item_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'JSK',
      color TEXT NOT NULL DEFAULT '',
      style_tag TEXT NOT NULL DEFAULT '',
      release_year TEXT NOT NULL DEFAULT '',
      reference_price REAL,
      images_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_catalog_brand_cat ON catalog_items(brand, category);

    CREATE TABLE IF NOT EXISTS coords (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      worn_date TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      photos_json TEXT NOT NULL DEFAULT '[]',
      is_private INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coord_items (
      coord_id INTEGER NOT NULL REFERENCES coords(id) ON DELETE CASCADE,
      item_id INTEGER NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
      PRIMARY KEY (coord_id, item_id)
    );

    CREATE TABLE IF NOT EXISTS coord_likes (
      coord_id INTEGER NOT NULL REFERENCES coords(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (coord_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS coord_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coord_id INTEGER NOT NULL REFERENCES coords(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES coord_comments(id) ON DELETE CASCADE,
      reply_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      UNIQUE(requester_id, addressee_id)
    );

    CREATE TABLE IF NOT EXISTS item_likes (
      item_id INTEGER NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (item_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS item_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES wardrobe_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES item_comments(id) ON DELETE CASCADE,
      reply_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guestbook_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES guestbook_messages(id) ON DELETE CASCADE,
      reply_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      pinned_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS social_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      target_owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guestbook_id INTEGER REFERENCES guestbook_messages(id) ON DELETE CASCADE,
      guestbook_root_id INTEGER REFERENCES guestbook_messages(id) ON DELETE CASCADE,
      item_id INTEGER REFERENCES wardrobe_items(id) ON DELETE CASCADE,
      item_comment_id INTEGER REFERENCES item_comments(id) ON DELETE CASCADE,
      coord_id INTEGER REFERENCES coords(id) ON DELETE CASCADE,
      coord_comment_id INTEGER REFERENCES coord_comments(id) ON DELETE CASCADE,
      is_private INTEGER NOT NULL DEFAULT 0,
      preview TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wardrobe_user_status ON wardrobe_items(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_coords_user ON coords(user_id);
    CREATE INDEX IF NOT EXISTS idx_coord_likes_coord ON coord_likes(coord_id);
    CREATE INDEX IF NOT EXISTS idx_coord_comments_coord ON coord_comments(coord_id);
    CREATE INDEX IF NOT EXISTS idx_coord_comments_parent ON coord_comments(parent_id);
    CREATE INDEX IF NOT EXISTS idx_friendships_pair ON friendships(requester_id, addressee_id);
    CREATE INDEX IF NOT EXISTS idx_comments_item ON item_comments(item_id);
    CREATE INDEX IF NOT EXISTS idx_guestbook_owner ON guestbook_messages(owner_id, parent_id, is_pinned DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_guestbook_parent ON guestbook_messages(parent_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_social_notif_recipient ON social_notifications(recipient_id, is_read, created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS feedback_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'suggestion',
      content TEXT NOT NULL,
      contact TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unread',
      admin_reply TEXT NOT NULL DEFAULT '',
      replied_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      replied_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_feedback_user_status ON feedback_messages(user_id, status);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_refine_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      free_retries_left INTEGER NOT NULL DEFAULT 1,
      previous_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_refine_user_exp ON ai_refine_sessions(user_id, expires_at);

    CREATE TABLE IF NOT EXISTS ai_identify_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      model TEXT NOT NULL DEFAULT '',
      has_image INTEGER NOT NULL DEFAULT 0,
      query_text TEXT NOT NULL DEFAULT '',
      recognized INTEGER NOT NULL DEFAULT 0,
      confidence TEXT NOT NULL DEFAULT '',
      result_name TEXT NOT NULL DEFAULT '',
      result_brand TEXT NOT NULL DEFAULT '',
      search_engine TEXT NOT NULL DEFAULT '',
      web_candidate_count INTEGER NOT NULL DEFAULT 0,
      top_candidates_json TEXT NOT NULL DEFAULT '[]',
      reason TEXT NOT NULL DEFAULT '',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ai_logs_created ON ai_identify_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS email_verification_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON email_verification_codes(email, purpose, created_at DESC);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id, expires_at);
  `);

  const cols = db.prepare('PRAGMA table_info(wardrobe_items)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'catalog_item_id')) {
    db.exec('ALTER TABLE wardrobe_items ADD COLUMN catalog_item_id INTEGER');
  }

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'is_disabled')) {
    db.exec('ALTER TABLE users ADD COLUMN is_disabled INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'bows')) {
    db.exec('ALTER TABLE users ADD COLUMN bows INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'invited_by')) {
    db.exec('ALTER TABLE users ADD COLUMN invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  if (!userCols.some((c) => c.name === 'invite_code_used')) {
    db.exec("ALTER TABLE users ADD COLUMN invite_code_used TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.some((c) => c.name === 'email')) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.some((c) => c.name === 'email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
  }

  const commentCols = db.prepare('PRAGMA table_info(item_comments)').all() as Array<{ name: string }>;
  if (!commentCols.some((c) => c.name === 'parent_id')) {
    db.exec('ALTER TABLE item_comments ADD COLUMN parent_id INTEGER REFERENCES item_comments(id) ON DELETE CASCADE');
  }
  if (!commentCols.some((c) => c.name === 'reply_to_user_id')) {
    db.exec('ALTER TABLE item_comments ADD COLUMN reply_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_comments_parent ON item_comments(parent_id);');

  const notifCols = db.prepare('PRAGMA table_info(social_notifications)').all() as Array<{ name: string }>;
  if (!notifCols.some((c) => c.name === 'coord_id')) {
    db.exec('ALTER TABLE social_notifications ADD COLUMN coord_id INTEGER REFERENCES coords(id) ON DELETE CASCADE');
  }
  if (!notifCols.some((c) => c.name === 'coord_comment_id')) {
    db.exec('ALTER TABLE social_notifications ADD COLUMN coord_comment_id INTEGER REFERENCES coord_comments(id) ON DELETE CASCADE');
  }

  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_verified_email ON users(email) WHERE email <> '' AND email_verified = 1",
  );

  return db;
}

export function safeJsonParseArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
