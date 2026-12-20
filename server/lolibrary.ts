import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ImportSourceKind =
  | 'lolibrary'
  | 'tokyokawaiilife'
  | 'ailand'
  | 'dreamvs'
  | 'rojita'
  | 'lilimpark'
  | 'acrotokyo'
  | 'kry'
  | 'amilige';

const ALLOWED_PAGE_HOSTS = new Set([
  'lolibrary.org',
  'www.lolibrary.org',
  'tokyokawaiilife.jp',
  'www.tokyokawaiilife.jp',
  'ailand-store.jp',
  'www.ailand-store.jp',
  'dreamvs.jp',
  'www.dreamvs.jp',
  'rlab-store.jp',
  'www.rlab-store.jp',
  'lilimpark.jp',
  'www.lilimpark.jp',
  'acrotokyo.com',
  'www.acrotokyo.com',
  'kry.tokyo',
  'www.kry.tokyo',
  'a-am-studio.jp',
  'www.a-am-studio.jp',
]);

const ALLOWED_IMAGE_HOSTS = new Set([
  'cdn.lolibrary.org',
  'lolibrary.nyc3.digitaloceanspaces.com',
  'lizlisaadmin.fs-storage.jp',
  'tokyokawaiilife.jp',
  'www.tokyokawaiilife.jp',
  'cdn.shopify.com',
  'makeshop-multi-images.akamaized.net',
  'acrotokyo.itembox.cloud',
  'rojita.itembox.cloud',
  'baseec-img-mng.akamaized.net',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&#x3d;/gi, '=')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&yen;/gi, '¥')
    .trim();
}

export function stripTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractMetaTag(html: string, attrName: string, attrValue: string): string {
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    'i',
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeHtmlEntities(m[1]) : '';
}

export function detectImportSource(url: URL): ImportSourceKind {
  const host = url.hostname.toLowerCase();
  if (host === 'lolibrary.org' || host === 'www.lolibrary.org') return 'lolibrary';
  if (host === 'tokyokawaiilife.jp' || host === 'www.tokyokawaiilife.jp') return 'tokyokawaiilife';
  if (host === 'ailand-store.jp' || host === 'www.ailand-store.jp') return 'ailand';
  if (host === 'dreamvs.jp' || host === 'www.dreamvs.jp') return 'dreamvs';
  if (host === 'rlab-store.jp' || host === 'www.rlab-store.jp') return 'rojita';
  if (host === 'lilimpark.jp' || host === 'www.lilimpark.jp') return 'lilimpark';
  if (host === 'acrotokyo.com' || host === 'www.acrotokyo.com') return 'acrotokyo';
  if (host === 'kry.tokyo' || host === 'www.kry.tokyo') return 'kry';
  if (host === 'a-am-studio.jp' || host === 'www.a-am-studio.jp') return 'amilige';
  throw new Error(
    '暂不支持该网站链接，目前支持 Lolibrary、Liz Lisa、梦展望 (DearMyLove)、ROJITA (Rlab store)、MA*RS、ACRO TOKYO (REFLEM/DimMoire/GALFY)、KRY、Amilige 官网',
  );
}

export function validateLolibraryItemUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('链接格式不正确，请粘贴完整的 https:// 商品或图鉴详情网址');
  }
  if (url.protocol !== 'https:' || !ALLOWED_PAGE_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(
      '仅支持 Lolibrary、Liz Lisa、梦展望 (DearMyLove)、ROJITA (Rlab store)、MA*RS、ACRO TOKYO (REFLEM/DimMoire/GALFY)、KRY、Amilige 官网商品链接',
    );
  }

  const kind = detectImportSource(url);
  if (kind === 'lolibrary') {
    if (!/^\/items\/[A-Za-z0-9_-]+(?:\/)?$/.test(url.pathname)) {
      throw new Error('请粘贴具体的 lolibrary.org/items/... 单品页面链接');
    }
  } else if (kind === 'tokyokawaiilife') {
    const okFutureShop = /^\/fs\/lizlisaadmin\/(?!c\/|Member|Cart|Login|MyPage|Coupon|WishList|Password|Postage|Privacy)[^?#]+/i.test(
      url.pathname,
    );
    const okGoods = /\/goods_[^?#]+\.html$/i.test(url.pathname);
    if (!okFutureShop && !okGoods) {
      throw new Error('请粘贴具体的 Tokyo Kawaii Life（Liz Lisa）商品详情页链接');
    }
  } else if (kind === 'ailand' || kind === 'dreamvs' || kind === 'amilige') {
    if (!/\/products\/[^/?#]+/i.test(url.pathname)) {
      throw new Error('请粘贴具体的 /products/... 商品详情页链接');
    }
  } else if (kind === 'rojita') {
    if (!/^\/c\/(?:[^/?#]+\/)+([A-Za-z0-9_-]*\d[A-Za-z0-9_-]*)(?:\/)?$/i.test(url.pathname)) {
      throw new Error('请粘贴具体的 rlab-store.jp/c/... 商品详情页链接');
    }
  } else if (kind === 'lilimpark') {
    if (!/^\/shopdetail\/[0-9A-Za-z_-]+/i.test(url.pathname)) {
      throw new Error('请粘贴具体的 lilimpark.jp/shopdetail/... 商品详情页链接');
    }
  } else if (kind === 'acrotokyo') {
    const m = url.pathname.match(/^\/c\/(?:item|[^/]+)\/([A-Za-z0-9_-]+)(?:\/)?$/i);
    if (!m?.[1] || !/\d/.test(m[1])) {
      throw new Error('请粘贴具体的 acrotokyo.com/c/item/... 商品详情页链接');
    }
  } else if (kind === 'kry') {
    if (!/^\/items\/\d+(?:\/)?$/.test(url.pathname)) {
      throw new Error('请粘贴具体的 kry.tokyo/items/... 商品详情页链接');
    }
  }

  return url;
}

export function mapCategory(text: string): string {
  const t = text.toLowerCase();
  if (
    /ジャージセットアップ|セットアップ|\bsetup\b|set\s*up|salopette|サロペット|\bset\b|coat|コート|cape|ケープ|ポンチョ|jacket|ジャケット|アウター/.test(
      t,
    )
  ) {
    return 'SET';
  }
  if (/\bjsk\b|jumper\s*skirt|jumperskirt|ジャンパースカート|ジャンスカ/.test(t)) return 'JSK';
  if (/\bop\b|one\s*piece|onepiece|ワンピース|ドレス/.test(t)) return 'OP';
  if (/\bskirt\b|\bsk\b|overskirt|スカート|スカパン|キュロット/.test(t)) return 'SK';
  if (
    /\bblouse\b|cutsew|cardigan|bolero|knitwear|hoodie|parka|sweatshirt|t-shirt|\btee\b|ブラウス|シャツ|ニット|カーディガン|ボレロ|トップス|カットソー|パーカー|フーディー|トレーナー|スウェット|tシャツ|ロンt|ジャージ|ブルゾン|プルオーバー/.test(
      t,
    )
  ) {
    return 'BLOUSE';
  }
  if (
    /headwear|headdress|bonnet|hat|hair|headband|\bkc\b|beret|clip|comb|toque|\bcap\b|ヘッドドレス|カチューシャ|ボンネット|ベレー|ハット|キャップ|帽|リボンクリップ|ヘア/.test(
      t,
    )
  ) {
    return 'KC';
  }
  if (/petticoat|bloomers|pannier|パニエ|ペチコート|ドロワーズ/.test(t)) return 'PETTICOAT';
  if (/shoes|boots|socks|otk|tights|mary\s*jane|シューズ|パンプス|ブーツ|ローファー|ソックス|靴下/.test(t)) {
    return 'SHOES';
  }
  if (
    /\bbag\b|pouch|parasol|umbrella|jewelry|necklace|ring|brooch|choker|wristcuff|backpack|rucksack|harness|バッグ|リュック|ポシェット|ハーネス|痛バ|パラソル|傘|ネックレス|チョーカー|リング/.test(
      t,
    )
  ) {
    return 'ACCESSORY';
  }
  return 'OP';
}

export function mapColor(text: string): string {
  const t = text.toLowerCase();
  if (/pink|rose|berry|strawberry|ピンク|桃|ローズ|桜|いちご/.test(t)) return '樱花粉';
  if (/wine|bordeaux|crimson|burgundy|\bred\b|ボルドー|ワイン|赤|レッド/.test(t)) return '酒红';
  if (/ivory|white|cream|off-white|milk|ホワイト|白|アイボリー|クリーム/.test(t)) return '奶白';
  if (/mint|pistachio|sage|green|ミント|グリーン|緑/.test(t)) return '薄荷绿';
  if (/sax|sky|blue|navy|サックス|ブルー|青|ネイビー|紺/.test(t)) return '晴空蓝';
  if (/lavender|purple|lilac|violet|ラベンダー|パープル|紫/.test(t)) return '香芋紫';
  if (/yellow|lemon|gold|イエロー|黄|レモン/.test(t)) return '鹅黄';
  if (/brown|beige|camel|chocolate|mocha|cocoa|ブラウン|ベージュ|茶|キャメル|チョコ|モカ/.test(t)) {
    return '奶茶棕';
  }
  if (/black|noir|クロ|ブラック|黒|blk/.test(t)) return '纯黑';
  if (/kinari|generated|生成り/.test(t)) return '生成色';
  return '';
}

export function mapStyleTag(brand: string, text: string): string {
  const combined = `${brand} ${text}`.toLowerCase();
  if (
    /地雷|jirai|subcul|ma\*rs|mars|ank rouge|jamie|reflem|dimmoire|galfy|kry|amilige|travas|civarize|ililil/.test(
      combined,
    )
  ) {
    return '地雷系';
  }
  if (/量産|量产|ryousan|liz lisa|rojita|dearmylove|evelyn|secret honey|honey cinnamon/.test(combined)) {
    return '量产系';
  }
  if (/gothic|moi-même-moitié|moi-meme-moitie|atelier boz|alice and the pirates/.test(combined)) {
    return '哥特';
  }
  if (/victorian maiden|mary magdalene|innocent world|juliette et justine|classic/.test(combined)) {
    return '古典';
  }
  return '甜系';
}

export function decodeHtmlBuffer(buf: ArrayBuffer, contentType = ''): string {
  const utf8Preview = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 2048));
  const hint = `${contentType} ${utf8Preview}`.toLowerCase();
  if (/shift_jis|shift-jis|sjis|x-sjis|windows-31j/.test(hint)) {
    return new TextDecoder('shift_jis', { fatal: false }).decode(buf);
  }
  if (/euc-jp|euc_jp/.test(hint)) {
    return new TextDecoder('euc-jp', { fatal: false }).decode(buf);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

function filterAllowedImages(candidates: string[], limit = 6): string[] {
  const imageUrls: string[] = [];
  const seen = new Set<string>();
  for (const rawImg of candidates) {
    try {
      const normalized = rawImg.startsWith('//') ? `https:${rawImg}` : rawImg;
      const u = new URL(normalized);
      if (u.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(u.hostname.toLowerCase())) continue;
      if (/\/assets\/|favicon|logo|default\.png/i.test(u.pathname)) continue;
      const clean = `${u.origin}${u.pathname}`;
      if (!seen.has(clean)) {
        seen.add(clean);
        imageUrls.push(normalized);
        if (imageUrls.length >= limit) break;
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return imageUrls;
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
  const ogTitle = extractMetaTag(html, 'property', 'og:title');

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

  const catLinkMatches = [...html.matchAll(/href=["']https?:\/\/[^"']*lolibrary\.org\/(?:categories|items\?categories)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => stripTags(m[1]))
    .join(' ');
  const category = mapCategory(`${catLinkMatches} ${name}`);

  const colorLinkMatches = [...html.matchAll(/href=["']https?:\/\/[^"']*colors[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => stripTags(m[1]))
    .join(' ');
  const color = mapColor(`${colorLinkMatches} ${name}`);

  const style_tag = mapStyleTag(brand, `${catLinkMatches} ${name}`);

  const imageCandidates: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) imageCandidates.push(ogImg);

  for (const m of html.matchAll(/https:\/\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi)) {
    imageCandidates.push(decodeHtmlEntities(m[0]));
  }

  const imageUrls = filterAllowedImages(imageCandidates, 6);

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

export function parseTokyoKawaiiLifeHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  let name = ogTitle || titleTag.split('｜')[0]?.trim() || '';
  name = name.replace(/\s*｜.*$/, '').trim();
  if (!name) {
    throw new Error('未能从 Liz Lisa 官网页面识别到商品名称');
  }

  const brand = 'Liz Lisa';
  const category = mapCategory(name);
  const color = mapColor(name);
  const style_tag = '量产系';

  const skuMatch = sourceUrl.match(/\/(\d{3}-\d{4}-\d+)/);
  const skuPrefix = skuMatch?.[1] || '';

  const rawImgs: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) rawImgs.push(ogImg);

  for (const m of html.matchAll(/https:\/\/lizlisaadmin\.fs-storage\.jp\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)/gi)) {
    const imgUrl = decodeHtmlEntities(m[0]);
    if (!skuPrefix || imgUrl.includes(skuPrefix)) {
      rawImgs.push(imgUrl);
    }
  }

  const rankedImgs = [...rawImgs].sort((a, b) => {
    const score = (u: string) => {
      if (u === ogImg) return 4;
      if (/-(?:pl|dl|ll)\./i.test(u)) return 3;
      if (/-(?:ds|ls)\./i.test(u)) return 1;
      return 2;
    };
    return score(b) - score(a);
  });

  const imageUrls = filterAllowedImages(rankedImgs, 6);

  const itempropPrice = html.match(/itemprop=["']price["'][^>]*content=["']([\d,]+)["']/i)?.[1];
  const plainText = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );
  const priceNums = [...plainText.matchAll(/([\d,]{4,})\s*円/g)]
    .map((m) => m[1])
    .filter((str) => {
      const n = Number(str.replace(/,/g, ''));
      return Number.isFinite(n) && n >= 1000;
    });
  const preferredPrice =
    itempropPrice ||
    priceNums.find((s) => Number(s.replace(/,/g, '')) > 5500) ||
    priceNums[0] ||
    '';
  const jpyStr = preferredPrice ? `${preferredPrice} JPY` : '';

  const noteParts: string[] = [];
  if (jpyStr) noteParts.push(`发售价 ¥${jpyStr}`);
  noteParts.push(`Tokyo Kawaii Life: ${sourceUrl}`);

  return {
    name: name.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

function cleanStoreProductTitle(raw: string): string {
  return raw
    .replace(/^(?:\s*【[^】]+】\s*)+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseDreamvsBoostProduct(
  product: Record<string, unknown>,
  sourceUrl: string,
): ParsedLolibraryItem {
  const rawTitle = typeof product.title === 'string' ? decodeHtmlEntities(product.title) : '';
  if (!rawTitle) {
    throw new Error('未能从梦展望官方商城读取到商品名称');
  }
  const cleanTitle = cleanStoreProductTitle(rawTitle) || rawTitle;
  const rawVendor = typeof product.vendor === 'string' ? product.vendor.trim() : '';
  const productType = typeof product.product_type === 'string' ? product.product_type.trim() : '';
  const tagsStr = Array.isArray(product.tags)
    ? product.tags.filter((t): t is string => typeof t === 'string').join(' ')
    : typeof product.tags === 'string'
      ? product.tags
      : '';
  const combinedText = `${rawTitle} ${productType} ${tagsStr}`;

  let brand = 'DearMyLove';
  if (/Diable\s*baiser/i.test(rawVendor)) brand = 'Diable baiser';
  else if (/Newlyme/i.test(rawVendor)) brand = 'Newlyme';
  else if (/DearMyLove|Rose|Whip|yumetenbo|^$/i.test(rawVendor)) brand = 'DearMyLove';
  else brand = rawVendor;

  const category = mapCategory(`${productType} ${cleanTitle}`);
  const color = mapColor(cleanTitle);
  const style_tag =
    brand === 'Diable baiser' || /地雷|サブジラ|jirai/i.test(combinedText) ? '地雷系' : '量产系';

  const rawImgs: string[] = [];
  if (Array.isArray(product.images_info)) {
    for (const img of product.images_info) {
      if (img && typeof img === 'object' && typeof (img as { src?: unknown }).src === 'string') {
        rawImgs.push((img as { src: string }).src);
      }
    }
  }
  if (rawImgs.length === 0 && product.images && typeof product.images === 'object') {
    for (const val of Object.values(product.images as Record<string, unknown>)) {
      if (typeof val === 'string') rawImgs.push(val);
    }
  }
  const imageUrls = filterAllowedImages(rawImgs, 6);

  const priceNum = Number(product.price_min);
  const noteParts: string[] = [];
  if (Number.isFinite(priceNum) && priceNum > 0) {
    noteParts.push(`发售价 ¥${Math.round(priceNum)} JPY`);
  }
  noteParts.push(`梦展望: ${sourceUrl}`);

  return {
    name: cleanTitle.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export function parseShopifyProductJson(
  payload: unknown,
  sourceUrl: string,
  sourceKind: 'ailand' | 'dreamvs' | 'amilige',
): ParsedLolibraryItem {
  const product = (payload as {
    product?: {
      title?: string;
      vendor?: string;
      product_type?: string;
      tags?: string | string[];
      variants?: Array<{ price?: string | number; title?: string }>;
      images?: Array<{ src?: string }>;
    };
  })?.product;

  if (!product?.title) {
    throw new Error('未能从官方商城页面读取到商品信息');
  }

  const rawTitle = decodeHtmlEntities(product.title);
  const cleanTitle = cleanStoreProductTitle(rawTitle) || rawTitle;

  const tagsStr = Array.isArray(product.tags)
    ? product.tags.join(' ')
    : typeof product.tags === 'string'
      ? product.tags
      : '';
  const combinedText = `${rawTitle} ${product.product_type || ''} ${tagsStr}`;

  let brand = '';
  if (sourceKind === 'dreamvs') {
    brand = /DearMyLove/i.test(product.vendor || '') || /DearMyLove/i.test(sourceUrl)
      ? 'DearMyLove'
      : product.vendor?.trim() || 'DearMyLove';
  } else if (sourceKind === 'amilige') {
    brand =
      /Amilige|アミリージュ/i.test(`${combinedText} ${product.vendor || ''} ${sourceUrl}`)
        ? 'Amilige'
        : product.vendor?.trim() || 'Amilige';
  } else {
    if (/Jamie\s*エーエヌケー|jamieank/i.test(combinedText)) brand = 'Jamie エーエヌケー';
    else if (/Ank\s*Rouge/i.test(combinedText)) brand = 'Ank Rouge';
    else if (/ROJITA/i.test(combinedText)) brand = 'ROJITA';
    else if (/EATME/i.test(combinedText)) brand = 'EATME';
    else if (product.vendor && !/^Ailand/i.test(product.vendor)) brand = product.vendor.trim();
    else brand = 'Ank Rouge';
  }

  const category = mapCategory(`${product.product_type || ''} ${cleanTitle}`);
  const color = mapColor(`${cleanTitle} ${product.variants?.[0]?.title || ''}`);
  const style_tag = sourceKind === 'amilige' ? '地雷系' : mapStyleTag(brand, combinedText);

  const rawImages = Array.isArray(product.images)
    ? product.images.map((i) => i?.src || '').filter(Boolean)
    : [];
  const imageUrls = filterAllowedImages(rawImages, 6);

  const rawPrice = product.variants?.[0]?.price;
  const priceNum = rawPrice !== undefined ? Number(String(rawPrice).replace(/,/g, '')) : NaN;
  const noteParts: string[] = [];
  if (Number.isFinite(priceNum) && priceNum > 0) {
    noteParts.push(`发售价 ¥${Math.round(priceNum)} JPY`);
  }
  const sourceLabel =
    sourceKind === 'dreamvs' ? 'DearMyLove' : sourceKind === 'amilige' ? 'Amilige' : 'Ailand';
  noteParts.push(`${sourceLabel}: ${sourceUrl}`);

  return {
    name: cleanTitle.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export function parseLilimparkHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const rawTitle = ogTitle || titleTag;
  if (!rawTitle) {
    throw new Error('未能从 MA*RS / LiLimPark 页面识别到商品名称');
  }

  const brand = /Princess\s*Melody|プリメロ/i.test(rawTitle) ? 'Princess Melody' : 'MA*RS';
  let name = rawTitle
    .replace(/-Ma\*rs\s+WebStore\s+by\s+LiLimPark.*$/i, '')
    .replace(/\s+size-[^\s-]+$/i, '')
    .trim();
  name = cleanStoreProductTitle(name) || rawTitle;

  const category = mapCategory(name);
  const color = mapColor(rawTitle);
  const style_tag = '地雷系';

  const rawImgs: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) rawImgs.push(ogImg);
  for (const m of html.matchAll(/https:\/\/makeshop-multi-images\.akamaized\.net\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)/gi)) {
    rawImgs.push(decodeHtmlEntities(m[0]));
  }
  const imageUrls = filterAllowedImages(rawImgs, 6);

  const plainText = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );
  const priceMatch = plainText.match(/([\d,]{3,})\s*円/);
  const noteParts: string[] = [];
  if (priceMatch?.[1]) noteParts.push(`发售价 ¥${priceMatch[1]} JPY`);
  noteParts.push(`LiLimPark: ${sourceUrl}`);

  return {
    name: name.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export function parseRojitaHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const rawTitle = (ogTitle || titleTag).replace(/\s*[|｜]\s*Rlab\s*store.*$/i, '').trim();
  if (!rawTitle) {
    throw new Error('未能从 ROJITA (Rlab store) 页面识别到商品名称');
  }

  let brand = 'ROJITA';
  const combined = `${sourceUrl} ${rawTitle}`;
  if (/couture/i.test(combined)) brand = 'couture BY ROJITA';
  else if (/rmine/i.test(combined)) brand = 'Rmine';

  const name = cleanStoreProductTitle(rawTitle) || rawTitle;
  const category = mapCategory(name);
  const color = mapColor(name);
  const style_tag = /地雷|サブカル/.test(name) ? '地雷系' : '量产系';

  const rawImgs: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) rawImgs.push(ogImg);

  for (const m of html.matchAll(
    /https:\/\/rojita\.itembox\.cloud\/product\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi,
  )) {
    rawImgs.push(decodeHtmlEntities(m[0]));
  }

  const rankedImgs = [...rawImgs].sort((a, b) => {
    const score = (u: string) => {
      if (/size=xl/i.test(u)) return 4;
      if (/size=l/i.test(u)) return 3;
      if (/size=xs|size=s/i.test(u)) return 0;
      return 2;
    };
    return score(b) - score(a);
  });

  const imageUrls = filterAllowedImages(rankedImgs, 6);

  const priceVal =
    html.match(/fs-c-price__value[^>]*>\s*([\d,]+)/i)?.[1] ||
    html.match(/"price"\s*:\s*["']?([\d,]+)/i)?.[1] ||
    '';
  const noteParts: string[] = [];
  if (priceVal) noteParts.push(`发售价 ¥${priceVal} JPY`);
  noteParts.push(`Rlab store: ${sourceUrl}`);

  return {
    name: name.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export function parseAcroTokyoHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const rawTitle = (ogTitle || titleTag).replace(/\s*[|｜]\s*アクロトーキョー.*$/i, '').trim();
  if (!rawTitle) {
    throw new Error('未能从 ACRO TOKYO 页面识别到商品名称');
  }

  let brand = 'ACRO TOKYO';
  if (/REFLEM|レフレム/i.test(rawTitle)) brand = 'REFLEM';
  else if (/DimMoire|ディムモアール/i.test(rawTitle)) brand = 'DimMoire';
  else if (/GALFY|ガルフィー/i.test(rawTitle)) brand = 'GALFY';
  else if (/TRAVAS\s*TOKYO|トラバス/i.test(rawTitle)) brand = 'TRAVAS TOKYO';
  else if (/CIVARIZE/i.test(rawTitle)) brand = 'CIVARIZE';
  else if (/ILILIL|イルイルイル/i.test(rawTitle)) brand = 'ILILIL';

  const name = rawTitle
    .replace(/^(?:REFLEM|DimMoire|GALFY|TRAVAS\s*TOKYO|CIVARIZE|ILILIL)\s*(?:【[^】]+】)?\s*/i, '')
    .replace(/\/全\d+色$/i, '')
    .trim() || rawTitle;

  const category = mapCategory(name);
  const color = mapColor(name);
  const style_tag = '地雷系';

  const rawImgs: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) rawImgs.push(ogImg);

  for (const m of html.matchAll(
    /https:\/\/acrotokyo\.itembox\.cloud\/product\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi,
  )) {
    rawImgs.push(decodeHtmlEntities(m[0]));
  }

  const rankedImgs = [...rawImgs].sort((a, b) => {
    const score = (u: string) => {
      if (/size=xl/i.test(u)) return 4;
      if (/size=l/i.test(u)) return 3;
      if (/size=xs|size=s/i.test(u)) return 0;
      return 2;
    };
    return score(b) - score(a);
  });

  const imageUrls = filterAllowedImages(rankedImgs, 6);

  const priceVal =
    html.match(/fs-c-price__value[^>]*>\s*([\d,]+)/i)?.[1] ||
    html.match(/"price"\s*:\s*["']?([\d,]+)/i)?.[1] ||
    '';
  const noteParts: string[] = [];
  if (priceVal) noteParts.push(`发售价 ¥${priceVal} JPY`);
  noteParts.push(`ACRO TOKYO: ${sourceUrl}`);

  return {
    name: name.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
    reference_price: null,
    imageUrls,
    notes: noteParts.join(' · ').slice(0, 500),
    sourceUrl,
  };
}

export function parseKryBaseHtml(html: string, sourceUrl: string): ParsedLolibraryItem {
  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const rawTitle = (ogTitle || titleTag).replace(/\s*\|\s*KRY\s*clothing.*$/i, '').trim();
  if (!rawTitle) {
    throw new Error('未能从 KRY clothing 页面识别到商品名称');
  }

  const name = cleanStoreProductTitle(rawTitle) || rawTitle;
  const brand = 'KRY clothing';
  const category = mapCategory(name);
  const color = mapColor(name);
  const style_tag = '地雷系';

  const rawImgs: string[] = [];
  const ogImg = extractMetaTag(html, 'property', 'og:image');
  if (ogImg) rawImgs.push(ogImg);

  for (const m of html.matchAll(
    /https:\/\/baseec-img-mng\.akamaized\.net\/images\/item\/origin\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/gi,
  )) {
    rawImgs.push(decodeHtmlEntities(m[0]));
  }

  const imageUrls = filterAllowedImages(rawImgs, 6);

  const plainText = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );
  const priceMatch = plainText.match(/(?:¥|￥)\s*([\d,]{3,})/) || plainText.match(/([\d,]{3,})\s*円/);
  const noteParts: string[] = [];
  if (priceMatch?.[1]) noteParts.push(`发售价 ¥${priceMatch[1]} JPY`);
  noteParts.push(`KRY clothing: ${sourceUrl}`);

  return {
    name: name.slice(0, 80),
    brand,
    category,
    color,
    style_tag,
    release_year: String(new Date().getFullYear()),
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
      const normalized = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      const u = new URL(normalized);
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
  const kind = detectImportSource(validUrl);
  let parsed: ParsedLolibraryItem;

  if (kind === 'dreamvs') {
    const prodMatch = validUrl.pathname.match(/\/products\/([^/?#]+)/i);
    if (!prodMatch?.[1]) {
      throw new Error('未能从链接中解析出梦展望商品标识');
    }
    const handle = prodMatch[1];
    let boostMatched: Record<string, unknown> | null = null;
    try {
      const boostUrl = `https://services.mybcapps.com/bc-sf-filter/search?shop=yumetenbo.myshopify.com&q=${encodeURIComponent(handle)}&limit=10`;
      const boostRes = await fetch(boostUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (boostRes.ok) {
        const boostJson = (await boostRes.json()) as { products?: unknown[] };
        const products = Array.isArray(boostJson?.products) ? boostJson.products : [];
        boostMatched =
          (products.find(
            (p) =>
              p &&
              typeof p === 'object' &&
              String((p as { handle?: unknown }).handle || '').toLowerCase() === handle.toLowerCase(),
          ) as Record<string, unknown> | undefined) ?? null;
      }
    } catch {
      // Fall back to direct Shopify product JSON endpoint
    }

    if (boostMatched) {
      parsed = parseDreamvsBoostProduct(boostMatched, validUrl.toString());
    } else {
      const jsonUrl = `${validUrl.origin}/products/${handle}.json`;
      const res = await fetch(jsonUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        throw new Error(`梦展望商品读取失败（HTTP ${res.status}）`);
      }
      const json = await res.json();
      parsed = parseShopifyProductJson(json, validUrl.toString(), 'dreamvs');
    }
  } else if (kind === 'ailand' || kind === 'amilige') {
    const prodMatch = validUrl.pathname.match(/\/products\/([^/?#]+)/i);
    if (!prodMatch?.[1]) {
      throw new Error('未能从链接中解析出商品标识');
    }
    const jsonUrl = `${validUrl.origin}/products/${prodMatch[1]}.json`;
    const res = await fetch(jsonUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`官方商城商品读取失败（HTTP ${res.status}）`);
    }
    const json = await res.json();
    parsed = parseShopifyProductJson(json, validUrl.toString(), kind);
  } else {
    const res = await fetch(validUrl.toString(), {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ja,zh-CN;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`页面访问失败（HTTP ${res.status}）`);
    }
    const buf = await res.arrayBuffer();
    const html = decodeHtmlBuffer(buf, res.headers.get('content-type') || '');
    if (kind === 'tokyokawaiilife') {
      parsed = parseTokyoKawaiiLifeHtml(html, validUrl.toString());
    } else if (kind === 'rojita') {
      parsed = parseRojitaHtml(html, validUrl.toString());
    } else if (kind === 'lilimpark') {
      parsed = parseLilimparkHtml(html, validUrl.toString());
    } else if (kind === 'acrotokyo') {
      parsed = parseAcroTokyoHtml(html, validUrl.toString());
    } else if (kind === 'kry') {
      parsed = parseKryBaseHtml(html, validUrl.toString());
    } else {
      parsed = parseLolibraryHtml(html, validUrl.toString());
    }
  }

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
