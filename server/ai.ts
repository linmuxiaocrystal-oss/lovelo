import type { Db } from './db.js';
import {
  decodeHtmlBuffer,
  mirrorLolibraryImages,
  parseAcroTokyoHtml,
  parseKryBaseHtml,
  parseLilimparkHtml,
  parseLolibraryHtml,
  parseTokyoKawaiiLifeHtml,
  type ParsedLolibraryItem,
} from './lolibrary.js';
import { formatCatalogItem, type CatalogItemRow } from './routes/catalog.js';
import { ITEM_CATEGORIES } from './routes/items.js';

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

export interface AiSettings {
  enabled: boolean;
  api_base_url: string;
  api_key: string;
  model: string;
  bow_cost: number;
}

export interface AiIdentifyParsed {
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  search_keywords: string[];
}

const SETTING_KEYS = [
  'ai_enabled',
  'ai_api_base_url',
  'ai_api_key',
  'ai_api_model',
  'ai_bow_cost',
] as const;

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

  return {
    enabled,
    api_base_url,
    api_key,
    model,
    bow_cost,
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

function normalizeCategory(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if ((ITEM_CATEGORIES as readonly string[]).includes(s)) return s;
  if (/JUMPER|JSK/.test(s)) return 'JSK';
  if (/ONE.?PIECE|\bOP\b/.test(s)) return 'OP';
  if (/SKIRT|\bSK\b/.test(s)) return 'SK';
  if (/BLOUSE|SHIRT|CARDIGAN|BOLERO|CUTSEW/.test(s)) return 'BLOUSE';
  if (/KC|HEAD|BONNET|BERET|BOW|HAIR/.test(s)) return 'KC';
  if (/PETTICOAT|PANNIER|BLOOMER/.test(s)) return 'PETTICOAT';
  if (/SHOE|BOOT|SOCK|OTK|MARY/.test(s)) return 'SHOES';
  if (/SET|COAT|CAPE|SALOPETTE/.test(s)) return 'SET';
  if (/BAG|PARASOL|JEWEL|ACCESSORY|NECKLACE|POCHETTE|RUCKSACK/.test(s)) return 'ACCESSORY';
  return 'JSK';
}

function normalizeColor(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '樱花粉';
  if ((ALLOWED_COLORS as readonly string[]).includes(s)) return s;
  const low = s.toLowerCase();
  if (/粉|pink|rose|sakura/.test(low)) return '樱花粉';
  if (/奶白|象牙|白|ivory|white|cream|milk/.test(low)) return '奶白';
  if (/玫|莓|berry|magenta/.test(low)) return '玫红莓果';
  if (/酒红|wine|burgundy|bordeaux|红|red/.test(low)) return '酒红';
  if (/绿|薄荷|mint|sage|green/.test(low)) return '薄荷绿';
  if (/蓝|sax|sky|navy|blue/.test(low)) return '晴空蓝';
  if (/紫|lavender|lilac|purple/.test(low)) return '香芋紫';
  if (/黄|lemon|yellow|gold/.test(low)) return '鹅黄';
  if (/棕|茶|卡其|巧克力|brown|chocolate|beige|camel|mocha/.test(low)) return '奶茶棕';
  if (/黑|black|noir/.test(low)) return '纯黑';
  if (/生成|kinari/.test(low)) return '生成色';
  return '其他';
}

function normalizeStyle(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if ((ALLOWED_STYLES as readonly string[]).includes(s)) return s;
  const low = s.toLowerCase();
  if (/量产|ryousan|ryosan/.test(low)) return '量产系';
  if (/地雷|jirai|subcul/.test(low)) return '地雷系';
  if (/哥特|gothic/.test(low)) return '哥特';
  if (/古典|classic|cla/.test(low)) return '古典';
  if (/中华|qi|han|guo/.test(low)) return '中华风';
  if (/华丽|gorgeous|rococo/.test(low)) return '华丽';
  if (/轻|日常|casual|otome/.test(low)) return '轻 lo / 日常';
  if (/打底|基础|basic/.test(low)) return '基础打底';
  if (/优雅|百搭|elegant/.test(low)) return '优雅百搭';
  return '甜系';
}

function extractResponseText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };
  const content = obj.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n');
  }
  return '';
}

