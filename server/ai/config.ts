import crypto from 'node:crypto';
import type { Db } from '../db.js';
import type { SearchEngineProvider } from '../webSearch.js';

export const ALLOWED_COLORS = [
  '樱花粉',
  '奶白',
  '玫红莓果',
  '酒红',
  '薄荷绿',
  '晴空蓝',
  '香芋紫',
  '鹅黄',
  '奶茶棕',
  '纯黑',
  '生成色',
  '其他',
] as const;

export const ALLOWED_STYLES = [
  '甜系',
  '古典',
  '优雅百搭',
  '哥特',
  '中华风',
  '轻 lo / 日常',
  '量产系',
  '地雷系',
  '华丽',
  '基础打底',
] as const;

export const POPULAR_BRANDS_HINT = [
  'Angelic Pretty',
  'Baby, the Stars Shine Bright',
  'Alice and the Pirates',
  'Metamorphose',
  'Innocent World',
  'Victorian Maiden',
  'Mary Magdalene',
  'Emily Temple Cute',
  'Jane Marple',
  'Moi-même-Moitié',
  'Atelier Pierrot',
  'Atelier Boz',
  'Juliette et Justine',
  'Triple Fortune',
  'axes femme kawaii',
  'Amavel',
  'Liz Lisa',
  'Ank Rouge',
  'Secret Honey',
  'ROJITA',
  'MA*RS',
  'evelyn',
  'Honey Cinnamon',
  'DearMyLove',
  'Noemie',
  'Swankiss',
  'pium',
  'michellMacaron',
  'GALFY',
  'KRY clothing',
  'DimMoire',
  'Amilige',
  'REFLEM',
  'TRAVAS TOKYO',
  '仲夏物语',
  'Classical Puppets',
  '南鹿鸣',
  '宝石匣',
  '甜心糖果屋',
  '白日梦想家',
  'To Alice',
  'NyaNya',
  '梗豆物语',
  'Aurora & Ariel',
];

export type AiConfidence = 'high' | 'medium' | 'low';

export interface AiSettings {
  enabled: boolean;
  api_base_url: string;
  api_key: string;
  model: string;
  bow_cost: number;
  search_provider: SearchEngineProvider;
  search_api_key: string;
  public_base_url: string;
}

export interface AiIdentifyParsed {
  /** 是否真正认出了具体款式；false 时 name 仅作为内部描述，不展示给用户 */
  recognized: boolean;
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  search_keywords: string[];
  confidence: AiConfidence;
  visual_features: string;
  notes: string;
}

export interface RawCandidate {
  id: string;
  title: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  source: 'catalog' | 'web_lens' | 'web_image';
  sourceLabel: string;
  url: string;
  remoteImageUrl: string;
  localImageUrl: string;
  priceText: string;
  catalogId?: number | null;
}

export interface RankedCandidate {
  id: string;
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  sourceLabel: string;
  url: string;
  image: string;
  matchLevel: 'exact' | 'similar' | 'catalog';
  matchScore: number;
  catalogId?: number | null;
}

export interface AiRefineSessionRow {
  token: string;
  user_id: number;
  free_retries_left: number;
  previous_summary: string;
  created_at: string;
  expires_at: string;
}

const SETTING_KEYS = [
  'ai_enabled',
  'ai_api_base_url',
  'ai_api_key',
  'ai_api_model',
  'ai_bow_cost',
  'ai_search_provider',
  'ai_search_api_key',
  'ai_public_base_url',
] as const;

const VALID_SEARCH_PROVIDERS = new Set<SearchEngineProvider>(['', 'serper', 'serpapi', 'searchapi']);
const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?)/i;

function normalizeSearchProvider(raw: unknown): SearchEngineProvider {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return VALID_SEARCH_PROVIDERS.has(s as SearchEngineProvider) ? (s as SearchEngineProvider) : '';
}

function readAppSettingsMap(db: Db): Record<string, string> {
  const rows = db
    .prepare(
      `SELECT key, value FROM app_settings WHERE key IN (${SETTING_KEYS.map(() => '?').join(',')})`,
    )
    .all(...SETTING_KEYS) as unknown as Array<{ key: string; value: string }>;

  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = typeof r.value === 'string' ? r.value : '';
  }
  return map;
}

export function getAiSettings(db: Db): AiSettings {
  const map = readAppSettingsMap(db);
  const api_base_url = (map.ai_api_base_url ?? process.env.AI_API_BASE_URL ?? '').trim();
  const api_key = (map.ai_api_key ?? process.env.AI_API_KEY ?? '').trim();
  const model = (map.ai_api_model ?? process.env.AI_API_MODEL ?? '').trim();

  const rawBowCost = map.ai_bow_cost ?? process.env.AI_BOW_COST ?? '1';
  const parsedCost = Number(rawBowCost);
  const bow_cost =
    Number.isFinite(parsedCost) && parsedCost >= 0
      ? Math.min(100, Math.round(parsedCost))
      : 1;

  const configured = Boolean(api_base_url && api_key && model);
  const enabled =
    map.ai_enabled !== undefined
      ? map.ai_enabled === '1' || map.ai_enabled === 'true'
      : configured;

  const search_provider = normalizeSearchProvider(
    map.ai_search_provider ?? process.env.AI_SEARCH_PROVIDER ?? '',
  );
  const search_api_key = (map.ai_search_api_key ?? process.env.AI_SEARCH_API_KEY ?? '').trim();
  const public_base_url = (map.ai_public_base_url ?? process.env.AI_PUBLIC_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '');

  return {
    enabled,
    api_base_url,
    api_key,
    model,
    bow_cost,
    search_provider,
    search_api_key,
    public_base_url,
  };
}

