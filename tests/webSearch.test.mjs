import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildScopedFashionTextQuery,
  isPrivateOrReservedIp,
  parseSearchApiLensResponse,
  parseSerpApiLensResponse,
  parseSerperLensResponse,
  scoreWebCandidateDomain,
  validatePublicHttpsUrl,
} from '../dist/server/webSearch.js';

test('SSRF guards reject private/reserved IPs and non-https/local URLs', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  await assert.rejects(() => validatePublicHttpsUrl('http://example.com/a.jpg'));
  await assert.rejects(() => validatePublicHttpsUrl('https://127.0.0.1/a.jpg'));
  await assert.rejects(() => validatePublicHttpsUrl('https://localhost/a.jpg'));
});

test('Lens parsers normalize Serper, SerpApi, and SearchApi responses', () => {
  const serperParsed = parseSerperLensResponse({
    organic: [
      {
        title: '仲夏物语 甜美草莓茶会 JSK',
        link: 'https://example.com/item/1',
        source: 'Taobao',
        imageUrl: 'https://img.example.com/1.jpg',
      },
    ],
  });
  assert.equal(serperParsed.length, 1);
  assert.equal(serperParsed[0].origin, 'web_lens');

  const serpApiParsed = parseSerpApiLensResponse({
    visual_matches: [
      {
        title: 'Angelic Pretty Strawberry JSK',
        link: 'https://lolibrary.org/items/ap-1',
        source: 'Lolibrary',
        thumbnail: 'https://encrypted-tbn0.gstatic.com/images?q=1',
      },
    ],
  });
  assert.equal(serpApiParsed.length, 1);

  const searchApiParsed = parseSearchApiLensResponse({
    visual_matches: [
      {
        title: 'Liz Lisa Salon de Fraise Setup',
        link: 'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/461-6370-0',
        source: 'tokyokawaiilife',
        image: { link: 'https://lizlisaadmin.fs-storage.jp/a.jpg' },
      },
    ],
  });
  assert.equal(searchApiParsed.length, 1);
});

test('Domain trust scoring prioritizes Lolita/official sources over noisy pinboards', () => {
  assert.ok(
    scoreWebCandidateDomain('https://lolibrary.org/items/ap-strawberry-jsk') >
      scoreWebCandidateDomain('https://example.com/blog/dress'),
  );
  assert.ok(
    scoreWebCandidateDomain('https://example.com/blog/dress') >
      scoreWebCandidateDomain('https://www.pinterest.com/pin/123456'),
  );
  assert.equal(scoreWebCandidateDomain('https://jp.mercari.com/item/m12345'), 30);
});

test('Conditional apparel-domain scoping wraps only bare ambiguous queries', () => {
  assert.equal(
    buildScopedFashionTextQuery('香水小熊'),
    '香水小熊 (lolita OR 洛丽塔 OR 连衣裙)',
  );
  assert.equal(
    buildScopedFashionTextQuery('Liz Lisa 蝴蝶结两件套'),
    'Liz Lisa 蝴蝶结两件套',
  );
  assert.equal(buildScopedFashionTextQuery('草莓蛋糕 JSK'), '草莓蛋糕 JSK');
  assert.equal(buildScopedFashionTextQuery('REFLEM 卫衣'), 'REFLEM 卫衣');
});
