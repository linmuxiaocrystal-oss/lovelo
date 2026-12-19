import express from 'express';
import { z } from 'zod';
import { makeAuthMiddleware, type AuthedRequest } from '../auth.js';
import { safeJsonParseArray, type Db } from '../db.js';
import { fetchAndImportLolibraryUrl } from '../lolibrary.js';
import { ITEM_CATEGORIES } from './items.js';

export interface CatalogItemRow {
  id: number;
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  release_year: string;
  reference_price: number | null;
  images_json: string;
  notes: string;
  created_by: number | null;
  usage_count: number;
  created_at: string;
  updated_at: string;
  creator_nickname?: string | null;
}

const nullablePrice = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().min(0, '参考价不能为负数').max(999999).nullable(),
);

const catalogInputSchema = z.object({
  name: z.string().trim().min(1, '请填写款式名称').max(80),
  brand: z.string().trim().max(60).default(''),
  category: z.enum(ITEM_CATEGORIES).default('JSK'),
  color: z.string().trim().max(30).default(''),
  style_tag: z.string().trim().max(30).default(''),
  release_year: z.string().trim().max(16).default(''),
  reference_price: nullablePrice.optional().default(null),
  images: z.array(z.string().trim().max(300)).max(12).default([]),
  notes: z.string().trim().max(500).default(''),
});

export function formatCatalogItem(row: CatalogItemRow) {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    color: row.color,
    style_tag: row.style_tag,
    release_year: row.release_year,
    reference_price: row.reference_price ?? null,
    images: safeJsonParseArray(row.images_json),
    notes: row.notes,
    created_by: row.created_by ?? null,
    creator_nickname: row.creator_nickname || '官方收录',
    usage_count: Number(row.usage_count) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function upsertCatalogEntry(
  db: Db,
  input: {
    name: string;
    brand: string;
    category: string;
    color: string;
    style_tag: string;
    release_year?: string;
    reference_price?: number | null;
    images: string[];
    notes?: string;
    created_by: number | null;
  },
): { item: ReturnType<typeof formatCatalogItem>; existed: boolean } {
  const cleanName = input.name.trim();
  const cleanBrand = input.brand.trim();
  const existing = db
    .prepare(
      `SELECT c.*, u.nickname AS creator_nickname
       FROM catalog_items c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE LOWER(TRIM(c.name)) = LOWER(?) AND LOWER(TRIM(c.brand)) = LOWER(?)`,
    )
    .get(cleanName, cleanBrand) as unknown as CatalogItemRow | undefined;

  if (existing) {
    const existingImages = safeJsonParseArray(existing.images_json);
    if (existingImages.length === 0 && input.images.length > 0) {
      db.prepare('UPDATE catalog_items SET images_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(input.images),
        new Date().toISOString(),
        existing.id,
      );
      const updated = db
        .prepare(
          `SELECT c.*, u.nickname AS creator_nickname
           FROM catalog_items c LEFT JOIN users u ON u.id = c.created_by
           WHERE c.id = ?`,
        )
        .get(existing.id) as unknown as CatalogItemRow;
      return { item: formatCatalogItem(updated), existed: true };
    }
    return { item: formatCatalogItem(existing), existed: true };
  }

  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO catalog_items (
        name, brand, category, color, style_tag, release_year, reference_price,
        images_json, notes, created_by, usage_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(
      cleanName,
      cleanBrand,
      input.category,
      input.color,
      input.style_tag,
      input.release_year || '',
      input.reference_price ?? null,
      JSON.stringify(input.images),
      input.notes || '',
      input.created_by,
      now,
      now,
    );

  const created = db
    .prepare(
      `SELECT c.*, u.nickname AS creator_nickname
       FROM catalog_items c LEFT JOIN users u ON u.id = c.created_by
       WHERE c.id = ?`,
    )
    .get(Number(res.lastInsertRowid)) as unknown as CatalogItemRow;

  return { item: formatCatalogItem(created), existed: false };
}

function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v !== '')) rows.push(row);
  }
  return rows;
}

const lolibraryImportSchema = z.object({
  urls: z.array(z.string().trim().min(1)).min(1, '请至少粘贴 1 条支持的官网或图鉴链接').max(10, '单次最多支持导入 10 条链接'),
  saveToCatalog: z.boolean().optional().default(true),
});

