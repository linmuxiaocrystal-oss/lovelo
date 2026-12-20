import type { Db } from '../db.js';
import { formatCatalogItem, type CatalogItemRow } from '../routes/catalog.js';

const CATALOG_ALIAS_GROUPS: string[][] = [
  ['ap', 'angelic pretty'],
  ['baby', 'btssb', 'baby, the stars shine bright'],
  ['aatp', 'alice and the pirates'],
  ['meta', 'metamorphose'],
  ['iw', 'innocent world'],
  ['vm', 'victorian maiden'],
  ['mm', 'mary magdalene'],
  ['liz lisa', 'lizlisa', '莉兹丽莎'],
  ['梦展望', 'dearmylove', 'dreamvs'],
  ['草莓', 'strawberry'],
  ['小熊', '甜心熊', 'kumya', 'teddy', 'bear'],
  ['爱丽丝', 'alice', 'wonderland'],
  ['旋转木马', 'carnival', 'carousel'],
  ['糖果', 'candy', 'sugary'],
  ['伊丽莎白', 'elizabeth'],
  ['天国少女', 'heavenly'],
  ['蛋糕', 'cake', 'parlor'],
  ['兔子', 'rabbit', 'bunny', 'usakumya'],
  ['玫瑰', 'rose'],
  ['猫', 'cat', 'kitty'],
];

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

function expandAliasTokens(phraseCandidates: string[], directTokens: string[]): string[] {
  const directSet = new Set(directTokens);
  const aliasSet = new Set<string>();
  const haystack = [...phraseCandidates, ...directTokens];

  for (const group of CATALOG_ALIAS_GROUPS) {
    const matched = group.some((term) => {
      const t = term.toLowerCase();
      return haystack.some((h) => {
        if (h === t) return true;
        // For short Latin abbreviations (<= 2 chars like "ap", "iw", "vm", "mm"), require exact token match.
        if (/^[a-z]{1,2}$/.test(t)) return false;
        return h.includes(t);
      });
    });
    if (!matched) continue;
    for (const term of group) {
      const t = term.toLowerCase();
      if (!directSet.has(t)) {
        aliasSet.add(t);
      }
    }
  }
  return Array.from(aliasSet);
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
  const aliasTokens = expandAliasTokens(
    [...phraseCandidates, (input.brand || '').trim().toLowerCase()].filter(Boolean),
    tokens,
  );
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
    for (const alias of aliasTokens) {
      if (rowName.includes(alias) || rowBrand.includes(alias)) score += 1.5;
      else if (rowNotes.includes(alias)) score += 1;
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