export function saveAiSettings(
  db: Db,
  input: {
    enabled?: boolean;
    api_base_url?: string;
    api_key?: string;
    clear_api_key?: boolean;
    model?: string;
    bow_cost?: number;
    search_provider?: SearchEngineProvider;
    search_api_key?: string;
    clear_search_api_key?: boolean;
    public_base_url?: string;
  },
): AiSettings {
  const current = getAiSettings(db);
  const nextBaseUrl =
    input.api_base_url !== undefined ? input.api_base_url.trim() : current.api_base_url;
  const nextModel = input.model !== undefined ? input.model.trim() : current.model;
  let nextKey = current.api_key;
  if (input.clear_api_key) {
    nextKey = '';
  } else if (input.api_key !== undefined && input.api_key.trim() !== '') {
    nextKey = input.api_key.trim();
  }
  const nextEnabled = input.enabled !== undefined ? input.enabled : current.enabled;
  const nextBowCost =
    input.bow_cost !== undefined
      ? Math.max(0, Math.min(100, Math.round(input.bow_cost)))
      : current.bow_cost;

  const nextSearchProvider =
    input.search_provider !== undefined
      ? normalizeSearchProvider(input.search_provider)
      : current.search_provider;
  let nextSearchKey = current.search_api_key;
  if (input.clear_search_api_key) {
    nextSearchKey = '';
  } else if (input.search_api_key !== undefined && input.search_api_key.trim() !== '') {
    nextSearchKey = input.search_api_key.trim();
  }
  const nextPublicBaseUrl =
    input.public_base_url !== undefined
      ? input.public_base_url.trim().replace(/\/+$/, '')
      : current.public_base_url;

  const now = new Date().toISOString();
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );

  db.exec('BEGIN');
  try {
    upsert.run('ai_enabled', nextEnabled ? '1' : '0', now);
    upsert.run('ai_api_base_url', nextBaseUrl, now);
    upsert.run('ai_api_key', nextKey, now);
    upsert.run('ai_api_model', nextModel, now);
    upsert.run('ai_bow_cost', String(nextBowCost), now);
    upsert.run('ai_search_provider', nextSearchProvider, now);
    upsert.run('ai_search_api_key', nextSearchKey, now);
    upsert.run('ai_public_base_url', nextPublicBaseUrl, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getAiSettings(db);
}

export function maskApiKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请先填写 AI API Base URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('API Base URL 格式不正确，请以 http:// 或 https:// 开头');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('API Base URL 仅支持 http 或 https 协议');
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed;
  }
  if (/\/v\d+(?:alpha|beta)?(?:\/openai)?$/i.test(trimmed) || /\/openai$/i.test(trimmed)) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

/**
 * 解析供外部以图搜图服务（如 Serper Lens）抓取图片的公网 Base URL。
 * 优先级：后台配置 ai_public_base_url -> X-Forwarded-Host -> Host。
 * 本地/内网地址返回空字符串，避免触发无效外网抓取。
 */
export function resolvePublicBaseUrl(
  settings: Pick<AiSettings, 'public_base_url'>,
  headers: { forwardedHost?: string; host?: string },
): string {
  const configured = (settings.public_base_url || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  const candidates = [headers.forwardedHost || '', headers.host || ''];
  for (const raw of candidates) {
    const first = raw.split(',')[0]?.trim() || '';
    if (!first) continue;
    const hostWithoutPort = first.startsWith('[')
      ? first.slice(0, first.indexOf(']') + 1 || first.length)
      : first.split(':')[0] || '';
    if (!hostWithoutPort || PRIVATE_HOST_RE.test(hostWithoutPort)) continue;
    return `https://${hostWithoutPort}/lovelo`;
  }
  return '';
}

export function createAiRefineSession(
  db: Db,
  userId: number,
  previousSummary: string,
): { token: string; freeRetriesLeft: number } {
  const nowIso = new Date().toISOString();
  db.prepare('DELETE FROM ai_refine_sessions WHERE expires_at <= ?').run(nowIso);

  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO ai_refine_sessions (token, user_id, free_retries_left, previous_summary, created_at, expires_at)
     VALUES (?, ?, 1, ?, ?, ?)`,
  ).run(token, userId, previousSummary.slice(0, 300), nowIso, expiresAt);

  return { token, freeRetriesLeft: 1 };
}

export function getValidRefineSession(
  db: Db,
  token: string,
  userId: number,
): AiRefineSessionRow | null {
  const clean = token.trim();
  if (!clean) return null;
  const nowIso = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT token, user_id, free_retries_left, previous_summary, created_at, expires_at
       FROM ai_refine_sessions
       WHERE token = ? AND user_id = ? AND expires_at > ?`,
    )
    .get(clean, userId, nowIso) as unknown as AiRefineSessionRow | undefined;
  return row ?? null;
}

