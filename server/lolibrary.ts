import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_PAGE_HOSTS = new Set(['lolibrary.org', 'www.lolibrary.org']);
const ALLOWED_IMAGE_HOSTS = new Set(['cdn.lolibrary.org', 'lolibrary.nyc3.digitaloceanspaces.com']);
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const USER_AGENT = 'Mozilla/5.0 (compatible; LOVELO-PersonalCloset/1.0)';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function stripTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

export function validateLolibraryItemUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('链接格式不正确，请粘贴完整的 https://lolibrary.org/items/... 网址');
  }
  if (url.protocol !== 'https:' || !ALLOWED_PAGE_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error('仅支持导入 lolibrary.org 单品详情链接');
  }
  if (!/^\/items\/[A-Za-z0-9_-]+(?:\/)?$/.test(url.pathname)) {
    throw new Error('请粘贴具体的 lolibrary.org/items/... 单品页面链接');
  }
  return url;
}

function mapCategory(text: string): string {
  const t = text.toLowerCase();
  if (/\bjsk\b|jumper\s*skirt|jumperskirt/.test(t)) return 'JSK';
  if (/\bop\b|one\s*piece|onepiece/.test(t)) return 'OP';
  if (/\bskirt\b|\bsk\b|overskirt/.test(t)) return 'SK';
  if (/\bblouse\b|cutsew|cardigan|bolero|knitwear/.test(t)) return 'BLOUSE';
  if (/headwear|headdress|bonnet|hat|hair|headband|\bkc\b|beret|clip|comb|toque/.test(t)) return 'KC';
  if (/petticoat|bloomers|pannier/.test(t)) return 'PETTICOAT';
  if (/shoes|boots|socks|otk|tights|mary\s*jane/.test(t)) return 'SHOES';
  if (/salopette|\bset\b|coat|cape|jacket/.test(t)) return 'SET';
  if (/\bbag\b|pouch|parasol|umbrella|jewelry|necklace|ring|brooch|choker|wristcuff/.test(t)) {
    return 'ACCESSORY';
  }
  return 'JSK';
}

function mapColor(text: string): string {
  const t = text.toLowerCase();
  if (/pink|rose|berry|strawberry/.test(t)) return '樱花粉';
  if (/wine|bordeaux|crimson|burgundy|\bred\b/.test(t)) return '酒红';
  if (/ivory|white|cream|off-white|milk/.test(t)) return '奶白';
  if (/mint|pistachio|sage|green/.test(t)) return '薄荷绿';
  if (/sax|sky|blue|navy/.test(t)) return '晴空蓝';
  if (/lavender|purple|lilac|violet/.test(t)) return '香芋紫';
  if (/yellow|lemon|gold/.test(t)) return '鹅黄';
  if (/brown|beige|camel|chocolate|mocha|cocoa/.test(t)) return '奶茶棕';
  if (/black|noir/.test(t)) return '纯黑';
  if (/kinari|generated/.test(t)) return '生成色';
  return '';
}

function mapStyleTag(brand: string, text: string): string {
  const combined = `${brand} ${text}`.toLowerCase();
  if (/gothic|moi-même-moitié|moi-meme-moitie|atelier boz|alice and the pirates/.test(combined)) {
    return '哥特';
  }
  if (/victorian maiden|mary magdalene|innocent world|juliette et justine|classic/.test(combined)) {
    return '古典';
  }
  return '甜系';
}

export interface ParsedLolibraryItem {
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  release_year: string;
  reference_price: number | null;
  imageUrls: string[];
  notes: string;
  sourceUrl: string;
}

