import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export type SearchEngineProvider = '' | 'serper' | 'serpapi' | 'searchapi';

export interface SearchEngineSettings {
  provider: SearchEngineProvider;
  api_key: string;
  public_base_url: string;
}

export interface WebSearchCandidate {
  title: string;
  sourceLabel: string;
  url: string;
  imageUrl: string;
  thumbnailUrl: string;
  priceText: string;
  origin: 'web_lens' | 'web_image';
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isBlockedGoogleThumbHost(hostname: string): boolean {
  return /(?:^|\.)(?:gstatic\.com|googleusercontent\.com)$/i.test(hostname.trim());
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().split('%')[0];
  if (!clean) return true;

  const family = net.isIP(clean);
  if (family === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (family === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
      const mappedV4 = clean.slice('::ffff:'.length);
      if (net.isIP(mappedV4) === 4) {
        return isPrivateOrReservedIp(mappedV4);
      }
      return true;
    }
    const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
    if (!Number.isFinite(firstHextet)) return true;
    // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

export async function validatePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL 格式无效');
  }
  if (u.protocol !== 'https:') {
    throw new Error('仅允许 https 链接');
  }
  const host = u.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('禁止访问本地或内网域名');
  }
  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('禁止访问内网或保留 IP');
    }
    return u;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('域名解析失败');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('禁止访问解析到内网 IP 的域名');
    }
  }
  return u;
}

