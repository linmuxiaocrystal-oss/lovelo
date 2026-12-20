import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import {
  createAiRefineSession,
  getAiSettings,
  getValidRefineSession,
  listRecentAiIdentifyLogs,
  maskApiKey,
  recordAiIdentifyLog,
  resolvePublicBaseUrl,
  runAiIdentifyPipeline,
  saveAiSettings,
  testAiConnection,
  updateRefineSessionAfterUse,
} from '../ai.js';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import type { Db } from '../db.js';
import { testSearchEngineConnection, type SearchEngineProvider } from '../webSearch.js';

const identifyBodySchema = z
  .object({
    query: z.string().trim().max(200).optional().default(''),
    imageUrl: z.string().trim().max(300).optional().default(''),
    imageUrls: z.array(z.string().trim().max(300)).max(2).optional().default([]),
    refineToken: z.string().trim().max(100).optional().default(''),
    feedback: z.string().trim().max(200).optional().default(''),
  })
  .refine((d) => Boolean(d.query || d.imageUrl || d.imageUrls.length > 0 || d.feedback), {
    message: '请上传裙子照片或输入款式名称',
  });

const adminUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  api_base_url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'API Base URL 请以 http:// 或 https:// 开头')
    .optional(),
  api_key: z.string().trim().max(400).optional(),
  clear_api_key: z.boolean().optional(),
  model: z.string().trim().max(120).optional(),
  bow_cost: z.number().int().min(0, '消耗不能小于 0').max(100, '单次消耗最多 100').optional(),
  search_provider: z.enum(['', 'serper', 'serpapi', 'searchapi']).optional(),
  search_api_key: z.string().trim().max(400).optional(),
  clear_search_api_key: z.boolean().optional(),
  public_base_url: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\//i.test(v), '公网域名请以 http:// 或 https:// 开头')
    .optional(),
});

const adminTestSchema = z.object({
  api_base_url: z.string().trim().max(300).optional(),
  api_key: z.string().trim().max(400).optional(),
  model: z.string().trim().max(120).optional(),
});

const adminTestSearchSchema = z.object({
  search_provider: z.enum(['', 'serper', 'serpapi', 'searchapi']).optional(),
  search_api_key: z.string().trim().max(400).optional(),
});

function formatAdminSettingsResponse(db: Db) {
  const s = getAiSettings(db);
  return {
    enabled: s.enabled,
    api_base_url: s.api_base_url,
    api_key_masked: maskApiKey(s.api_key),
    has_api_key: Boolean(s.api_key),
    model: s.model,
    bow_cost: s.bow_cost,
    search_provider: s.search_provider,
    search_api_key_masked: maskApiKey(s.search_api_key),
    has_search_api_key: Boolean(s.search_api_key),
    public_base_url: s.public_base_url,
  };
}

