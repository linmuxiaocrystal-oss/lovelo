import crypto from 'node:crypto';
import type { Db } from './db.js';
import {
  decodeHtmlBuffer,
  decodeHtmlEntities,
  mapCategory,
  mapColor,
  mapStyleTag,
  mirrorLolibraryImages,
  parseAcroTokyoHtml,
  parseKryBaseHtml,
  parseLilimparkHtml,
  parseLolibraryHtml,
  parseTokyoKawaiiLifeHtml,
  stripTags,
  type ParsedLolibraryItem,
} from './lolibrary.js';
import { formatCatalogItem, type CatalogItemRow } from './routes/catalog.js';
import { ITEM_CATEGORIES } from './routes/items.js';
import type { SearchEngineProvider } from './webSearch.js';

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
  /** 是否真正认出了具体款式；false 时 name 仅作为内部检索用的外观描述，不会展示给用户 */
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
  const public_base_url = (map.ai_public_base_url ?? process.env.AI_PUBLIC_BASE_URL ?? '').trim();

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
    input.public_base_url !== undefined ? input.public_base_url.trim().replace(/\/+$/, '') : current.public_base_url;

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

function normalizeConfidence(raw: unknown): AiConfidence {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'high' || s === 'medium' || s === 'low') return s;
  return 'medium';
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

  const confidence = normalizeConfidence(parsed.confidence);
  const explicitRecognized = typeof parsed.recognized === 'boolean' ? parsed.recognized : null;
  const recognized = explicitRecognized ?? confidence === 'high';
  const name = typeof parsed.name === 'string' ? parsed.name.trim().slice(0, 80) : '';
  if (!name && explicitRecognized !== false) {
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

  const visual_features =
    typeof parsed.visual_features === 'string' ? parsed.visual_features.trim().slice(0, 180) : '';
  const notes = typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 200) : '';

  return {
    recognized,
    name,
    brand,
    category,
    color,
    style_tag,
    reference_price,
    search_keywords,
    confidence,
    visual_features,
    notes,
  };
}