export function createCatalogRouter(db: Db, uploadsDir: string) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = makeAuthMiddleware(db);

  router.get('/catalog', requireAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const brand = typeof req.query.brand === 'string' ? req.query.brand.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'popular';

    const orderBy =
      sort === 'newest' ? 'c.created_at DESC, c.id DESC' : 'c.usage_count DESC, c.id DESC';

    const rows = db
      .prepare(
        `SELECT c.*, u.nickname AS creator_nickname
         FROM catalog_items c
         LEFT JOIN users u ON u.id = c.created_by
         ORDER BY ${orderBy}`,
      )
      .all() as unknown as CatalogItemRow[];

    const brandSet = new Set<string>();
    let items = rows.map((r) => {
      if (r.brand) brandSet.add(r.brand);
      return formatCatalogItem(r);
    });

    if (brand && brand !== 'all') {
      items = items.filter((i) => i.brand === brand);
    }
    if (category && category !== 'all') {
      items = items.filter((i) => i.category === category);
    }
    if (q) {
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.brand.toLowerCase().includes(q) ||
          i.color.toLowerCase().includes(q) ||
          i.notes.toLowerCase().includes(q),
      );
    }

    const total = items.length;
    const sortedBrands = Array.from(brandSet).sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const rawPage = req.query.page;
    const rawPageSize = req.query.pageSize;
    if (rawPage !== undefined || rawPageSize !== undefined) {
      const page = Math.max(1, Math.floor(Number(rawPage) || 1));
      const pageSize = Math.max(1, Math.min(100, Math.floor(Number(rawPageSize) || 24)));
      const start = (page - 1) * pageSize;
      const sliced = items.slice(start, start + pageSize);
      res.json({
        items: sliced,
        brands: sortedBrands,
        total,
        page,
        pageSize,
        hasMore: start + sliced.length < total,
      });
      return;
    }

    res.json({
      items,
      brands: sortedBrands,
      total,
    });
  });

  router.post('/catalog', requireAuth, (req: AuthedRequest, res) => {
    const parsed = catalogInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '图鉴款式信息有误' });
      return;
    }

    const d = parsed.data;
    const { item, existed } = upsertCatalogEntry(db, {
      ...d,
      created_by: req.user!.id,
    });
    res.status(existed ? 200 : 201).json({ item, existed });
  });

  router.patch('/catalog/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(id) as unknown as
      | CatalogItemRow
      | undefined;

    if (!existing) {
      res.status(404).json({ error: '未找到要编辑的图鉴款式' });
      return;
    }

    const parsed = catalogInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '更新信息有误' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE catalog_items
       SET name = ?, brand = ?, category = ?, color = ?, style_tag = ?, release_year = ?,
           reference_price = ?, images_json = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      d.name ?? existing.name,
      d.brand ?? existing.brand,
      d.category ?? existing.category,
      d.color ?? existing.color,
      d.style_tag ?? existing.style_tag,
      d.release_year ?? existing.release_year,
      d.reference_price !== undefined ? d.reference_price : existing.reference_price,
      d.images ? JSON.stringify(d.images) : existing.images_json,
      d.notes ?? existing.notes,
      now,
      id,
    );

    const updated = db
      .prepare(
        `SELECT c.*, u.nickname AS creator_nickname
         FROM catalog_items c LEFT JOIN users u ON u.id = c.created_by
         WHERE c.id = ?`,
      )
      .get(id) as unknown as CatalogItemRow;

    res.json({ item: formatCatalogItem(updated) });
  });

  router.delete('/catalog/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM catalog_items WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: '未找到要删除的图鉴款式' });
      return;
    }
    res.json({ ok: true });
  });

  router.post('/catalog/:id/to-wishlist', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const cat = db.prepare('SELECT * FROM catalog_items WHERE id = ?').get(id) as unknown as
      | CatalogItemRow
      | undefined;

    if (!cat) {
      res.status(404).json({ error: '未找到该图鉴款式' });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      const insertRes = db
        .prepare(
          `INSERT INTO wardrobe_items (
            user_id, name, brand, category, status, color, size, style_tag, channel,
            deposit_price, balance_price, total_price, balance_due_date, purchase_date, expected_ship_date,
            images_json, notes, is_private, is_demo, catalog_item_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'wishlist', ?, '', ?, '', NULL, NULL, ?, '', '', '', ?, ?, 0, 0, ?, ?, ?)`,
        )
        .run(
          req.user!.id,
          cat.name,
          cat.brand,
          cat.category,
          cat.color,
          cat.style_tag,
          cat.reference_price,
          cat.images_json,
          '选自公共图鉴库',
          id,
          now,
          now,
        );

      db.prepare('UPDATE catalog_items SET usage_count = usage_count + 1 WHERE id = ?').run(id);
      db.exec('COMMIT');

      res.status(201).json({ id: Number(insertRes.lastInsertRowid) });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  router.post('/catalog/sync-mine', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT name, brand, category, color, style_tag, images_json
         FROM wardrobe_items
         WHERE user_id = ? AND is_private = 0`,
      )
      .all(req.user!.id) as Array<{
      name: string;
      brand: string;
      category: string;
      color: string;
      style_tag: string;
      images_json: string;
    }>;

    let added = 0;
    let skipped = 0;

    db.exec('BEGIN');
    try {
      for (const row of rows) {
        const result = upsertCatalogEntry(db, {
          name: row.name,
          brand: row.brand,
          category: row.category,
          color: row.color,
          style_tag: row.style_tag,
          images: safeJsonParseArray(row.images_json),
          created_by: req.user!.id,
        });
        if (result.existed) skipped += 1;
        else added += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ added, skipped });
  });

  router.post('/catalog/import-csv', requireAdmin, (req: AuthedRequest, res) => {
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    if (!csvText.trim()) {
      res.status(400).json({ error: '请提供 CSV 内容或上传 CSV 文件' });
      return;
    }

    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      res.status(400).json({ error: 'CSV 文件为空' });
      return;
    }

    // Detect header row
    const first = rows[0].map((c) => c.toLowerCase());
    const hasHeader =
      first.some((c) => c.includes('名称') || c === 'name' || c.includes('品牌') || c === 'brand');
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const validCatSet = new Set<string>(ITEM_CATEGORIES);
    let added = 0;
    let skipped = 0;
    const errors: string[] = [];

    db.exec('BEGIN');
    try {
      dataRows.forEach((cols, idx) => {
        const name = (cols[0] || '').trim();
        if (!name) {
          errors.push(`第 ${idx + (hasHeader ? 2 : 1)} 行缺少款式名称，已跳过`);
          return;
        }
        const brand = (cols[1] || '').trim();
        const rawCat = (cols[2] || 'JSK').trim().toUpperCase();
        const category = validCatSet.has(rawCat) ? rawCat : 'JSK';
        const color = (cols[3] || '').trim();
        const style_tag = (cols[4] || '').trim();
        const release_year = (cols[5] || '').trim();
        const priceNum = cols[6] ? Number(cols[6]) : null;
        const reference_price =
          priceNum !== null && !Number.isNaN(priceNum) && priceNum >= 0 ? priceNum : null;
        const rawImgs = (cols[7] || '')
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
        const notes = (cols[8] || '').trim();

        const result = upsertCatalogEntry(db, {
          name,
          brand,
          category,
          color,
          style_tag,
          release_year,
          reference_price,
          images: rawImgs,
          notes,
          created_by: req.user!.id,
        });
        if (result.existed) skipped += 1;
        else added += 1;
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ added, skipped, errors });
  });

  router.post('/catalog/import-lolibrary', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = lolibraryImportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '链接列表格式有误' });
      return;
    }

    const uniqueUrls = Array.from(new Set(parsed.data.urls.map((u) => u.trim()).filter(Boolean))).slice(0, 10);
    const imported: Array<{ item: ReturnType<typeof formatCatalogItem>; existed: boolean; sourceUrl: string }> = [];
    const failed: Array<{ url: string; error: string }> = [];
    let added = 0;
    let skipped = 0;

    for (let i = 0; i < uniqueUrls.length; i += 1) {
      const url = uniqueUrls[i];
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
      try {
        const fetched = await fetchAndImportLolibraryUrl(url, uploadsDir);
        if (parsed.data.saveToCatalog) {
          const { item, existed } = upsertCatalogEntry(db, {
            name: fetched.name,
            brand: fetched.brand,
            category: fetched.category,
            color: fetched.color,
            style_tag: fetched.style_tag,
            release_year: fetched.release_year,
            reference_price: fetched.reference_price,
            images: fetched.images,
            notes: fetched.notes,
            created_by: req.user!.id,
          });
          if (existed) skipped += 1;
          else added += 1;
          imported.push({ item, existed, sourceUrl: url });
        } else {
          imported.push({
            item: {
              id: 0,
              name: fetched.name,
              brand: fetched.brand,
              category: fetched.category,
              color: fetched.color,
              style_tag: fetched.style_tag,
              release_year: fetched.release_year,
              reference_price: fetched.reference_price,
              images: fetched.images,
              notes: fetched.notes,
              created_by: req.user!.id,
              creator_nickname: req.user!.nickname,
              usage_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            existed: false,
            sourceUrl: url,
          });
        }
      } catch (err) {
        failed.push({
          url,
          error: err instanceof Error ? err.message : '导入失败',
        });
      }
    }

    if (imported.length === 0 && failed.length > 0) {
      res.status(400).json({ error: failed[0].error, failed });
      return;
    }

    res.json({ imported, added, skipped, failed });
  });

  return router;
}
