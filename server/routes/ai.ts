import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import {
  fetchOfficialStoreMatch,
  findMatchingCatalogItems,
  getAiSettings,
  identifyDressWithAi,
  maskApiKey,
  saveAiSettings,
  testAiConnection,
  type OfficialStoreMatch,
} from '../ai.js';
import type { Db } from '../db.js';

const identifyBodySchema = z
  .object({
    query: z.string().trim().max(200).optional().default(''),
    imageUrl: z.string().trim().max(300).optional().default(''),
  })
  .refine((d) => Boolean(d.query || d.imageUrl), {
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
});

const adminTestSchema = z.object({
  api_base_url: z.string().trim().max(300).optional(),
  api_key: z.string().trim().max(400).optional(),
  model: z.string().trim().max(120).optional(),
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
    const charge = isAdmin ? 0 : settings.bow_cost;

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

    const { query, imageUrl } = parsedBody.data;
    let imageDataUrl: string | undefined;
    if (imageUrl) {
      try {
        imageDataUrl = readUploadedImageAsDataUrl(imageUrl, uploadsDir);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : '图片读取失败' });
        return;
      }
    }

    let aiParsed;
    try {
      aiParsed = await identifyDressWithAi(settings, { query, imageDataUrl });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 识别失败，本次未扣除蝴蝶结',
      });
      return;
    }

    const matched = findMatchingCatalogItems(db, {
      query,
      name: aiParsed.name,
      brand: aiParsed.brand,
      keywords: aiParsed.search_keywords,
    });

    let resultImages: string[] = [];
    let officialMatch: OfficialStoreMatch | null = null;
    if (imageUrl) {
      resultImages = [imageUrl];
      if (aiParsed.brand || query) {
        officialMatch = await fetchOfficialStoreMatch({
          query,
          keywords: aiParsed.search_keywords,
          name: aiParsed.name,
          brand: aiParsed.brand,
          category: aiParsed.category,
          uploadsDir,
          maxImages: 1,
          maxQueries: 1,
        });
      }
    } else if (matched[0] && matched[0].score >= 4 && matched[0].item.images.length > 0) {
      resultImages = matched[0].item.images.slice(0, 2);
    } else {
      officialMatch = await fetchOfficialStoreMatch({
        query,
        keywords: aiParsed.search_keywords,
        name: aiParsed.name,
        brand: aiParsed.brand,
        category: aiParsed.category,
        uploadsDir,
        maxImages: 2,
        maxQueries: 2,
      });
      if (officialMatch && officialMatch.images.length > 0) {
        resultImages = officialMatch.images;
      } else if (matched[0] && matched[0].item.images.length > 0) {
        resultImages = matched[0].item.images.slice(0, 1);
      }
    }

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
        ).run(userId, -charge, finalBows, `AI 识别单品：${aiParsed.name}`.slice(0, 120), now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }

    res.json({
      result: {
        name: aiParsed.name,
        brand: aiParsed.brand,
        category: aiParsed.category,
        color: aiParsed.color,
        style_tag: aiParsed.style_tag,
        reference_price: aiParsed.reference_price,
        images: resultImages,
      },
      officialMatch: officialMatch
        ? {
            storeLabel: officialMatch.storeLabel,
            name: officialMatch.name,
            brand: officialMatch.brand,
            url: officialMatch.url,
            images: officialMatch.images,
          }
        : null,
      matchedCatalog: matched.map((m) => m.item),
      bows: finalBows,
      bowsCharged: charge,
    });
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
      enabled: true,
      api_base_url: parsed.data.api_base_url?.trim() || stored.api_base_url,
      api_key: parsed.data.api_key?.trim() || stored.api_key,
      model: parsed.data.model?.trim() || stored.model,
      bow_cost: stored.bow_cost,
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

  return router;
}
