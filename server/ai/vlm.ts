import { ITEM_CATEGORIES } from '../routes/items.js';
import {
  ALLOWED_COLORS,
  ALLOWED_STYLES,
  POPULAR_BRANDS_HINT,
  buildChatCompletionsUrl,
  type AiConfidence,
  type AiIdentifyParsed,
  type AiSettings,
  type RawCandidate,
} from './config.js';

export type CandidateMatchLevel = 'exact' | 'similar' | 'unrelated';

export interface RankedScore {
  id: string;
  matchLevel: CandidateMatchLevel;
  matchScore: number;
}

const QWEN_NATIVE_SEARCH_HOST_RE = /dashscope\.aliyuncs\.com|qianwenaiapi\.com/i;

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

function normalizeConfidence(raw: unknown): AiConfidence {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'high' || s === 'medium' || s === 'low') return s;
  return 'medium';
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

function extractJsonObject(rawText: string): Record<string, unknown> {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : withoutThink;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI 返回格式未能识别，请重试');
  }
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('AI 返回数据解析失败，请重试');
  }
}

function normalizeParsedObject(parsed: Record<string, unknown>): AiIdentifyParsed {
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

export function parseAiJsonResponse(rawText: string): AiIdentifyParsed {
  return normalizeParsedObject(extractJsonObject(rawText));
}

function normalizeComparableName(raw: string): string {
  return raw.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/**
 * 只有拿到可靠证据才算识别成功：
 * 1) 候选重排给出了 exact 同款候选；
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

function parseErrorMessage(rawBody: string, status: number): string {
  let detail = `HTTP ${status}`;
  try {
    const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } | string; message?: string };
    if (typeof parsedErr?.error === 'string') detail = parsedErr.error;
    else if (parsedErr?.error?.message) detail = parsedErr.error.message;
    else if (parsedErr?.message) detail = parsedErr.message;
  } catch {
    if (rawBody.trim()) detail = rawBody.trim().slice(0, 140);
  }
  return detail;
}

async function callChatCompletion(
  endpoint: string,
  settings: AiSettings,
  payload: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; rawBody: string }> {
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求失败';
    throw new Error(`AI 服务连接失败：${msg}`);
  }
  const rawBody = await res.text();
  return { ok: res.ok, status: res.status, rawBody };
}

/**
 * 单次多模态 VLM 综合识别与候选比对：
 * - 若有候选（Serper 以图搜图 / 全网搜图 / 公共图鉴），同时对候选做 exact / similar / unrelated 打分；
 * - 若有 exact 候选，优先采用其官方款名/品牌/品类等字段；
 * - 若候选为空或无 exact，不会强制推翻模型自己的高置信判断；只要模型本身明确认出了具体款式，仍可返回 recognized=true, confidence="high"。
 */
export async function analyzeAndSelectWithAi(
  settings: AiSettings,
  input: {
    userImageDataUrls: string[];
    candidates: Array<RawCandidate & { previewDataUrl?: string }>;
    query?: string;
    feedback?: string;
    previousSummary?: string;
  },
): Promise<{ parsed: AiIdentifyParsed; ranked: RankedScore[] }> {
  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key || !settings.model) {
    throw new Error('管理员尚未完整配置 AI 接口');
  }

  const candidateIds = new Set(input.candidates.map((c) => c.id));
  const hasCandidates = input.candidates.length > 0;

  const systemPrompt = [
    '你是 Lolita（洛丽塔）、日系量产系/地雷系/亚文化以及中国国牌原创服饰图鉴与视觉查重专家。请结合【用户照片】（含领标/洗水标/柄图）、【文字线索】以及可能提供的【搜图/图鉴候选】，严格只输出一个 JSON 对象（不要输出 Markdown 解释）。',
    '核心判定规则：',
    '1. 优先读取图中的领标、洗水标、吊牌文字或水印，结合传统日牌 Lolita、日系量产/地雷（Liz Lisa、DearMyLove/梦展望、Ank Rouge、MA*RS、REFLEM、DimMoire、KRY、Amilige 等）和国牌原创特征判断，切勿把量产系或国牌硬猜成 AP/Baby。',
    '2. 若提供了候选商品清单，逐一判断每个候选为 exact（同款/同系列不同配色，75~100分）、similar（同品牌相似版型或相近元素，40~74分）或 unrelated（明显不是同一件，0~39分）。',
    '3. 若存在 exact 匹配候选，请优先采用该真实商品的官方款名、品牌、品类、色系、风格校准 final 字段，并将 final.recognized 设为 true、final.confidence 设为 "high"。',
    '4. 即使候选为空、或候选中没有 exact（均为 similar/unrelated），也不要机械判错：如果你凭借自身知识或联网信息明确认出了照片/线索对应的真实具体款式，请直接填写真实款名与品牌，并将 final.recognized 设为 true、final.confidence 设为 "high"。',
    '5. 只有当「候选无 exact」且「你自己也无法确认具体是哪一款真实商品」时，才将 final.recognized 设为 false、final.confidence 设为 "low" 或 "medium"、final.reference_price 设为 null（此时 name 留空 "" 或仅填外观特征描述，严禁瞎编款名/品牌/价格）。',
    '6. 两件套/Setup 归 SET，背带/吊带半裙归 SK，连衣裙归 OP（传统高腰大裙摆背带裙归 JSK），衬衫/卫衣/针织外套归 BLOUSE。',
    '7. 真人上身照抗干扰：若照片中有人物穿着裙子，请主动忽略人脸、头发/头饰、姿势、背景环境、内搭衬衫、外搭开衫/外套、包包以及滤镜色偏，仅聚焦主裙子的柄图图案、胸前蕾丝与蝴蝶结排布、领型和版型轮廓去比对官方候选图。',
    '8. 请在 final.search_keywords 中给出 2~4 个便于中文或日文二次搜图的特征关键词（如品牌+主柄图+品类），以便未直接命中时辅助检索。',
    '9. 非服饰红线（极重要）：本应用只收录 Lolita / 量产系 / 地雷系 / 亚文化 / 国牌服饰及配套穿戴小物（头饰、蝴蝶结、鞋袜、包袋、裙撑、阳伞等）。任何非穿戴/偏题商品——包括但不限于香水/香氛（如 Moschino Toy 小熊香水）、美妆护肤、食品甜点/蛋糕、动漫电影角色、游乐设施、普通毛绒玩具或电子产品——在 ranked 中一律必须标为 unrelated（0 分），严禁判为 exact 或写入 final；若因此无法确认具体真实服饰款，请返回 recognized: false、confidence: "low"、name: ""。',
    '严格按以下 JSON 结构输出：',
    '{',
    '  "ranked": [{"id": "候选id", "matchLevel": "exact|similar|unrelated", "matchScore": 0到100整数}],',
    '  "final": {',
    '    "recognized": true或false,',
    '    "name": "单品名称（最多60字）",',
    `    "brand": "品牌名，参考：${POPULAR_BRANDS_HINT.join(' / ')}；无法确认留空",`,
    `    "category": "${ITEM_CATEGORIES.join('|')}",`,
    `    "color": "${ALLOWED_COLORS.join('|')}",`,
    `    "style_tag": "${ALLOWED_STYLES.join('|')}",`,
    '    "reference_price": null或人民币参考价数字,',
    '    "search_keywords": ["中文或日文关键词1", "关键词2"],',
    '    "confidence": "high|medium|low",',
    '    "notes": "精简1句补充说明（无法判断留空）"',
    '  }',
    '}',
  ].join('\n');

  const textParts: string[] = [];
  if (input.query?.trim()) textParts.push(`用户提供的名称/线索：${input.query.trim()}`);
  if (input.previousSummary?.trim()) textParts.push(`上一轮识别参考：${input.previousSummary.trim()}`);
  if (input.feedback?.trim()) textParts.push(`用户补充纠偏线索（请重点参考并修正）：${input.feedback.trim()}`);

  if (hasCandidates) {
    textParts.push('搜图/图鉴候选清单：');
    input.candidates.forEach((c, idx) => {
      const line = [
        `[${idx + 1}] id="${c.id}"`,
        `来源=${c.sourceLabel}`,
        `标题="${c.title}"`,
        c.brand ? `品牌="${c.brand}"` : '',
        c.priceText ? `价格=${c.priceText}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      textParts.push(line);
    });
  } else {
    textParts.push('当前无外部搜图或图鉴候选，请直接根据图片与文字线索识别具体款式。');
  }

  const contentParts: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
    {
      type: 'text',
      text: `请识别这款服饰或小物单品并返回 JSON。\n${textParts.join('\n')}`,
    },
  ];

  input.userImageDataUrls.slice(0, 2).forEach((url, idx) => {
    contentParts.push({ type: 'text', text: `【用户原图 ${idx + 1}】` });
    contentParts.push({ type: 'image_url', image_url: { url } });
  });

  if (hasCandidates) {
    input.candidates
      .filter((c) => Boolean(c.previewDataUrl))
      .slice(0, 4)
      .forEach((cand) => {
        if (!cand.previewDataUrl) return;
        contentParts.push({ type: 'text', text: `【候选图 id="${cand.id}"：${cand.title}】` });
        contentParts.push({ type: 'image_url', image_url: { url: cand.previewDataUrl } });
      });
  }

  const hasImages = contentParts.some((p) => p.type === 'image_url');
  const basePayload: Record<string, unknown> = {
    model: settings.model,
    temperature: 0.15,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: hasImages ? contentParts : contentParts[0].text },
    ],
  };

  const useQwenSearch = QWEN_NATIVE_SEARCH_HOST_RE.test(settings.api_base_url);
  let resp = await callChatCompletion(
    endpoint,
    settings,
    useQwenSearch
      ? { ...basePayload, enable_search: true, enable_thinking: false }
      : basePayload,
    60000,
  );

  // If the endpoint rejects Qwen-specific flags (`enable_search` / `enable_thinking`), retry once without them seamlessly.
  if (!resp.ok && useQwenSearch && (resp.status === 400 || resp.status === 422)) {
    resp = await callChatCompletion(endpoint, settings, basePayload, 60000);
  }

  if (!resp.ok) {
    throw new Error(`AI 接口返回错误：${parseErrorMessage(resp.rawBody, resp.status)}`);
  }

  let data: unknown;
  try {
    data = JSON.parse(resp.rawBody);
  } catch {
    throw new Error('AI 接口返回了非 JSON 数据');
  }

  const rawText = extractResponseText(data);
  if (!rawText.trim()) {
    throw new Error('AI 接口未返回有效内容');
  }

  const root = extractJsonObject(rawText);
  const finalObj =
    root.final && typeof root.final === 'object' && !Array.isArray(root.final)
      ? (root.final as Record<string, unknown>)
      : root;
  const parsed = normalizeParsedObject(finalObj);

  const ranked: RankedScore[] = [];
  if (Array.isArray(root.ranked)) {
    for (const item of root.ranked) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as { id?: unknown; matchLevel?: unknown; matchScore?: unknown };
      const id = typeof obj.id === 'string' ? obj.id : '';
      if (!id || !candidateIds.has(id)) continue;
      const rawLevel = typeof obj.matchLevel === 'string' ? obj.matchLevel.toLowerCase() : 'similar';
      const matchLevel: CandidateMatchLevel =
        rawLevel === 'exact' || rawLevel === 'unrelated' ? rawLevel : 'similar';
      const rawScore = Number(obj.matchScore);
      const matchScore = Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : matchLevel === 'exact'
          ? 88
          : matchLevel === 'unrelated'
            ? 15
            : 55;
      ranked.push({ id, matchLevel, matchScore });
    }
  }

  return { parsed, ranked };
}

export async function testAiConnection(
  settings: AiSettings,
): Promise<{ ok: true; latencyMs: number; reply: string }> {
  const endpoint = buildChatCompletionsUrl(settings.api_base_url);
  if (!settings.api_key) throw new Error('请填写 API Key');
  if (!settings.model) throw new Error('请填写模型名称');

  const start = Date.now();
  const resp = await callChatCompletion(
    endpoint,
    settings,
    {
      model: settings.model,
      max_tokens: 16,
      messages: [{ role: 'user', content: '请只回复 OK' }],
    },
    15000,
  );
  if (!resp.ok) {
    throw new Error(`接口测试失败：${parseErrorMessage(resp.rawBody, resp.status)}`);
  }

  let reply = 'OK';
  try {
    const json = JSON.parse(resp.rawBody);
    const extracted = extractResponseText(json).trim();
    if (extracted) reply = extracted.slice(0, 60);
  } catch {
    // keep default OK
  }

  return { ok: true, latencyMs: Date.now() - start, reply };
}