export function parseAiJsonResponse(rawText: string): AiIdentifyParsed {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : withoutThink;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI 返回格式未能识别，请重试');
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('AI 返回数据解析失败，请重试');
  }

  const name = typeof parsed.name === 'string' ? parsed.name.trim().slice(0, 80) : '';
  if (!name) {
    throw new Error('AI 未能识别出单品名称，请补充更多名称或上传更清晰的正面照片');
  }
  const brand = typeof parsed.brand === 'string' ? parsed.brand.trim().slice(0, 60) : '';
  const category = normalizeCategory(parsed.category);
  const color = normalizeColor(parsed.color);
  const style_tag = normalizeStyle(parsed.style_tag);

  let reference_price: number | null = null;
  if (parsed.reference_price !== null && parsed.reference_price !== undefined && parsed.reference_price !== '') {
    const num = Number(parsed.reference_price);
    if (Number.isFinite(num) && num >= 0 && num <= 999999) {
      reference_price = Math.round(num * 100) / 100;
    }
  }

  const keywordsRaw = Array.isArray(parsed.search_keywords) ? parsed.search_keywords : [];
  const search_keywords = keywordsRaw
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 4);

  return {
    name,
    brand,
    category,
    color,
    style_tag,
    reference_price,
    search_keywords,
  };
}

export async function identifyDressWithAi(
  settings: AiSettings,
  input: { query?: string; imageDataUrl?: string },
): Promise<AiIdentifyParsed> {
  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key || !settings.model) {
    throw new Error('管理员尚未完整配置 AI 接口');
  }

  const systemPrompt = [
    '你是 Lolita（洛丽塔）及日系量产系 / 地雷系 / 少女系服饰图鉴与衣橱整理专家。请根据用户提供的裙子/单品照片或名称关键词，识别该款式信息并严格只输出一个 JSON 对象（不要输出 Markdown 解释或多余文字）。',
    '识别原则：',
    '1. 区分传统 Lolita（大裙摆/高腰印花/姬袖/蕾丝茶会风）与日系量产系/地雷系（短款A字裙/吊带半裙/两件套 Setup/黑粉或粉白格纹/珍珠爱心扣/大蝴蝶结领结）；切勿把 Liz Lisa、Ank Rouge、Secret Honey、ROJITA、MA*RS 等量产/地雷系款式硬套成 Angelic Pretty 或 Baby 等传统 Lo 牌。',
    '2. 若能明确识别具体款式名则给出官方名/常用名；若无法确定精确季款名，请不要胡乱编造款名，改为输出「准确特征描述 + 型制」（例如 "粉白格纹珍珠蝴蝶结连衣裙 OP" 或 "荷叶边蝴蝶结两件套 SET"），品牌无法确认时留空 ""。',
    '3. 两件套/Setup 优先归为 SET，吊带半裙归为 SK，短款连衣裙归为 OP，大蝴蝶结衬衫归为 BLOUSE。风格属量产系/地雷系时，将 style_tag 设为 "量产系" 或 "地雷系"。',
    'JSON 字段定义：',
    '- "name": 字符串，单品名称（最多60字）。',
    `- "brand": 字符串，品牌名；常见品牌参考：${POPULAR_BRANDS_HINT.join(' / ')}；完全无法判断时留空 ""。`,
    `- "category": 字符串，必须严格从以下枚举中选一个：${ITEM_CATEGORIES.join(' / ')}。`,
    `- "color": 字符串，必须严格从以下枚举中选一个：${ALLOWED_COLORS.join(' / ')}。`,
    `- "style_tag": 字符串，必须严格从以下枚举中选一个：${ALLOWED_STYLES.join(' / ')}。`,
    '- "reference_price": 数字或 null。参考人民币入手价/发售价（只填大致公认价格的数字，不带货币符号；不确定时必须填 null，不要乱猜）。',
    '- "search_keywords": 字符串数组（最多3个）。若为传统 Lolita 品牌（供 Lolibrary 检索），优先给出英文官方全称/系列名或品牌+款名关键词；若为日系量产/地雷/亚文化品牌（如 Liz Lisa、REFLEM、DimMoire、GALFY、TRAVAS TOKYO、KRY clothing、MA*RS），请优先给出日文片假名/汉字或官方款名关键词（例如 "セットアップ"、"Salon de Fraise"、"パーカー"、"ワンピース"、"ジャージ"、"リュック"、"リボン"）以便检索日本官网商品。',
  ].join('\n');

  const cleanQuery = (input.query || '').trim();
  const userText = cleanQuery
    ? `请识别这款服饰单品（可能是 Lolita、量产系或地雷系）并补全信息。用户提供的名称/线索：${cleanQuery}`
    : '请识别图片中的服饰或小物（可能是 Lolita、量产系或地雷系）并补全信息。';

  const userContent = input.imageDataUrl
    ? [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: input.imageDataUrl } },
      ]
    : userText;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求失败';
    throw new Error(`AI 服务连接失败：${msg}`);
  }

  const rawBody = await res.text();
  if (!res.ok) {
    let errDetail = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } | string; message?: string };
      if (typeof parsedErr?.error === 'string') errDetail = parsedErr.error;
      else if (parsedErr?.error?.message) errDetail = parsedErr.error.message;
      else if (parsedErr?.message) errDetail = parsedErr.message;
    } catch {
      if (rawBody.trim()) errDetail = rawBody.trim().slice(0, 140);
    }
    throw new Error(`AI 接口返回错误：${errDetail}`);
  }

  let data: unknown;
  try {
    data = JSON.parse(rawBody);
  } catch {
    throw new Error('AI 接口返回了非 JSON 数据');
  }

  const text = extractResponseText(data);
  if (!text.trim()) {
    throw new Error('AI 接口未返回有效内容');
  }
  return parseAiJsonResponse(text);
}