export function updateRefineSessionAfterUse(
  db: Db,
  token: string,
  userId: number,
  consumeFreeRetry: boolean,
  previousSummary: string,
): number {
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  if (consumeFreeRetry) {
    db.prepare(
      `UPDATE ai_refine_sessions
       SET free_retries_left = MAX(0, free_retries_left - 1),
           previous_summary = ?,
           expires_at = ?
       WHERE token = ? AND user_id = ?`,
    ).run(previousSummary.slice(0, 300), expiresAt, token, userId);
  } else {
    db.prepare(
      `UPDATE ai_refine_sessions
       SET previous_summary = ?, expires_at = ?
       WHERE token = ? AND user_id = ?`,
    ).run(previousSummary.slice(0, 300), expiresAt, token, userId);
  }

  const row = db
    .prepare('SELECT free_retries_left FROM ai_refine_sessions WHERE token = ? AND user_id = ?')
    .get(token, userId) as unknown as { free_retries_left: number } | undefined;
  return Number(row?.free_retries_left ?? 0);
}

export interface AiIdentifyLogEntry {
  id: number;
  user_id: number;
  user_nickname: string;
  model: string;
  has_image: boolean;
  query_text: string;
  recognized: boolean;
  confidence: string;
  result_name: string;
  result_brand: string;
  search_engine: string;
  web_candidate_count: number;
  top_candidates: string[];
  reason: string;
  latency_ms: number;
  created_at: string;
}

export function recordAiIdentifyLog(
  db: Db,
  entry: {
    user_id: number;
    model: string;
    has_image: boolean;
    query_text?: string;
    recognized: boolean;
    confidence?: string;
    result_name?: string;
    result_brand?: string;
    search_engine?: string;
    web_candidate_count?: number;
    top_candidates?: string[];
    reason?: string;
    latency_ms: number;
  },
): void {
  try {
    const nowIso = new Date().toISOString();
    const topJson = JSON.stringify((entry.top_candidates || []).slice(0, 5).map((s) => s.slice(0, 80)));
    db.prepare(
      `INSERT INTO ai_identify_logs (
        user_id, model, has_image, query_text, recognized, confidence,
        result_name, result_brand, search_engine, web_candidate_count,
        top_candidates_json, reason, latency_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entry.user_id,
      entry.model.slice(0, 120),
      entry.has_image ? 1 : 0,
      (entry.query_text || '').slice(0, 120),
      entry.recognized ? 1 : 0,
      (entry.confidence || '').slice(0, 20),
      (entry.result_name || '').slice(0, 80),
      (entry.result_brand || '').slice(0, 60),
      (entry.search_engine || '').slice(0, 80),
      Math.max(0, Math.round(entry.web_candidate_count ?? 0)),
      topJson,
      (entry.reason || '').slice(0, 180),
      Math.max(0, Math.round(entry.latency_ms)),
      nowIso,
    );

    db.prepare(
      `DELETE FROM ai_identify_logs
       WHERE id NOT IN (SELECT id FROM ai_identify_logs ORDER BY id DESC LIMIT 50)`,
    ).run();
  } catch {
    // Logging must never break AI identification responses
  }
}

export function listRecentAiIdentifyLogs(db: Db, limit = 20): AiIdentifyLogEntry[] {
  const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
  const rows = db
    .prepare(
      `SELECT l.*, COALESCE(u.nickname, u.username, '') AS user_nickname
       FROM ai_identify_logs l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.id DESC
       LIMIT ?`,
    )
    .all(safeLimit) as unknown as Array<{
    id: number;
    user_id: number;
    user_nickname: string;
    model: string;
    has_image: number;
    query_text: string;
    recognized: number;
    confidence: string;
    result_name: string;
    result_brand: string;
    search_engine: string;
    web_candidate_count: number;
    top_candidates_json: string;
    reason: string;
    latency_ms: number;
    created_at: string;
  }>;

  return rows.map((r) => {
    let top_candidates: string[] = [];
    try {
      const parsed = JSON.parse(r.top_candidates_json);
      if (Array.isArray(parsed)) {
        top_candidates = parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      top_candidates = [];
    }
    return {
      id: r.id,
      user_id: r.user_id,
      user_nickname: r.user_nickname || `用户#${r.user_id}`,
      model: r.model,
      has_image: Boolean(r.has_image),
      query_text: r.query_text,
      recognized: Boolean(r.recognized),
      confidence: r.confidence,
      result_name: r.result_name,
      result_brand: r.result_brand,
      search_engine: r.search_engine,
      web_candidate_count: Number(r.web_candidate_count || 0),
      top_candidates,
      reason: r.reason,
      latency_ms: Number(r.latency_ms || 0),
      created_at: r.created_at,
    };
  });
}