function readUploadedImageAsDataUrl(imageUrl: string, uploadsDir: string): string {
  if (!/^\/uploads\/[A-Za-z0-9._-]+$/.test(imageUrl)) {
    throw new Error('图片路径格式无效，请重新上传');
  }
  const filename = path.basename(imageUrl);
  const absPath = path.join(uploadsDir, filename);
  if (!fs.existsSync(absPath)) {
    throw new Error('未找到已上传的图片，请重新上传');
  }
  const stat = fs.statSync(absPath);
  if (!stat.isFile() || stat.size === 0 || stat.size > 10 * 1024 * 1024) {
    throw new Error('图片文件大小异常，请重新上传');
  }
  const ext = path.extname(filename).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const buf = fs.readFileSync(absPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

export function createAiRouter(db: Db, uploadsDir: string) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = makeAuthMiddleware(db);

  router.get('/ai/status', requireAuth, (req: AuthedRequest, res) => {
    const settings = getAiSettings(db);
    const configured = Boolean(settings.api_base_url && settings.api_key && settings.model);
    const userRow = db.prepare('SELECT bows FROM users WHERE id = ?').get(req.user!.id) as unknown as
      | { bows: number }
      | undefined;

    res.json({
      enabled: settings.enabled && configured,
      configured,
      bow_cost: settings.bow_cost,
      is_admin_exempt: req.user!.role === 'admin',
      user_bows: Number(userRow?.bows ?? 0),
    });
  });

  router.post('/ai/identify', requireAuth, async (req: AuthedRequest, res) => {
    const parsedBody = identifyBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: parsedBody.error.issues[0]?.message || '请上传照片或输入名称' });
      return;
    }

    const settings = getAiSettings(db);
    const configured = Boolean(settings.api_base_url && settings.api_key && settings.model);
    if (!settings.enabled || !configured) {
      res.status(503).json({ error: 'AI 识别暂未开启或管理员尚未配置接口' });
      return;
    }

    const userId = req.user!.id;
    const isAdmin = req.user!.role === 'admin';
    const { query, imageUrl, imageUrls, refineToken, feedback } = parsedBody.data;

    const uploadedImages = Array.from(
      new Set([...imageUrls, ...(imageUrl ? [imageUrl] : [])].filter(Boolean)),
    ).slice(0, 2);

    const validSession = refineToken ? getValidRefineSession(db, refineToken, userId) : null;
    const usingFreeRetry = Boolean(validSession && validSession.free_retries_left > 0);
    const charge = isAdmin || usingFreeRetry ? 0 : settings.bow_cost;

    const currentUser = db.prepare('SELECT bows FROM users WHERE id = ?').get(userId) as unknown as
      | { bows: number }
      | undefined;
    const currentBows = Number(currentUser?.bows ?? 0);

    if (charge > 0 && currentBows < charge) {
      res.status(400).json({
        error: `蝴蝶结不足（当前 ${currentBows} 个，本次识别需要 ${charge} 个）`,
      });
      return;
    }

    const imageDataUrls: string[] = [];
    for (const imgPath of uploadedImages) {
      try {
        imageDataUrls.push(readUploadedImageAsDataUrl(imgPath, uploadsDir));
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : '图片读取失败' });
        return;
      }
    }

    const publicBaseUrl = resolvePublicBaseUrl(settings, {
      forwardedHost: req.get('x-forwarded-host') || '',
      host: req.get('host') || '',
    });

    const startedAt = Date.now();
    let outcome;
    try {
      outcome = await runAiIdentifyPipeline(db, uploadsDir, settings, {
        query,
        feedback,
        uploadedImages,
        imageDataUrls,
        publicBaseUrl,
        previousSummary: validSession?.previous_summary || '',
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'AI 识别失败，本次未扣除蝴蝶结';
      recordAiIdentifyLog(db, {
        user_id: userId,
        model: settings.model,
        has_image: uploadedImages.length > 0,
        query_text: query || feedback,
        recognized: false,
        reason: errMsg.slice(0, 180),
        latency_ms: Date.now() - startedAt,
      });
      res.status(502).json({
        error: errMsg,
      });
      return;
    }

    if (!outcome.recognized) {
      recordAiIdentifyLog(db, {
        user_id: userId,
        model: settings.model,
        has_image: uploadedImages.length > 0,
        query_text: query || feedback,
        recognized: false,
        confidence: outcome.parsed.confidence,
        result_name: outcome.parsed.name,
        result_brand: outcome.parsed.brand,
        search_engine: outcome.searchEngineUsed,
        web_candidate_count: outcome.webCandidateCount,
        top_candidates: outcome.topCandidateTitles,
        reason: '未命中 exact 且置信度不足',
        latency_ms: Date.now() - startedAt,
      });
      res.status(422).json({
        recognized: false,
        code: 'AI_NOT_RECOGNIZED',
        error:
          '搜索失败：未能确认具体款式，本次未消耗蝴蝶结。可以补充品牌、款名或上传更清晰的领标/细节图后再试。',
        bows: currentBows,
        bowsCharged: 0,
        similarCandidates: outcome.candidates.slice(0, 4),
        ...(validSession
          ? { refineToken: validSession.token, freeRetriesLeft: Number(validSession.free_retries_left) }
          : { freeRetriesLeft: 0 }),
      });
      return;
    }

    const { parsed: finalParsed, candidates: finalCandidates, matchedCatalog } = outcome;

    let finalBows = currentBows;
    if (charge > 0) {
      const now = new Date().toISOString();
      db.exec('BEGIN');
      try {
        const upd = db
          .prepare('UPDATE users SET bows = bows - ? WHERE id = ? AND bows >= ?')
          .run(charge, userId, charge);
        if (upd.changes === 0) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: '蝴蝶结余额不足，请先获取蝴蝶结后再试' });
          return;
        }
        const afterRow = db.prepare('SELECT bows FROM users WHERE id = ?').get(userId) as unknown as {
          bows: number;
        };
        finalBows = Number(afterRow.bows);
        db.prepare(
          `INSERT INTO bow_transactions (
            user_id, delta, balance_after, reason, note, related_user_id, invite_code, created_at
          ) VALUES (?, ?, ?, 'ai_identify', ?, NULL, '', ?)`,
        ).run(userId, -charge, finalBows, `AI 识别单品：${finalParsed.name}`.slice(0, 120), now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }

    const summaryText = `${finalParsed.brand ? `${finalParsed.brand} ` : ''}${finalParsed.name}`;
    let outToken = refineToken;
    let freeRetriesLeft = 0;
    if (validSession) {
      freeRetriesLeft = updateRefineSessionAfterUse(
        db,
        validSession.token,
        userId,
        usingFreeRetry,
        summaryText,
      );
      outToken = validSession.token;
    } else {
      const created = createAiRefineSession(db, userId, summaryText);
      outToken = created.token;
      freeRetriesLeft = created.freeRetriesLeft;
    }

    recordAiIdentifyLog(db, {
      user_id: userId,
      model: settings.model,
      has_image: uploadedImages.length > 0,
      query_text: query || feedback,
      recognized: true,
      confidence: finalParsed.confidence,
      result_name: finalParsed.name,
      result_brand: finalParsed.brand,
      search_engine: outcome.searchEngineUsed,
      web_candidate_count: outcome.webCandidateCount,
      top_candidates: outcome.topCandidateTitles,
      reason: '',
      latency_ms: Date.now() - startedAt,
    });

    res.json({
      recognized: true,
      result: {
        name: finalParsed.name,
        brand: finalParsed.brand,
        category: finalParsed.category,
        color: finalParsed.color,
        style_tag: finalParsed.style_tag,
        reference_price: finalParsed.reference_price,
        images: outcome.resultImages,
        confidence: finalParsed.confidence,
        notes: finalParsed.notes,
      },
      candidates: finalCandidates,
      refineToken: outToken,
      freeRetriesLeft,
      searchEngineUsed: outcome.searchEngineUsed,
      officialMatch: outcome.officialMatch,
      matchedCatalog: matchedCatalog.map((m) => m.item),
      bows: finalBows,
      bowsCharged: charge,
    });
  });

  router.get('/admin/ai-settings/logs', requireAdmin, (_req, res) => {
    res.json({ logs: listRecentAiIdentifyLogs(db, 20) });
  });

  router.get('/admin/ai-settings', requireAdmin, (_req, res) => {
    res.json({ settings: formatAdminSettingsResponse(db) });
  });

  router.put('/admin/ai-settings', requireAdmin, (req, res) => {
    const parsed = adminUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '配置格式有误' });
      return;
    }
    saveAiSettings(db, parsed.data);
    res.json({ settings: formatAdminSettingsResponse(db) });
  });

  router.post('/admin/ai-settings/test', requireAdmin, async (req, res) => {
    const parsed = adminTestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '测试参数有误' });
      return;
    }

    const stored = getAiSettings(db);
    const candidate = {
      ...stored,
      enabled: true,
      api_base_url: parsed.data.api_base_url?.trim() || stored.api_base_url,
      api_key: parsed.data.api_key?.trim() || stored.api_key,
      model: parsed.data.model?.trim() || stored.model,
    };

    try {
      const result = await testAiConnection(candidate);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : '连接测试失败',
      });
    }
  });

  router.post('/admin/ai-settings/test-search', requireAdmin, async (req, res) => {
    const parsed = adminTestSearchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '测试参数有误' });
      return;
    }

    const stored = getAiSettings(db);
    const provider: SearchEngineProvider =
      parsed.data.search_provider !== undefined
        ? parsed.data.search_provider
        : stored.search_provider;
    const api_key = parsed.data.search_api_key?.trim() || stored.search_api_key;

    try {
      const result = await testSearchEngineConnection({
        provider,
        api_key,
        public_base_url: stored.public_base_url,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : '搜图引擎测试失败',
      });
    }
  });

  return router;
}