export async function testAiConnection(
  settings: AiSettings,
): Promise<{ ok: true; latencyMs: number; reply: string }> {
  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key) {
    throw new Error('请填写 API Key');
  }
  if (!settings.model) {
    throw new Error('请填写模型名称');
  }

  const start = Date.now();
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: settings.model,
        max_tokens: 16,
        messages: [{ role: 'user', content: '请只回复 OK' }],
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '连接超时或网络异常';
    throw new Error(`连接失败：${msg}`);
  }

  const rawBody = await res.text();
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } | string; message?: string };
      if (typeof parsedErr?.error === 'string') detail = parsedErr.error;
      else if (parsedErr?.error?.message) detail = parsedErr.error.message;
      else if (parsedErr?.message) detail = parsedErr.message;
    } catch {
      if (rawBody.trim()) detail = rawBody.trim().slice(0, 140);
    }
    throw new Error(`接口测试失败：${detail}`);
  }

  let reply = 'OK';
  try {
    const json = JSON.parse(rawBody);
    const extracted = extractResponseText(json).trim();
    if (extracted) reply = extracted.slice(0, 60);
  } catch {
    // keep default OK
  }

  return {
    ok: true,
    latencyMs: Date.now() - start,
    reply,
  };
}

function tokenizeSearchTerms(values: string[]): string[] {
  const stopWords = new Set(['jsk', 'op', 'sk', 'set', 'the', 'and', 'with', 'in', 'of', 'by', 'dress']);
  const tokens: string[] = [];
  for (const val of values) {
    const cleaned = val.trim().toLowerCase();
    if (!cleaned) continue;
    tokens.push(cleaned);
    for (const part of cleaned.split(/[\s/|,，、（）()~]+/)) {
      if (part.length >= 2 && !stopWords.has(part)) {
        tokens.push(part);
      }
    }
  }
  return Array.from(new Set(tokens));
}