export function parseLolibraryHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const ogTitle = ogTitleMatch ? decodeHtmlEntities(ogTitleMatch[1]) : '';

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Text = h1Match ? stripTags(h1Match[1]) : '';

  let name = h1Text;
  let brand = '';

  const byMatch = ogTitle.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    if (!name) name = byMatch[1].trim();
    brand = byMatch[2].trim();
  } else if (!name && ogTitle) {
    name = ogTitle;
  }

  if (!name) {
    throw new Error('未能从该链接识别到 Lolibrary 单品名称，请确认链接有效');
  }

  const plainText = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );

  const yearMatch = plainText.match(/Released in\s+(\d{4})/i);
  const release_year = yearMatch ? yearMatch[1] : '';

  const jpyMatch = plainText.match(/Originally listed for\s+([^\n|]*?\d[\d,]*(?:\.\d+)?\s*(?:JPY|円|USD)?)/i);
  const origPriceStr = jpyMatch ? jpyMatch[1].trim() : '';

  // Category detection: prioritize explicit Category links or text near Category, fallback to title
  const catLinkMatches = [...html.matchAll(/href=["']https?:\/\/[^"']*lolibrary\.org\/(?:categories|items\?categories)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => stripTags(m[1]))
    .join(' ');
  const category = mapCategory(`${catLinkMatches} ${name}`);

  // Color detection: check color links or title
  const colorLinkMatches = [...html.matchAll(/href=["']https?:\/\/[^"']*colors[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => stripTags(m[1]))
    .join(' ');
  const color = mapColor(`${colorLinkMatches} ${name}`);

  const style_tag = mapStyleTag(brand, `${catLinkMatches} ${name}`);

  // Official images
  const imageCandidates: string[] = [];
  const ogImgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  if (ogImgMatch?.[1]) imageCandidates.push(decodeHtmlEntities(ogImgMatch[1]));

  for (const m of html.matchAll(/https:\/\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi)) {
    imageCandidates.push(decodeHtmlEntities(m[0]));
  }

  const imageUrls: string[] = [];
  const seen = new Set<string>();
  for (const rawImg of imageCandidates) {
    try {
      const u = new URL(rawImg);
      if (u.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(u.hostname.toLowerCase())) continue;
      if (/\/assets\/|favicon|logo|default\.png/i.test(u.pathname)) continue;
      const clean = `${u.origin}${u.pathname}`;
      if (!seen.has(clean)) {
        seen.add(clean);
        imageUrls.push(rawImg);
        if (imageUrls.length >= 6) break;
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  const noteParts: string[] = [];
  if (origPriceStr) noteParts.push(`发售价 ${origPriceStr}`);
  noteParts.push(`Lolibrary: ${sourceUrl}`);

  return {
    name,
    brand,
    category,
    color,
    style_tag,
    release_year,
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export async function mirrorLolibraryImages(imageUrls: string[], uploadsDir: string): Promise<string[]> {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const localUrls: string[] = [];

  for (const rawUrl of imageUrls.slice(0, 6)) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(u.hostname.toLowerCase())) continue;
      const res = await fetch(u.toString(), {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) continue;
      const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const ext = MIME_TO_EXT[mime];
      if (!ext) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) continue;
      const filename = `loli-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`;
      fs.writeFileSync(path.join(uploadsDir, filename), buf);
      localUrls.push(`/uploads/${filename}`);
    } catch {
      // Skip individual failed mirror image
    }
  }

  return localUrls;
}

export async function fetchAndImportLolibraryUrl(rawUrl: string, uploadsDir: string) {
  const validUrl = validateLolibraryItemUrl(rawUrl);
  const res = await fetch(validUrl.toString(), {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Lolibrary 页面访问失败（HTTP ${res.status}）`);
  }
  const html = await res.text();
  const parsed = parseLolibraryHtml(html, validUrl.toString());
  const localImages = await mirrorLolibraryImages(parsed.imageUrls, uploadsDir);

  return {
    name: parsed.name,
    brand: parsed.brand,
    category: parsed.category,
    color: parsed.color,
    style_tag: parsed.style_tag,
    release_year: parsed.release_year,
    reference_price: parsed.reference_price,
    images: localImages,
    notes: parsed.notes,
    sourceUrl: parsed.sourceUrl,
  };
}