export async function mirrorSafePublicImage(
  rawUrl: string,
  uploadsDir: string,
  timeoutMs = 4500,
): Promise<string | null> {
  if (!rawUrl || !rawUrl.startsWith('https://')) return null;

  try {
    let currentUrl = rawUrl.trim();
    let res: Response | null = null;

    for (let hops = 0; hops < 3; hops++) {
      const validated = await validatePublicHttpsUrl(currentUrl);
      if (isBlockedGoogleThumbHost(validated.hostname)) {
        return null;
      }

      const attempt = await fetch(validated.toString(), {
        headers: { 'User-Agent': USER_AGENT, Accept: 'image/webp,image/png,image/jpeg,*/*' },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (attempt.status >= 300 && attempt.status < 400) {
        const loc = attempt.headers.get('location');
        if (!loc) return null;
        currentUrl = new URL(loc, validated).toString();
        continue;
      }
      res = attempt;
      break;
    }

    if (!res || !res.ok) return null;
    const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = MIME_TO_EXT[mime];
    if (!ext) return null;

    const lenHeader = Number(res.headers.get('content-length') || '0');
    if (Number.isFinite(lenHeader) && lenHeader > 6 * 1024 * 1024) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 6 * 1024 * 1024) return null;

    fs.mkdirSync(uploadsDir, { recursive: true });
    const filename = `ai-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(uploadsDir, filename), buf);
    return `/uploads/${filename}`;
  } catch {
    return null;
  }
}

function asStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function pickSourceLabel(rawSource: unknown, linkUrl: string): string {
  const s = asStr(rawSource);
  if (s) return s.slice(0, 40);
  try {
    return new URL(linkUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '全网同款';
  }
}

function extractPriceText(item: Record<string, unknown>): string {
  const p = item.price as { extracted_value?: number; value?: string; currency?: string } | string | undefined;
  if (typeof p === 'string') return p.trim();
  if (p && typeof p === 'object') {
    if (typeof p.value === 'string' && p.value.trim()) return p.value.trim();
    if (typeof p.extracted_value === 'number' && Number.isFinite(p.extracted_value)) {
      return `${p.currency || ''}${p.extracted_value}`.trim();
    }
  }
  return '';
}

function normalizeCandidate(
  item: Record<string, unknown>,
  origin: 'web_lens' | 'web_image',
): WebSearchCandidate | null {
  const title = asStr(item.title);
  const url = asStr(item.link || item.url);
  if (!title || !url || !/^https?:\/\//i.test(url)) return null;

  const rawImg = asStr(item.imageUrl || item.image || item.original || '');
  const rawThumb = asStr(item.thumbnail || item.thumbnailUrl || '');

  return {
    title: title.slice(0, 120),
    sourceLabel: pickSourceLabel(item.source || item.displayed_link || item.domain, url),
    url,
    imageUrl: /^https:\/\//i.test(rawImg) ? rawImg : '',
    thumbnailUrl: /^https:\/\//i.test(rawThumb) ? rawThumb : '',
    priceText: extractPriceText(item),
    origin,
  };
}

export function parseSerperLensResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { organic?: unknown[]; visual_matches?: unknown[] };
  const list = Array.isArray(obj.organic)
    ? obj.organic
    : Array.isArray(obj.visual_matches)
      ? obj.visual_matches
      : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const c = normalizeCandidate(row as Record<string, unknown>, 'web_lens');
    if (c) out.push(c);
  }
  return out;
}

export function parseSerperImagesResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { images?: unknown[] };
  const list = Array.isArray(obj.images) ? obj.images : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const mapped = normalizeCandidate(
      {
        title: rec.title,
        link: rec.link || rec.imageUrl,
        source: rec.source || rec.domain,
        imageUrl: rec.imageUrl,
        thumbnailUrl: rec.thumbnailUrl,
      },
      'web_image',
    );
    if (mapped) out.push(mapped);
  }
  return out;
}

export function parseSerpApiLensResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { visual_matches?: unknown[] };
  const list = Array.isArray(obj.visual_matches) ? obj.visual_matches : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const c = normalizeCandidate(row as Record<string, unknown>, 'web_lens');
    if (c) out.push(c);
  }
  return out;
}

export function parseSerpApiImagesResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { images_results?: unknown[] };
  const list = Array.isArray(obj.images_results) ? obj.images_results : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const c = normalizeCandidate(
      {
        title: rec.title,
        link: rec.link,
        source: rec.source,
        imageUrl: rec.original || rec.thumbnail,
        thumbnailUrl: rec.thumbnail,
      },
      'web_image',
    );
    if (c) out.push(c);
  }
  return out;
}

export function parseSearchApiLensResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { visual_matches?: unknown[] };
  const list = Array.isArray(obj.visual_matches) ? obj.visual_matches : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const thumbObj = rec.thumbnail as { link?: string } | string | undefined;
    const imgObj = rec.image as { link?: string } | string | undefined;
    const c = normalizeCandidate(
      {
        title: rec.title,
        link: rec.link,
        source: rec.source,
        imageUrl: typeof imgObj === 'string' ? imgObj : imgObj?.link || '',
        thumbnailUrl: typeof thumbObj === 'string' ? thumbObj : thumbObj?.link || '',
        price: rec.price,
      },
      'web_lens',
    );
    if (c) out.push(c);
  }
  return out;
}

export function parseSearchApiImagesResponse(json: unknown): WebSearchCandidate[] {
  if (!json || typeof json !== 'object') return [];
  const obj = json as { images?: unknown[] };
  const list = Array.isArray(obj.images) ? obj.images : [];
  const out: WebSearchCandidate[] = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const origObj = rec.original as { link?: string } | string | undefined;
    const thumbObj = rec.thumbnail as { link?: string } | string | undefined;
    const c = normalizeCandidate(
      {
        title: rec.title,
        link: (rec.source as { link?: string } | undefined)?.link || rec.link,
        source: (rec.source as { name?: string } | undefined)?.name || rec.source,
        imageUrl: typeof origObj === 'string' ? origObj : origObj?.link || '',
        thumbnailUrl: typeof thumbObj === 'string' ? thumbObj : thumbObj?.link || '',
      },
      'web_image',
    );
    if (c) out.push(c);
  }
  return out;
}

function isUsablePublicImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || isPrivateOrReservedIp(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function runLensSearch(
  settings: SearchEngineSettings,
  publicImageUrl: string,
): Promise<WebSearchCandidate[]> {
  const { provider, api_key } = settings;
  let res: Response;

  if (provider === 'serper') {
    res = await fetch('https://google.serper.dev/lens', {
      method: 'POST',
      headers: {
        'X-API-KEY': api_key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: publicImageUrl, gl: 'jp', hl: 'zh-cn' }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    return parseSerperLensResponse(await res.json());
  }

  if (provider === 'serpapi') {
    const u = `https://serpapi.com/search.json?engine=google_lens&url=${encodeURIComponent(publicImageUrl)}&hl=zh-cn&api_key=${encodeURIComponent(api_key)}`;
    res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return parseSerpApiLensResponse(await res.json());
  }

  if (provider === 'searchapi') {
    const u = `https://www.searchapi.io/api/v1/search?engine=google_lens&url=${encodeURIComponent(publicImageUrl)}&api_key=${encodeURIComponent(api_key)}`;
    res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return parseSearchApiLensResponse(await res.json());
  }

  return [];
}

const APPAREL_OR_DOMAIN_RE =
  /(?:lolita|洛丽塔|lo裙|\blo\b|\bjsk\b|\bop\b|\bsk\b|\bset\b|setup|dress|skirt|blouse|shirt|coat|cape|bonnet|\bkc\b|shoes?|bags?|裙|衬衫|外套|卫衣|开衫|两件套|套装|头饰|发箍|边夹|裙撑|鞋|靴|袜|包|洋装|洋服|量产|地雷|亚文化|国牌|日牌)/i;

const KNOWN_FASHION_BRAND_RE =
  /(?:angelic\s*pretty|\bap\b|\bbaby\b|btssb|alice\s+and\s+the\s+pirates|aatp|metamorphose|innocent\s*world|victorian\s*maiden|mary\s*magdalene|liz\s*lisa|ank\s*rouge|secret\s*honey|rojita|ma\*?rs|dearmylove|dreamvs|梦展望|reflem|dimmoire|\bkry\b|amilige|galfy|travas|axes\s*femme|amavel|swankiss|honey\s*cinnamon|evelyn|noemie|pium|to\s*alice|nyanya|仲夏物语|南鹿鸣|宝石匣|梗豆)/i;

export function buildScopedFashionTextQuery(rawQuery: string): string {
  const clean = rawQuery.trim();
  if (!clean) return '';
  if (APPAREL_OR_DOMAIN_RE.test(clean) || KNOWN_FASHION_BRAND_RE.test(clean)) {
    return clean;
  }
  return `${clean} (lolita OR 洛丽塔 OR 连衣裙)`;
}

async function fetchTextImageSearch(
  settings: SearchEngineSettings,
  q: string,
): Promise<WebSearchCandidate[]> {
  const { provider, api_key } = settings;
  if (!q) return [];

  let res: Response;
  if (provider === 'serper') {
    res = await fetch('https://google.serper.dev/images', {
      method: 'POST',
      headers: {
        'X-API-KEY': api_key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ q, num: 8, hl: 'zh-cn' }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    return parseSerperImagesResponse(await res.json());
  }

  if (provider === 'serpapi') {
    const u = `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(q)}&hl=zh-cn&api_key=${encodeURIComponent(api_key)}`;
    res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return parseSerpApiImagesResponse(await res.json());
  }

  if (provider === 'searchapi') {
    const u = `https://www.searchapi.io/api/v1/search?engine=google_images&q=${encodeURIComponent(q)}&api_key=${encodeURIComponent(api_key)}`;
    res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return parseSearchApiImagesResponse(await res.json());
  }

  return [];
}

async function runTextImageSearch(
  settings: SearchEngineSettings,
  textQuery: string,
): Promise<WebSearchCandidate[]> {
  const raw = textQuery.trim();
  if (!raw) return [];

  const scoped = buildScopedFashionTextQuery(raw);
  const first = await fetchTextImageSearch(settings, scoped);
  if (scoped === raw || first.length >= 2) {
    return first;
  }

  const fallback = await fetchTextImageSearch(settings, raw);
  const seen = new Set<string>();
  const merged: WebSearchCandidate[] = [];
  for (const item of [...first, ...fallback]) {
    const key = item.url.replace(/#.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

const HIGH_TRUST_DOMAINS = [
  'lolibrary.org',
  'wunderwelt.jp',
  'closetchild.jp',
  'tokyokawaiilife.jp',
  'dreamvs.jp',
  'rlab-store.jp',
  'angelicpretty.com',
  'babyssb.co.jp',
  'lilimpark.jp',
  'acrotokyo.com',
  'kry.tokyo',
  'a-am-studio.jp',
  'ailand-store.jp',
  'mercari.com',
  'fril.jp',
  'zozo.jp',
  'axesfemme.com',
  'amavel.jp',
  'metamorphose.gr.jp',
  'innocent-w.jp',
  'atelier-pierrot.jp',
  'taobao.com',
  'tmall.com',
  'xiaohongshu.com',
  'weibo.com',
];

const SECONDARY_TRUST_DOMAINS = [
  'rakuten.co.jp',
  'yahoo.co.jp',
  'ebay.com',
  'depop.com',
  'lacemarket.com',
  'egl.circlly.com',
  '42lolita.com',
  'devilinspired.com',
  'glitzywonderland.com',
  'my-lolita-dress.com',
];

const NOISY_SOCIAL_DOMAINS = [
  'pinterest.com',
  'pinimg.com',
  'instagram.com',
  'tiktok.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'tumblr.com',
];

function matchesAnyDomain(hostname: string, domains: string[]): boolean {
  const host = hostname.toLowerCase();
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

export function scoreWebCandidateDomain(url: string): number {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return 0;
  }
  if (!hostname) return 0;
  if (matchesAnyDomain(hostname, HIGH_TRUST_DOMAINS)) return 30;
  if (matchesAnyDomain(hostname, SECONDARY_TRUST_DOMAINS)) return 10;
  if (matchesAnyDomain(hostname, NOISY_SOCIAL_DOMAINS)) return -15;
  return 0;
}

function stableSortByDomainTrust(items: WebSearchCandidate[]): WebSearchCandidate[] {
  return items
    .map((item, idx) => ({ item, idx, score: scoreWebCandidateDomain(item.url) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.item);
}

export async function searchWebVisualOrText(
  settings: SearchEngineSettings,
  input: { publicImageUrl?: string; textQuery?: string },
): Promise<WebSearchCandidate[]> {
  if (process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP === '1') {
    return [];
  }
  if (!settings.provider || !settings.api_key.trim()) {
    return [];
  }

  const combined: WebSearchCandidate[] = [];
  const seenUrls = new Set<string>();
  const addItems = (items: WebSearchCandidate[]) => {
    for (const item of items) {
      const key = item.url.replace(/#.*$/, '');
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      combined.push(item);
      if (combined.length >= 15) break;
    }
  };

  if (input.publicImageUrl && isUsablePublicImageUrl(input.publicImageUrl)) {
    try {
      addItems(await runLensSearch(settings, input.publicImageUrl));
    } catch {
      // Graceful fallback
    }
  }

  if (combined.length < 3 && input.textQuery?.trim()) {
    try {
      addItems(await runTextImageSearch(settings, input.textQuery));
    } catch {
      // Graceful fallback
    }
  }

  return stableSortByDomainTrust(combined).slice(0, 10);
}

export async function searchChineseKeywordImages(
  settings: SearchEngineSettings,
  query: string,
): Promise<WebSearchCandidate[]> {
  if (process.env.LOVELO_DISABLE_LOLIBRARY_LOOKUP === '1') {
    return [];
  }
  if (!settings.provider || !settings.api_key.trim() || !query.trim()) {
    return [];
  }
  try {
    const items = await runTextImageSearch(settings, query.trim());
    return stableSortByDomainTrust(items).slice(0, 6);
  } catch {
    return [];
  }
}

export async function testSearchEngineConnection(
  settings: SearchEngineSettings,
): Promise<{ ok: true; latencyMs: number; resultCount: number }> {
  if (!settings.provider) {
    throw new Error('请先选择全网搜图引擎');
  }
  if (!settings.api_key.trim()) {
    throw new Error('请填写搜图引擎 API Key');
  }

  const start = Date.now();
  const q = 'Angelic Pretty JSK';
  let res: Response;
  let results: WebSearchCandidate[] = [];

  try {
    if (settings.provider === 'serper') {
      res = await fetch('https://google.serper.dev/images', {
        method: 'POST',
        headers: {
          'X-API-KEY': settings.api_key.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ q, num: 3 }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 120)}`.trim());
      }
      results = parseSerperImagesResponse(await res.json());
    } else if (settings.provider === 'serpapi') {
      const u = `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(q)}&api_key=${encodeURIComponent(settings.api_key.trim())}`;
      res = await fetch(u, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 120)}`.trim());
      }
      results = parseSerpApiImagesResponse(await res.json());
    } else if (settings.provider === 'searchapi') {
      const u = `https://www.searchapi.io/api/v1/search?engine=google_images&q=${encodeURIComponent(q)}&api_key=${encodeURIComponent(settings.api_key.trim())}`;
      res = await fetch(u, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 120)}`.trim());
      }
      results = parseSearchApiImagesResponse(await res.json());
    } else {
      throw new Error('不支持的搜图引擎类型');
    }
  } catch (err) {
    throw new Error(`搜图引擎连接失败：${err instanceof Error ? err.message : '网络异常'}`);
  }

  return {
    ok: true,
    latencyMs: Date.now() - start,
    resultCount: results.length,
  };
}