export function findMatchingCatalogItems(
  db: Db,
  input: { query?: string; name?: string; brand?: string; keywords?: string[] },
): Array<{ item: ReturnType<typeof formatCatalogItem>; score: number }> {
  const rows = db
    .prepare(
      `SELECT c.*, u.nickname AS creator_nickname
       FROM catalog_items c
       LEFT JOIN users u ON u.id = c.created_by
       ORDER BY c.usage_count DESC, c.id DESC`,
    )
    .all() as unknown as CatalogItemRow[];

  const phraseCandidates = [input.name || '', input.query || '', ...(input.keywords || [])]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2);
  const tokens = tokenizeSearchTerms(phraseCandidates);
  const brandLower = (input.brand || '').trim().toLowerCase();

  const scored: Array<{ item: ReturnType<typeof formatCatalogItem>; score: number }> = [];

  for (const row of rows) {
    const rowName = row.name.toLowerCase();
    const rowNotes = row.notes.toLowerCase();
    const rowBrand = row.brand.toLowerCase();
    let score = 0;

    for (const phrase of phraseCandidates) {
      if (rowName.includes(phrase) || rowNotes.includes(phrase)) {
        score += 5;
      }
    }
    for (const tok of tokens) {
      if (rowName.includes(tok)) score += 2;
      else if (rowNotes.includes(tok)) score += 1.5;
    }
    if (brandLower && rowBrand && (rowBrand.includes(brandLower) || brandLower.includes(rowBrand))) {
      score += 2;
    }

    if (score >= 2) {
      scored.push({ item: formatCatalogItem(row), score });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.item.usage_count - a.item.usage_count);
  return scored.slice(0, 3);
}

export type OfficialImageSource =
  | 'lolibrary'
  | 'tokyokawaiilife'
  | 'acrotokyo'
  | 'kry'
  | 'lilimpark';

export interface OfficialStoreMatch {
  source: OfficialImageSource;
  storeLabel: string;
  name: string;
  brand: string;
  url: string;
  images: string[];
  notes: string;
}

const OFFICIAL_STORE_LABELS: Record<OfficialImageSource, string> = {
  lolibrary: 'Lolibrary',
  tokyokawaiilife: 'Liz Lisa 官网',
  acrotokyo: 'ACRO TOKYO 官网',
  kry: 'KRY 官网',
  lilimpark: 'MA*RS 官网',
};

const STORE_FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'ja,zh-CN;q=0.9,en;q=0.8',
};

function matchOfficialStoreText(text: string): OfficialImageSource | null {
  const s = text.trim();
  if (!s) return null;
  if (/liz\s*lisa|リズリサ|tokyo\s*kawaii\s*life/i.test(s)) return 'tokyokawaiilife';
  if (/reflem|レフレム|dimmoire|ディムモアール|galfy|ガルフィー|travas|トラバス|civarize|ililil|イルイルイル|acro\s*tokyo/i.test(s)) {
    return 'acrotokyo';
  }
  if (/\bkry\b|kry\s*clothing/i.test(s)) return 'kry';
  if (/ma\*rs|\bmars\b|マーズ|princess\s*melody|プリメロ|lilimpark/i.test(s)) return 'lilimpark';
  return null;
}

export function selectOfficialImageSources(brand: string, query = ''): OfficialImageSource[] {
  const matched = matchOfficialStoreText(brand) || matchOfficialStoreText(query);
  return matched ? [matched] : ['lolibrary'];
}