function normalizeComparableName(raw: string): string {
  return raw.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/**
 * 只有拿到可靠证据才算识别成功：
 * 1) 视觉重排给出了 exact 同款候选；
 * 2) 用户查询或模型确认的具体款名与公共图鉴款名完整互相包含（至少 4 个字符）；
 * 3) 模型明确 recognized=true 且以 high confidence 确认了具体款名。
 */
export function isReliableAiIdentification(input: {
  parsed: Pick<AiIdentifyParsed, 'name' | 'confidence' | 'recognized'>;
  candidates?: Array<{ matchLevel: string }>;
  matchedCatalog?: Array<{ name: string }>;
  query?: string;
}): boolean {
  if ((input.candidates || []).some((c) => c.matchLevel === 'exact')) return true;

  const terms = [input.query || '', input.parsed.name || '']
    .map(normalizeComparableName)
    .filter((term) => term.length >= 4);
  if (terms.length > 0) {
    for (const item of input.matchedCatalog || []) {
      const catalogName = normalizeComparableName(item.name || '');
      if (catalogName.length < 4) continue;
      if (terms.some((term) => catalogName.includes(term) || term.includes(catalogName))) {
        return true;
      }
    }
  }

  return Boolean(
    input.parsed.recognized &&
      input.parsed.confidence === 'high' &&
      input.parsed.name.trim(),
  );
}

export async function identifyDressWithAi(
  settings: AiSettings,
  input: {
    query?: string;
    imageDataUrl?: string;
    imageDataUrls?: string[];
    feedback?: string;
    previousSummary?: string;
  },
): Promise<AiIdentifyParsed> {
  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key || !settings.model) {
    throw new Error('管理员尚未完整配置 AI 接口');
  }

  const systemPrompt = [
    '你是 Lolita（洛丽塔）、日系量产系/地雷系/亚文化以及中国国牌原创（淘宝国牌/小众手作）服饰图鉴与衣橱整理专家。请根据用户提供的照片（可能含正面图及领标/洗水标/柄图细节）与名称线索，识别该款式并严格只输出一个 JSON 对象（不要输出 Markdown 解释或多余文字）。',
    '识别原则：',
    '1. 优先读取图中的领标、洗水标、吊牌文字、商品水印或店铺名；有明确文字线索时直接锁定对应品牌与系列。',
    '2. 准确区分传统日牌 Lolita（高腰印花/蕾丝茶会风）、日系量产系/地雷系/亚文化（Setup两件套/荷叶边领结/珍珠扣/卫衣/夹克）以及国牌原创（仲夏物语/梗豆物语/甜心糖果屋/南鹿鸣等）。切勿把国牌或量产系款式硬猜成 AP 或 Baby。',
    '3. 只有能明确确认某件真实存在的具体款式时，才设 recognized=true 并给出官方/常用全称、confidence="high"。若只能辨别特征与大致风格而无法确定精确款名，必须设 recognized=false，严禁瞎编官方款名、品牌或价格：此时 name 只允许填写「准确视觉特征 + 型制」作为内部检索工作名（例如 "黑粉双排扣荷叶边蝴蝶结短款连衣裙 OP"，不会展示给用户），confidence 设为 "low" 或 "medium"，品牌无法确认时留空 ""，reference_price 必须为 null。',
    '4. 两件套/Setup 优先归为 SET，吊带半裙/背带半裙归为 SK，连衣裙归为 OP（传统高腰带拉链大裙摆背带裙归为 JSK），衬衫/卫衣/针织外套归为 BLOUSE。',
    'JSON 字段定义：',
    '- "name": 字符串，单品名称（最多60字）。',
    `- "brand": 字符串，品牌名；常见品牌参考：${POPULAR_BRANDS_HINT.join(' / ')}；完全无法判断时留空 ""。`,
    `- "category": 字符串，必须严格从以下枚举中选一个：${ITEM_CATEGORIES.join(' / ')}。`,
    `- "color": 字符串，必须严格从以下枚举中选一个：${ALLOWED_COLORS.join(' / ')}。`,
    `- "style_tag": 字符串，必须严格从以下枚举中选一个：${ALLOWED_STYLES.join(' / ')}。`,
    '- "reference_price": 数字或 null。参考人民币入手价/发售价（只填大致公认价格的数字，不带货币符号；不确定时必须填 null，不要乱猜）。',
    '- "confidence": 字符串，必须为 "high" | "medium" | "low" 之一。',
    '- "recognized": 布尔值。确认了具体真实款式才为 true；只是外观特征描述、无法确定具体是哪一款时必须为 false。',
    '- "visual_features": 字符串，简述1句衣服关键视觉要素（领型、柄图、蝴蝶结位置、袖型、材质等，供后续图库比对）。',
    '- "notes": 字符串，精简单品备注（如柄图主题/发售年份/领标文字，无法判断留空 ""）。',
    '- "search_keywords": 字符串数组（最多4个）。传统日牌给英文官方关键词（供 Lolibrary 检索）；日系量产/地雷品牌（Liz Lisa、梦展望/DearMyLove、REFLEM、DimMoire、GALFY、TRAVAS TOKYO、KRY、MA*RS）优先给日文片假名/汉字或官方短款名（如 "セットアップ"、"パーカー"、"ワンピース"）；国牌给中文官方店名/款名。',
  ].join('\n');

  const cleanQuery = (input.query || '').trim();
  const cleanFeedback = (input.feedback || '').trim();
  const cleanPrev = (input.previousSummary || '').trim();

  const textParts: string[] = [];
  if (cleanQuery) {
    textParts.push(`用户提供的名称/线索：${cleanQuery}`);
  }
  if (cleanPrev) {
    textParts.push(`上一轮识别参考：${cleanPrev}`);
  }
  if (cleanFeedback) {
    textParts.push(`用户补充纠偏线索（请重点参考并修正）：${cleanFeedback}`);
  }
  const userText =
    textParts.length > 0
      ? `请识别这款服饰或小物单品并补全信息。\n${textParts.join('\n')}`
      : '请识别图片中的服饰或小物单品并补全信息。';

  const images = (input.imageDataUrls && input.imageDataUrls.length > 0
    ? input.imageDataUrls
    : input.imageDataUrl
      ? [input.imageDataUrl]
      : []
  ).slice(0, 2);

  const userContent =
    images.length > 0
      ? [
          { type: 'text', text: userText },
          ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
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
  | 'lilimpark'
  | 'dreamvs';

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
  dreamvs: '梦展望官网',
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
  if (/梦展望|夢展望|dreamvs|dear\s*my\s*love|yumetenbo|diable\s*baiser/i.test(s)) return 'dreamvs';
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
      : source === 'dreamvs'
        ? /\b(?:dreamvs|dear\s*my\s*love(?:\s*(?:rose|whip))?|yumetenbo)\b|梦展望|夢展望/gi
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
    case 'dreamvs':
      return `https://services.mybcapps.com/bc-sf-filter/search?shop=yumetenbo.myshopify.com&q=${encodeURIComponent(query)}&limit=8`;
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

export function extractDreamvsSearchCandidates(payload: unknown): StoreSearchCandidateItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const products = (payload as { products?: unknown[] }).products;
  if (!Array.isArray(products)) return [];

  const scored: Array<{ item: StoreSearchCandidateItem; priority: number }> = [];
  const seen = new Set<string>();

  for (const raw of products) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as {
      title?: unknown;
      handle?: unknown;
      vendor?: unknown;
      price_min?: unknown;
      images_info?: Array<{ src?: unknown }>;
      images?: Record<string, unknown>;
    };
    const handle = typeof p.handle === 'string' ? p.handle.trim() : '';
    const rawTitle = typeof p.title === 'string' ? decodeHtmlEntities(p.title) : '';
    if (!handle || !rawTitle) continue;
    const cleanTitle = rawTitle.replace(/^(?:\s*【[^】]+】\s*)+/g, '').replace(/\s+/g, ' ').trim() || rawTitle;
    const url = `https://dreamvs.jp/products/${handle}`;
    if (seen.has(url)) continue;
    seen.add(url);

    let imageUrl = '';
    if (Array.isArray(p.images_info) && typeof p.images_info[0]?.src === 'string') {
      imageUrl = p.images_info[0].src.trim();
    } else if (p.images && typeof p.images === 'object') {
      const firstVal = Object.values(p.images).find((v): v is string => typeof v === 'string');
      if (firstVal) imageUrl = firstVal.trim();
    }

    const vendor = typeof p.vendor === 'string' ? p.vendor.trim() : '';
    const isGirlyBrand = /DearMyLove|Rose|Whip|Diable/i.test(vendor);
    const displayBrand = /Diable/i.test(vendor)
      ? 'Diable baiser'
      : /Newlyme/i.test(vendor)
        ? 'Newlyme'
        : 'DearMyLove';
    const priceNum = Number(p.price_min);
    const priceText = Number.isFinite(priceNum) && priceNum > 0 ? `${Math.round(priceNum)}円` : '';

    scored.push({
      priority: isGirlyBrand ? 2 : 1,
      item: {
        title: cleanTitle.slice(0, 100),
        url,
        imageUrl,
        priceText,
        brand: displayBrand,
      },
    });
  }

  scored.sort((a, b) => b.priority - a.priority);
  return scored.map((s) => s.item);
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

export interface StoreSearchCandidateItem {
  title: string;
  url: string;
  imageUrl: string;
  priceText: string;
  brand: string;
}

export interface RawStoreCandidate {
  id: string;
  title: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  source: OfficialImageSource | 'catalog' | 'web_lens' | 'web_image';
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

function inferAcroSubBrand(text: string, fallback = 'ACRO TOKYO'): string {
  if (/REFLEM|レフレム|\brf\d/i.test(text)) return 'REFLEM';
  if (/DimMoire|ディムモアール|\bdim\d/i.test(text)) return 'DimMoire';
  if (/GALFY|ガルフィー|\bgal\d/i.test(text)) return 'GALFY';
  if (/TRAVAS\s*TOKYO|トラバス|\btrv\d/i.test(text)) return 'TRAVAS TOKYO';
  if (/CIVARIZE/i.test(text)) return 'CIVARIZE';
  if (/ILILIL|イルイルイル/i.test(text)) return 'ILILIL';
  return fallback;
}

export function extractStoreSearchCandidates(
  source: OfficialImageSource,
  html: string,
): StoreSearchCandidateItem[] {
  const out: StoreSearchCandidateItem[] = [];
  const seen = new Set<string>();
  const pushItem = (item: StoreSearchCandidateItem) => {
    const cleanUrl = item.url.split('#')[0].trim();
    if (!cleanUrl || seen.has(cleanUrl) || !item.title.trim()) return;
    seen.add(cleanUrl);
    out.push({
      ...item,
      url: cleanUrl,
      title: decodeHtmlEntities(item.title).replace(/\s+/g, ' ').trim().slice(0, 100),
      imageUrl: decodeHtmlEntities(item.imageUrl).trim(),
      priceText: decodeHtmlEntities(item.priceText).trim(),
    });
  };

  if (source === 'tokyokawaiilife') {
    const blocks = html.split(/(?=<div[^>]+class=["'][^"']*\bgl_Item\b)/i);
    for (const blk of blocks) {
      const urlMatch = blk.match(
        /href=["']((?:https:\/\/www\.tokyokawaiilife\.jp)?\/fs\/lizlisaadmin\/(?:(?!c\/)[^"'#?\s]+\/)?\d{3}-\d{4}-\d+)["']/i,
      );
      if (!urlMatch?.[1]) continue;
      const fullUrl = urlMatch[1].startsWith('http')
        ? urlMatch[1]
        : `https://www.tokyokawaiilife.jp${urlMatch[1]}`;
      const imgMatch = blk.match(/src=["'](https:\/\/lizlisaadmin\.fs-storage\.jp\/[^"']+)["']/i);
      const h2Match = blk.match(/<h2[^>]*class=["'][^"']*itemGroup[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i);
      const priceMatch = blk.match(/class=["'][^"']*itemPrice[^"']*["'][^>]*>([^<]+)</i);
      const title = h2Match?.[1] ? stripTags(h2Match[1]) : '';
      if (!title) continue;
      pushItem({
        title,
        url: fullUrl,
        imageUrl: imgMatch?.[1] || '',
        priceText: priceMatch?.[1] ? stripTags(priceMatch[1]) : '',
        brand: 'Liz Lisa',
      });
    }
    return out;
  }

  if (source === 'acrotokyo') {
    const blocks = html.split(/(?=fs-c-productListItem["'\s])/i);
    for (const blk of blocks) {
      const urlMatch = blk.match(
        /href=["']((?:https:\/\/www\.acrotokyo\.com)?\/c\/(?:item|[^"'/\s]+)\/([A-Za-z0-9_-]*\d[A-Za-z0-9_-]*))["']/i,
      );
      if (!urlMatch?.[1]) continue;
      const fullUrl = urlMatch[1].startsWith('http')
        ? urlMatch[1]
        : `https://www.acrotokyo.com${urlMatch[1]}`;
      const imgMatch = blk.match(
        /(?:data-layzr|src)=["'](https:\/\/acrotokyo\.itembox\.cloud\/product\/[^"']+)["']/i,
      );
      const nameHeading =
        blk.match(/fs-c-productNameHeading[^>]*>([\s\S]*?)<\/(?:h\d|div|p|a)/i)?.[1] ||
        blk.match(/fs-c-productListItem__productName[^>]*>([\s\S]*?)<\/(?:h\d|div|p|a)/i)?.[1] ||
        '';
      let title = nameHeading ? stripTags(nameHeading) : '';
      if (!title) {
        const anchorTexts = [...blk.matchAll(/<a[^>]+href=["'][^"']*\/c\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
          .map((m) => stripTags(m[1]))
          .filter((t) => t.length >= 2);
        title = anchorTexts[0] || urlMatch[2];
      }
      const priceMatch = blk.match(/fs-c-price__value[^>]*>\s*([\d,]+)/i)?.[1];
      pushItem({
        title,
        url: fullUrl,
        imageUrl: imgMatch?.[1] || '',
        priceText: priceMatch ? `${priceMatch}円` : '',
        brand: inferAcroSubBrand(`${title} ${urlMatch[2]}`),
      });
    }
    return out;
  }

  if (source === 'kry') {
    const blocks = html.split(/(?=<div[^>]+class=["'](?:[^"']*\s)?item(?:\s[^"']*)?["'])/i);
    for (const blk of blocks) {
      const urlMatch = blk.match(/href=["']((?:https:\/\/www\.kry\.tokyo)?\/items\/\d+)["']/i);
      if (!urlMatch?.[1]) continue;
      const fullUrl = urlMatch[1].startsWith('http')
        ? urlMatch[1]
        : `https://www.kry.tokyo${urlMatch[1]}`;
      const imgMatch = blk.match(
        /(?:data-src|data-srcset|src)=["'](https:\/\/baseec-img-mng\.akamaized\.net\/images\/item\/origin\/[^"'\s]+)["']/i,
      );
      const altTitle = blk.match(/alt=["']([^"']{2,100})["']/i)?.[1] || '';
      const nameTag = blk.match(/class=["'][^"']*(?:item-title|itemName|name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|div|h\d|span)/i)?.[1];
      const rawTitle = (nameTag ? stripTags(nameTag) : '') || decodeHtmlEntities(altTitle);
      const cleanTitle = rawTitle.replace(/^(?:\s*【[^】]+】\s*)+/g, '').trim() || rawTitle;
      if (!cleanTitle) continue;
      const priceMatch =
        blk.match(/(?:JPY\s*|¥|￥)\s*([\d,]{3,})/i)?.[1] || blk.match(/([\d,]{3,})\s*円/)?.[1] || '';
      pushItem({
        title: cleanTitle,
        url: fullUrl,
        imageUrl: imgMatch?.[1] || '',
        priceText: priceMatch ? `${priceMatch}円` : '',
        brand: 'KRY clothing',
      });
    }
    return out;
  }

  if (source === 'lilimpark') {
    const blocks = html.split(/(?=<div[^>]+class=["'][^"']*innerBox[^"']*["'])/i);
    for (const blk of blocks) {
      const codeMatch = blk.match(/brandcode=(\d+)/i) || blk.match(/\/shopdetail\/(\d+)/i);
      if (!codeMatch?.[1]) continue;
      const fullUrl = `https://lilimpark.jp/shopdetail/${codeMatch[1]}`;
      const imgMatch = blk.match(
        /src=["'](https:\/\/makeshop-multi-images\.akamaized\.net\/[^"']+)["']/i,
      );
      const nameMatch = blk.match(/<p[^>]+class=["']?name["']?[^>]*>([\s\S]*?)<\/p>/i)?.[1];
      const altTitle = blk.match(/alt=["']([^"']{2,100})["']/i)?.[1] || '';
      const rawTitle = (nameMatch ? stripTags(nameMatch) : '') || decodeHtmlEntities(altTitle);
      const cleanTitle = rawTitle
        .replace(/^(?:\s*【[^】]+】\s*)+/g, '')
        .replace(/\s+size-[^\s-]+$/i, '')
        .trim();
      if (!cleanTitle) continue;
      const priceMatch = blk.match(/<p[^>]+class=["']?price["']?[^>]*>([^<]+)/i)?.[1] || '';
      const brand = /Princess\s*Melody|プリメロ/i.test(rawTitle) ? 'Princess Melody' : 'MA*RS';
      pushItem({
        title: cleanTitle,
        url: fullUrl,
        imageUrl: imgMatch?.[1] || '',
        priceText: stripTags(priceMatch),
        brand,
      });
    }
    return out;
  }

  // lolibrary
  const itemMatches = [...html.matchAll(/https:\/\/lolibrary\.org\/items\/([A-Za-z0-9_-]+)/g)];
  for (const m of itemMatches) {
    const itemUrl = m[0];
    if (seen.has(itemUrl)) continue;
    const idx = m.index ?? 0;
    const windowHtml = html.slice(Math.max(0, idx - 650), Math.min(html.length, idx + 450));
    const anchorTitle = windowHtml.match(
      new RegExp(`<a[^>]+href=["']${itemUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>([\\s\\S]*?)<\\/a>`, 'i'),
    )?.[1];
    const titleAttr = windowHtml.match(/title=["']([^"']{3,90})["']/i)?.[1];
    const title = (anchorTitle ? stripTags(anchorTitle) : '') || titleAttr || m[1].replace(/-/g, ' ');
    const imgMatch = windowHtml.match(
      /https:\/\/(?:cdn\.lolibrary\.org|lolibrary\.nyc3\.digitaloceanspaces\.com)\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/i,
    );
    pushItem({
      title,
      url: itemUrl,
      imageUrl: imgMatch?.[0] || '',
      priceText: '',
      brand: '',
    });
  }
  return out;
}

export async function searchOfficialStoreCandidates(input: {
  query?: string;
  keywords: string[];
  name: string;
  brand: string;
  category: string;
  maxCandidates?: number;
}): Promise<RawStoreCandidate[]> {
  if (process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP === '1') {
    return [];
  }

  const sources = selectOfficialImageSources(input.brand, input.query || '');
  const maxCandidates = Math.max(1, Math.min(8, input.maxCandidates ?? 6));
  const collected: RawStoreCandidate[] = [];
  const seenUrls = new Set<string>();

  const brandHints = input.brand
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3);
  const catHint = input.category.toLowerCase();

  for (const source of sources) {
    const queries = buildStoreSearchQueries(source, input, 2);
    for (const q of queries) {
      if (collected.length >= maxCandidates) break;
      try {
        const searchUrl = buildStoreSearchUrl(source, q);
        const res = await fetch(searchUrl, {
          headers:
            source === 'dreamvs'
              ? { ...STORE_FETCH_HEADERS, Accept: 'application/json' }
              : STORE_FETCH_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;

        let items: StoreSearchCandidateItem[];
        if (source === 'dreamvs') {
          items = extractDreamvsSearchCandidates(await res.json());
        } else {
          const html = decodeHtmlBuffer(await res.arrayBuffer(), res.headers.get('content-type') || '');
          items = extractStoreSearchCandidates(source, html);
        }
        if (items.length === 0) continue;

        if (source === 'lolibrary') {
          items = items
            .map((it) => {
              const slug = it.url.toLowerCase();
              let s = it.imageUrl ? 1 : 0;
              for (const bh of brandHints) {
                if (slug.includes(bh)) s += 2;
              }
              if (catHint && slug.includes(catHint)) s += 2;
              if (/mook|catalog|replica/.test(slug)) s -= 5;
              return { it, s };
            })
            .sort((a, b) => b.s - a.s)
            .map((x) => x.it);

          // Fetch detail page for top Lolibrary hits when search card lacked image/brand
          for (let i = 0; i < Math.min(2, items.length); i++) {
            if (items[i].imageUrl && items[i].brand) continue;
            try {
              const pageRes = await fetch(items[i].url, {
                headers: STORE_FETCH_HEADERS,
                signal: AbortSignal.timeout(6000),
              });
              if (pageRes.ok) {
                const pageHtml = await pageRes.text();
                const parsed = parseLolibraryHtml(pageHtml, items[i].url);
                items[i] = {
                  ...items[i],
                  title: parsed.name || items[i].title,
                  brand: parsed.brand || items[i].brand,
                  imageUrl: parsed.imageUrls[0] || items[i].imageUrl,
                };
              }
            } catch {
              // Keep search card entry
            }
          }
        }

        for (const it of items) {
          if (seenUrls.has(it.url)) continue;
          seenUrls.add(it.url);
          collected.push({
            id: `${source}:${crypto.createHash('md5').update(it.url).digest('hex').slice(0, 10)}`,
            title: it.title,
            brand: it.brand || input.brand,
            category: mapCategory(it.title) || input.category,
            color: mapColor(it.title) || '',
            style_tag: mapStyleTag(it.brand || input.brand, it.title),
            reference_price: null,
            source,
            sourceLabel: OFFICIAL_STORE_LABELS[source],
            url: it.url,
            remoteImageUrl: it.imageUrl,
            localImageUrl: '',
            priceText: it.priceText,
          });
          if (collected.length >= maxCandidates) break;
        }
        if (collected.length >= 4) break;
      } catch {
        // Graceful fallback when external site is unreachable or times out
      }
    }
  }

  return collected;
}

export async function rerankAndSynthesizeWithAi(
  settings: AiSettings,
  input: {
    userImageDataUrls: string[];
    initialParsed: AiIdentifyParsed;
    candidates: Array<RawStoreCandidate & { previewDataUrl?: string }>;
    query?: string;
    feedback?: string;
  },
): Promise<{
  refined: AiIdentifyParsed;
  ranked: Array<{ id: string; matchLevel: 'exact' | 'similar' | 'unrelated'; matchScore: number }>;
}> {
  const defaultRanked = input.candidates.map((c, idx) => ({
    id: c.id,
    matchLevel: (idx === 0 ? 'similar' : 'similar') as 'similar',
    matchScore: Math.max(40, 75 - idx * 8),
  }));

  if (input.candidates.length === 0) {
    return { refined: input.initialParsed, ranked: [] };
  }

  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key || !settings.model) {
    return { refined: input.initialParsed, ranked: defaultRanked };
  }

  const visualCandidates = input.candidates.filter((c) => Boolean(c.previewDataUrl)).slice(0, 5);
  const numberedLines = input.candidates.map((c, idx) => {
    const parts = [
      `[${idx + 1}] id="${c.id}"`,
      `来源=${c.sourceLabel}`,
      `标题="${c.title}"`,
      c.brand ? `品牌="${c.brand}"` : '',
      c.priceText ? `价格=${c.priceText}` : '',
    ].filter(Boolean);
    return parts.join(' | ');
  });

  const systemPrompt = [
    '你是 Lolita 与日系/国牌服饰的视觉查重与图鉴校对专家。请对照【用户原图】与【候选同款列表及候选图】，严格只输出一个 JSON 对象（不要 Markdown 解释）。',
    '任务要求：',
    '1. 逐一判断每个候选商品是否与用户服饰为同一款（exact：同款/同系列不同配色，75~100分）、相似款（similar：同品牌类似版型或相近元素，40~74分）、或无关款式（unrelated：明显不是同一件衣服，0~39分，例如用户穿黑色地雷系而候选是白色甜美款则必须判为 unrelated）。',
    '2. 若有 exact 匹配候选，请优先采用该真实商品的准确官方款名、品牌、品类、风格校准 final 字段，并将 final.confidence 设为 "high"、final.recognized 设为 true。若全都是 similar / unrelated 或无确切匹配，必须将 final.recognized 设为 false，final.confidence 设为 "low" 或 "medium"：final.name 只作为内部参考的外观描述，严禁冒充官方款名或张冠李戴。',
    'JSON 格式：',
    '{',
    '  "ranked": [{"id": "候选id", "matchLevel": "exact|similar|unrelated", "matchScore": 0到100整数}],',
    '  "final": {',
    '    "name": "...", "brand": "...", "category": "JSK|OP|SK|SET|BLOUSE|KC|PETTICOAT|SHOES|ACCESSORY",',
    '    "color": "...", "style_tag": "...", "reference_price": null或人民币数字,',
    '    "recognized": true或false, "confidence": "high|medium|low", "notes": "精简1句补充说明"',
    '  }',
    '}',
  ].join('\n');

  const introText = [
    input.query ? `用户输入：${input.query}` : '',
    input.feedback ? `用户纠偏线索：${input.feedback}` : '',
    `初筛识别：${input.initialParsed.brand ? `${input.initialParsed.brand} ` : ''}${input.initialParsed.name}（视觉特征：${input.initialParsed.visual_features || '无'}）`,
    '候选商品清单：',
    ...numberedLines,
  ]
    .filter(Boolean)
    .join('\n');

  const contentParts: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
    { type: 'text', text: introText },
  ];

  input.userImageDataUrls.slice(0, 2).forEach((url, idx) => {
    contentParts.push({ type: 'text', text: `【用户原图 ${idx + 1}】` });
    contentParts.push({ type: 'image_url', image_url: { url } });
  });

  visualCandidates.forEach((cand) => {
    if (!cand.previewDataUrl) return;
    contentParts.push({ type: 'text', text: `【候选图 id="${cand.id}"：${cand.title}】` });
    contentParts.push({ type: 'image_url', image_url: { url: cand.previewDataUrl } });
  });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contentParts },
        ],
      }),
      signal: AbortSignal.timeout(35000),
    });
    if (!res.ok) {
      return { refined: input.initialParsed, ranked: defaultRanked };
    }
    const data = await res.json();
    const rawText = extractResponseText(data);
    const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const sliceSource = fenced ? fenced[1].trim() : withoutThink;
    const first = sliceSource.indexOf('{');
    const last = sliceSource.lastIndexOf('}');
    if (first === -1 || last <= first) {
      return { refined: input.initialParsed, ranked: defaultRanked };
    }
    const parsed = JSON.parse(sliceSource.slice(first, last + 1)) as {
      ranked?: Array<{ id?: unknown; matchLevel?: unknown; matchScore?: unknown }>;
      final?: Record<string, unknown>;
    };

    const rankedMap = new Map<
      string,
      { id: string; matchLevel: 'exact' | 'similar' | 'unrelated'; matchScore: number }
    >();
    if (Array.isArray(parsed.ranked)) {
      for (const r of parsed.ranked) {
        const id = typeof r?.id === 'string' ? r.id.trim() : '';
        if (!id) continue;
        const lvl =
          r.matchLevel === 'exact' || r.matchLevel === 'similar' || r.matchLevel === 'unrelated'
            ? r.matchLevel
            : 'similar';
        const scoreNum = Number(r.matchScore);
        const score = Number.isFinite(scoreNum)
          ? Math.max(0, Math.min(100, Math.round(scoreNum)))
          : lvl === 'exact'
            ? 88
            : lvl === 'unrelated'
              ? 15
              : 58;
        rankedMap.set(id, { id, matchLevel: lvl, matchScore: score });
      }
    }

    const ranked = input.candidates.map((c, idx) => {
      const hit = rankedMap.get(c.id);
      if (hit) return hit;
      return {
        id: c.id,
        matchLevel: 'similar' as const,
        matchScore: Math.max(35, 65 - idx * 6),
      };
    });

    const f = parsed.final;
    let refined = input.initialParsed;
    if (f && typeof f === 'object') {
      const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 80) : input.initialParsed.name;
      const brand = typeof f.brand === 'string' ? f.brand.trim().slice(0, 60) : input.initialParsed.brand;
      const category = f.category ? normalizeCategory(f.category) : input.initialParsed.category;
      const color = f.color ? normalizeColor(f.color) : input.initialParsed.color;
      const style_tag = f.style_tag ? normalizeStyle(f.style_tag) : input.initialParsed.style_tag;
      let reference_price = input.initialParsed.reference_price;
      if (f.reference_price !== undefined && f.reference_price !== null && f.reference_price !== '') {
        const n = Number(f.reference_price);
        if (Number.isFinite(n) && n >= 0 && n <= 999999) {
          reference_price = Math.round(n * 100) / 100;
        }
      }
      const confidence = f.confidence ? normalizeConfidence(f.confidence) : input.initialParsed.confidence;
      const recognized =
        typeof f.recognized === 'boolean' ? f.recognized : confidence === 'high';
      const notes =
        typeof f.notes === 'string' && f.notes.trim()
          ? f.notes.trim().slice(0, 200)
          : input.initialParsed.notes;

      refined = {
        ...input.initialParsed,
        name,
        brand,
        category,
        color,
        style_tag,
        reference_price,
        confidence,
        recognized,
        notes,
      };
    }

    return { refined, ranked };
  } catch {
    return { refined: input.initialParsed, ranked: defaultRanked };
  }
}

export interface AiRefineSessionRow {
  token: string;
  user_id: number;
  free_retries_left: number;
  previous_summary: string;
  created_at: string;
  expires_at: string;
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
          headers:
            source === 'dreamvs'
              ? { ...STORE_FETCH_HEADERS, Accept: 'application/json' }
              : STORE_FETCH_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;

        if (source === 'dreamvs') {
          const items = extractDreamvsSearchCandidates(await res.json());
          for (const hit of items.slice(0, 2)) {
            if (!hit.imageUrl) continue;
            const localImages = await mirrorLolibraryImages([hit.imageUrl], input.uploadsDir);
            if (localImages.length > 0) {
              return {
                source,
                storeLabel: OFFICIAL_STORE_LABELS[source],
                name: hit.title,
                brand: hit.brand || input.brand || 'DearMyLove',
                url: hit.url,
                images: localImages,
                notes: `${hit.priceText ? `发售价 ¥${hit.priceText} · ` : ''}梦展望: ${hit.url}`,
              };
            }
          }
          continue;
        }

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
