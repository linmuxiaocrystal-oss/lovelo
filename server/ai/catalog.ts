import type { Db } from '../db.js';
import { formatCatalogItem, type CatalogItemRow } from '../routes/catalog.js';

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

  if (phraseCandidates.length === 0 && !brandLower) {
    return [];
  }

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