export function extractStoreSearchProductUrls(source: OfficialImageSource, html: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (url: string) => {
    if (!seen.has(url)) {
      seen.add(url);
      urls.push(url);
    }
  };

  if (source === 'lolibrary') {
    for (const m of html.matchAll(/https:\/\/lolibrary\.org\/items\/[A-Za-z0-9_-]+/g)) {
      add(m[0]);
    }
    return urls;
  }

  if (source === 'tokyokawaiilife') {
    for (const m of html.matchAll(
      /(?:https:\/\/www\.tokyokawaiilife\.jp)?(\/fs\/lizlisaadmin\/(?:(?!c\/)[^"'#?\s]+\/)?\d{3}-\d{4}-\d+)/gi,
    )) {
      add(`https://www.tokyokawaiilife.jp${m[1]}`);
    }
    return urls;
  }

  if (source === 'acrotokyo') {
    for (const m of html.matchAll(
      /href=["']((?:https:\/\/www\.acrotokyo\.com)?\/c\/(?:item|[^"'/\s]+)\/[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*)["']/gi,
    )) {
      const rawPath = m[1].startsWith('http') ? m[1] : `https://www.acrotokyo.com${m[1]}`;
      add(rawPath);
    }
    return urls;
  }

  if (source === 'kry') {
    for (const m of html.matchAll(/(?:https:\/\/www\.kry\.tokyo)?(\/items\/\d+)/gi)) {
      add(`https://www.kry.tokyo${m[1]}`);
    }
    return urls;
  }

  // lilimpark (MakeShop): brandcode=000000007379 or /shopdetail/000000007379
  for (const m of html.matchAll(/brandcode=(\d+)/gi)) {
    add(`https://lilimpark.jp/shopdetail/${m[1]}`);
  }
  for (const m of html.matchAll(/\/shopdetail\/(\d+)/gi)) {
    add(`https://lilimpark.jp/shopdetail/${m[1]}`);
  }
  return urls;
}

function cleanKeywordText(raw: string): string {
  return raw
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildStoreSearchQueries(
  source: OfficialImageSource,
  input: { query?: string; keywords: string[]; name: string; brand: string },
  maxQueries = 2,
): string[] {
  const cleanName = cleanKeywordText(input.name);
  const cleanQuery = cleanKeywordText(input.query || '');

  if (source === 'lolibrary') {
    const asciiCandidates = input.keywords.filter((k) => /[A-Za-z]{3,}/.test(k));
    return Array.from(new Set([...asciiCandidates, cleanName, input.name].filter(Boolean))).slice(
      0,
      maxQueries,
    );
  }

  if (source === 'acrotokyo') {
    const combined = `${input.brand} ${input.query || ''}`;
    let subBrand = '';
    if (/reflem|レフレム/i.test(combined)) subBrand = 'REFLEM';
    else if (/dimmoire|ディムモアール/i.test(combined)) subBrand = 'DimMoire';
    else if (/galfy|ガルフィー/i.test(combined)) subBrand = 'GALFY';
    else if (/travas|トラバス/i.test(combined)) subBrand = 'TRAVAS TOKYO';
    else if (/civarize/i.test(combined)) subBrand = 'CIVARIZE';
    else if (/ililil|イルイルイル/i.test(combined)) subBrand = 'ILILIL';

    const candidates: string[] = [];
    for (const raw of [...input.keywords, cleanQuery, cleanName]) {
      const k = cleanKeywordText(raw);
      if (!k) continue;
      if (subBrand && !new RegExp(subBrand.replace(/\s+/g, '\\s*'), 'i').test(k)) {
        candidates.push(`${subBrand} ${k}`);
      }
      candidates.push(k);
    }
    if (subBrand) candidates.push(subBrand);
    return Array.from(new Set(candidates.filter(Boolean))).slice(0, maxQueries);
  }

  const brandPattern =
    source === 'tokyokawaiilife'
      ? /\b(?:liz\s*lisa|tokyo\s*kawaii\s*life)\b|リズリサ/gi
      : source === 'kry'
        ? /\bkry(?:\s*clothing)?\b/gi
        : /\b(?:ma\*rs|mars|princess\s*melody|lilimpark)\b|マーズ|プリメロ/gi;

  const stripBrand = (raw: string) =>
    cleanKeywordText(raw.replace(brandPattern, ' '))
      .replace(/^[-·|/\\:\s]+|[-·|/\\:\s]+$/g, '')
      .trim();

  const rawCandidates = [
    ...input.keywords.map(stripBrand),
    stripBrand(cleanQuery),
    stripBrand(cleanName),
    cleanName,
  ];
  return Array.from(new Set(rawCandidates.filter((q) => q.length >= 2))).slice(0, maxQueries);
}

function buildStoreSearchUrl(source: OfficialImageSource, query: string): string {
  switch (source) {
    case 'tokyokawaiilife':
      return `https://www.tokyokawaiilife.jp/fs/lizlisaadmin/GoodsSearchList.html?_e_k=${encodeURIComponent('Ａ')}&keyword=${encodeURIComponent(query)}`;
    case 'acrotokyo':
      return `https://www.acrotokyo.com/p/search?keyword=${encodeURIComponent(query)}`;
    case 'kry':
      return `https://www.kry.tokyo/search?q=${encodeURIComponent(query)}`;
    case 'lilimpark':
      return `https://lilimpark.jp/shop/shopbrand.html?search=${encodeURIComponent(query)}`;
    case 'lolibrary':
    default:
      return `https://lolibrary.org/search?search=${encodeURIComponent(query)}`;
  }
}

function parseOfficialStorePage(
  source: OfficialImageSource,
  html: string,
  url: string,
): ParsedLolibraryItem {
  switch (source) {
    case 'tokyokawaiilife':
      return parseTokyoKawaiiLifeHtml(html, url);
    case 'acrotokyo':
      return parseAcroTokyoHtml(html, url);
    case 'kry':
      return parseKryBaseHtml(html, url);
    case 'lilimpark':
      return parseLilimparkHtml(html, url);
    case 'lolibrary':
    default:
      return parseLolibraryHtml(html, url);
  }
}

export async function fetchOfficialStoreMatch(input: {
  query?: string;
  keywords: string[];
  name: string;
  brand: string;
  category: string;
  uploadsDir: string;
  maxImages?: number;
  maxQueries?: number;
}): Promise<OfficialStoreMatch | null> {
  if (process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP === '1') {
    return null;
  }

  const sources = selectOfficialImageSources(input.brand, input.query || '');
  const maxImages = Math.max(1, Math.min(6, input.maxImages ?? 2));
  const maxQueries = Math.max(1, Math.min(3, input.maxQueries ?? 2));

  const brandHints = input.brand
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3);
  const catHint = input.category.toLowerCase();

  for (const source of sources) {
    const queries = buildStoreSearchQueries(source, input, maxQueries);
    for (const q of queries) {
      try {
        const searchUrl = buildStoreSearchUrl(source, q);
        const res = await fetch(searchUrl, {
          headers: STORE_FETCH_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;

        const html = decodeHtmlBuffer(await res.arrayBuffer(), res.headers.get('content-type') || '');
        const urls = extractStoreSearchProductUrls(source, html);
        if (urls.length === 0) continue;

        const candidates =
          source === 'lolibrary'
            ? urls
                .map((url) => {
                  const slug = url.toLowerCase();
                  let s = 0;
                  for (const bh of brandHints) {
                    if (slug.includes(bh)) s += 2;
                  }
                  if (catHint && slug.includes(catHint)) s += 2;
                  if (/mook|catalog|replica/.test(slug)) s -= 5;
                  return { url, s };
                })
                .sort((a, b) => b.s - a.s)
                .map((item) => item.url)
            : urls;

        for (const candidateUrl of candidates.slice(0, 2)) {
          try {
            const pageRes = await fetch(candidateUrl, {
              headers: STORE_FETCH_HEADERS,
              signal: AbortSignal.timeout(8000),
            });
            if (!pageRes.ok) continue;

            const pageHtml = decodeHtmlBuffer(
              await pageRes.arrayBuffer(),
              pageRes.headers.get('content-type') || '',
            );
            const parsed = parseOfficialStorePage(source, pageHtml, candidateUrl);
            if (parsed.imageUrls.length === 0) continue;

            const localImages = await mirrorLolibraryImages(
              parsed.imageUrls.slice(0, maxImages),
              input.uploadsDir,
            );
            if (localImages.length > 0) {
              return {
                source,
                storeLabel: OFFICIAL_STORE_LABELS[source],
                name: parsed.name,
                brand: parsed.brand || input.brand,
                url: parsed.sourceUrl,
                images: localImages,
                notes: parsed.notes,
              };
            }
          } catch {
            // Try next candidate URL
          }
        }
      } catch {
        // Graceful fallback when external site is unreachable or times out
      }
    }
  }

  return null;
}

export async function fetchOfficialImagesFromLolibrary(input: {
  keywords: string[];
  name: string;
  brand: string;
  category: string;
  uploadsDir: string;
}): Promise<string[]> {
  const match = await fetchOfficialStoreMatch(input);
  return match ? match.images : [];
}
