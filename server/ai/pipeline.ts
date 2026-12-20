import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db.js';
import {
  mapCategory,
  mapColor,
  mapStyleTag,
  mirrorLolibraryImages,
} from '../lolibrary.js';
import {
  mirrorSafePublicImage,
  searchChineseKeywordImages,
  searchWebVisualOrText,
} from '../webSearch.js';
import { findMatchingCatalogItems } from './catalog.js';
import type { AiIdentifyParsed, AiSettings, RankedCandidate, RawCandidate } from './config.js';
import { analyzeAndSelectWithAi, isReliableAiIdentification } from './vlm.js';

export interface PipelineResult {
  recognized: boolean;
  parsed: AiIdentifyParsed;
  candidates: RankedCandidate[];
  matchedCatalog: ReturnType<typeof findMatchingCatalogItems>;
  resultImages: string[];
  officialMatch: {
    storeLabel: string;
    name: string;
    brand: string;
    url: string;
    images: string[];
  } | null;
  searchEngineUsed: string;
  webCandidateCount: number;
  topCandidateTitles: string[];
}

function tryReadLocalPreviewDataUrl(imagePath: string, uploadsDir: string): string | undefined {
  if (!/^\/uploads\/[A-Za-z0-9._-]+$/.test(imagePath)) return undefined;
  try {
    const filename = path.basename(imagePath);
    const absPath = path.join(uploadsDir, filename);
    if (!fs.existsSync(absPath)) return undefined;
    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 4 * 1024 * 1024) return undefined;
    const ext = path.extname(filename).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : '';
    if (!mime) return undefined;
    const buf = fs.readFileSync(absPath);
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

export async function runAiIdentifyPipeline(
  db: Db,
  uploadsDir: string,
  settings: AiSettings,
  input: {
    query: string;
    feedback: string;
    uploadedImages: string[];
    imageDataUrls: string[];
    publicBaseUrl: string;
    previousSummary?: string;
  },
): Promise<PipelineResult> {
  const combinedQuery = [input.query, input.feedback].filter(Boolean).join(' ').trim();
  const publicImageUrl =
    input.uploadedImages[0] && input.publicBaseUrl
      ? `${input.publicBaseUrl.replace(/\/+$/, '')}${input.uploadedImages[0]}`
      : '';

  const canSearchWeb =
    Boolean(settings.search_provider && settings.search_api_key) &&
    Boolean(publicImageUrl || combinedQuery);

  // Step 1: Retrieve from Serper/web visual search + local catalog in parallel BEFORE calling VLM
  const [webCandidates, initialCatalog] = await Promise.all([
    canSearchWeb
      ? searchWebVisualOrText(
          {
            provider: settings.search_provider,
            api_key: settings.search_api_key,
            public_base_url: settings.public_base_url,
          },
          { publicImageUrl, textQuery: combinedQuery },
        )
      : Promise.resolve([]),
    combinedQuery
      ? Promise.resolve(
          findMatchingCatalogItems(db, {
            query: combinedQuery,
            name: input.query,
            brand: '',
            keywords: [],
          }),
        )
      : Promise.resolve([]),
  ]);

  // Step 2: Merge top 3 local catalog matches + up to 8 web candidates (max 10 total)
  const pool: RawCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const m of initialCatalog.slice(0, 3)) {
    const key = `cat:${m.item.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    pool.push({
      id: `catalog:${m.item.id}`,
      title: m.item.name,
      brand: m.item.brand,
      category: m.item.category,
      color: m.item.color,
      style_tag: m.item.style_tag,
      reference_price: m.item.reference_price,
      source: 'catalog',
      sourceLabel: '公共图鉴',
      url: '',
      remoteImageUrl: '',
      localImageUrl: m.item.images[0] || '',
      priceText: m.item.reference_price !== null ? `¥${m.item.reference_price}` : '',
      catalogId: m.item.id,
    });
  }

  for (const wc of webCandidates.slice(0, 8)) {
    if (pool.length >= 10) break;
    const key = wc.url.replace(/#.*$/, '');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    pool.push({
      id: `web:${crypto.createHash('md5').update(key).digest('hex').slice(0, 10)}`,
      title: wc.title,
      brand: '',
      category: mapCategory(wc.title),
      color: mapColor(wc.title),
      style_tag: mapStyleTag('', wc.title),
      reference_price: null,
      source: wc.origin,
      sourceLabel: wc.sourceLabel || (wc.origin === 'web_lens' ? '以图搜图' : '全网搜索'),
      url: wc.url,
      remoteImageUrl: wc.imageUrl || wc.thumbnailUrl,
      localImageUrl: '',
      priceText: wc.priceText,
    });
  }

  // Mirror up to 5 unmirrored remote images in parallel for VLM visual comparison
  let mirrorBudget = 5;
  const enrichedPool = await Promise.all(
    pool.map(async (cand) => {
      let localImageUrl = cand.localImageUrl;
      if (!localImageUrl && cand.remoteImageUrl && mirrorBudget > 0) {
        mirrorBudget--;
        if (cand.source === 'web_lens' || cand.source === 'web_image') {
          localImageUrl = (await mirrorSafePublicImage(cand.remoteImageUrl, uploadsDir)) || '';
        } else {
          const mirrored = await mirrorLolibraryImages([cand.remoteImageUrl], uploadsDir);
          localImageUrl = mirrored[0] || '';
        }
      }
      const previewDataUrl = localImageUrl
        ? tryReadLocalPreviewDataUrl(localImageUrl, uploadsDir)
        : undefined;
      return { ...cand, localImageUrl, previewDataUrl };
    }),
  );

  // Step 3: Single-pass multimodal VLM identification & candidate selection
  const { parsed: finalParsed, ranked } = await analyzeAndSelectWithAi(settings, {
    userImageDataUrls: input.imageDataUrls,
    candidates: enrichedPool,
    query: input.query,
    feedback: input.feedback,
    previousSummary: input.previousSummary,
  });

  // Step 4: Post-VLM local catalog lookup for image-only recognitions (0ms SQLite)
  let matchedCatalog = initialCatalog;
  if (matchedCatalog.length === 0 && finalParsed.name.trim()) {
    matchedCatalog = findMatchingCatalogItems(db, {
      query: combinedQuery,
      name: finalParsed.name,
      brand: finalParsed.brand,
      keywords: [],
    });
  }

  // Step 5: Rank, filter unrelated, decide reliability
  const rankById = new Map(ranked.map((r) => [r.id, r]));
  const scoredList = enrichedPool
    .map((c, idx) => {
      const r = rankById.get(c.id);
      const matchLevel = r?.matchLevel ?? 'similar';
      const matchScore = r?.matchScore ?? Math.max(45, 72 - idx * 6);
      return { cand: c, matchLevel, matchScore };
    })
    .filter((x) => x.matchLevel !== 'unrelated');

  const tier = (lvl: 'exact' | 'similar' | 'catalog') =>
    lvl === 'exact' ? 3 : lvl === 'catalog' ? 2 : 1;

  scoredList.sort((a, b) => {
    const aLvl: 'exact' | 'similar' | 'catalog' =
      a.matchLevel === 'exact'
        ? 'exact'
        : a.cand.source === 'catalog'
          ? 'catalog'
          : 'similar';
    const bLvl: 'exact' | 'similar' | 'catalog' =
      b.matchLevel === 'exact'
        ? 'exact'
        : b.cand.source === 'catalog'
          ? 'catalog'
          : 'similar';
    return b.matchScore - a.matchScore || tier(bLvl) - tier(aLvl);
  });

  const finalCandidates: RankedCandidate[] = scoredList
    .slice(0, 5)
    .map(({ cand, matchLevel, matchScore }) => ({
      id: cand.id,
      name: cand.title,
      brand: cand.brand || finalParsed.brand,
      category: cand.category || finalParsed.category,
      color: cand.color || finalParsed.color,
      style_tag: cand.style_tag || finalParsed.style_tag,
      reference_price: cand.reference_price,
      sourceLabel: cand.sourceLabel,
      url: cand.url,
      image: cand.localImageUrl,
      matchLevel:
        matchLevel === 'exact'
          ? 'exact'
          : cand.source === 'catalog'
            ? 'catalog'
            : 'similar',
      matchScore,
      catalogId: cand.catalogId ?? null,
    }));

  const recognized = isReliableAiIdentification({
    parsed: finalParsed,
    candidates: finalCandidates,
    matchedCatalog: matchedCatalog.map((m) => m.item),
    query: combinedQuery,
  });

  // Fallback: if not reliably recognized and web search is enabled, try a Chinese keyword image search
  // to surface potential similar items for the user without making a second VLM call or charging bows.
  let usedKeywordFallback = false;
  if (
    !recognized &&
    canSearchWeb &&
    finalParsed.search_keywords.length > 0 &&
    finalCandidates.length < 3
  ) {
    const kwQuery = finalParsed.search_keywords.slice(0, 2).join(' ').trim();
    if (kwQuery) {
      const kwItems = await searchChineseKeywordImages(
        {
          provider: settings.search_provider,
          api_key: settings.search_api_key,
          public_base_url: settings.public_base_url,
        },
        kwQuery,
      );
      if (kwItems.length > 0) {
        usedKeywordFallback = true;
        const existingUrls = new Set(finalCandidates.map((c) => c.url.replace(/#.*$/, '')).filter(Boolean));
        const toAdd = kwItems
          .filter((item) => !existingUrls.has(item.url.replace(/#.*$/, '')))
          .slice(0, 3);
        const mirroredKw = await Promise.all(
          toAdd.map(async (wc) => {
            const remote = wc.imageUrl || wc.thumbnailUrl;
            const localImg = remote ? (await mirrorSafePublicImage(remote, uploadsDir)) || '' : '';
            return { wc, localImg };
          }),
        );
        for (const { wc, localImg } of mirroredKw) {
          const key = wc.url.replace(/#.*$/, '');
          finalCandidates.push({
            id: `kw:${crypto.createHash('md5').update(key).digest('hex').slice(0, 10)}`,
            name: wc.title,
            brand: finalParsed.brand,
            category: mapCategory(wc.title) || finalParsed.category,
            color: mapColor(wc.title) || finalParsed.color,
            style_tag: mapStyleTag('', wc.title) || finalParsed.style_tag,
            reference_price: null,
            sourceLabel: wc.sourceLabel || '关键词搜图',
            url: wc.url,
            image: localImg,
            matchLevel: 'similar',
            matchScore: 48,
            catalogId: null,
          });
        }
      }
    }
  }

  let resultImages: string[] = [];
  if (input.uploadedImages.length > 0) {
    resultImages = [...input.uploadedImages];
  } else {
    const candidateImages = Array.from(
      new Set(finalCandidates.map((c) => c.image).filter(Boolean)),
    ).slice(0, 2);
    if (candidateImages.length > 0) {
      resultImages = candidateImages;
    } else if (matchedCatalog[0] && matchedCatalog[0].item.images.length > 0) {
      resultImages = matchedCatalog[0].item.images.slice(0, 1);
    }
  }

  const topStoreCand = finalCandidates.find(
    (c) => !c.catalogId && Boolean(c.url) && c.matchLevel === 'exact',
  );
  const officialMatch = topStoreCand
    ? {
        storeLabel: topStoreCand.sourceLabel,
        name: topStoreCand.name,
        brand: topStoreCand.brand,
        url: topStoreCand.url,
        images: topStoreCand.image ? [topStoreCand.image] : [],
      }
    : null;

  const usedSources: string[] = ['视觉识别'];
  if (webCandidates.some((w) => w.origin === 'web_lens')) usedSources.push('以图搜图');
  else if (webCandidates.length > 0) usedSources.push('全网搜图');
  if (usedKeywordFallback) usedSources.push('关键词补搜');
  if (matchedCatalog.length > 0) usedSources.push('公共图鉴');

  return {
    recognized,
    parsed: finalParsed,
    candidates: finalCandidates,
    matchedCatalog,
    resultImages,
    officialMatch,
    searchEngineUsed: usedSources.join(' + '),
    webCandidateCount: webCandidates.length,
    topCandidateTitles: finalCandidates.slice(0, 5).map((c) => c.name),
  };
}
