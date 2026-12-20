import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isReliableAiIdentification,
  parseAiJsonResponse,
  resolvePublicBaseUrl,
} from '../dist/server/ai.js';

test('resolvePublicBaseUrl respects priority and rejects localhost/private hosts', () => {
  assert.equal(
    resolvePublicBaseUrl(
      { public_base_url: 'https://custom.example.com/lovelo/' },
      { forwardedHost: 'ovochat.xyz', host: '127.0.0.1:3000' },
    ),
    'https://custom.example.com/lovelo',
  );
  assert.equal(
    resolvePublicBaseUrl(
      { public_base_url: '' },
      { forwardedHost: 'ovochat.xyz, proxy.local', host: '127.0.0.1:3000' },
    ),
    'https://ovochat.xyz/lovelo',
  );
  assert.equal(
    resolvePublicBaseUrl({ public_base_url: '' }, { forwardedHost: '', host: 'ovochat.xyz:443' }),
    'https://ovochat.xyz/lovelo',
  );
  assert.equal(
    resolvePublicBaseUrl({ public_base_url: '' }, { forwardedHost: '', host: '127.0.0.1:3000' }),
    '',
  );
  assert.equal(
    resolvePublicBaseUrl({ public_base_url: '' }, { forwardedHost: 'localhost:5173', host: '192.168.1.5' }),
    '',
  );
});

test('isReliableAiIdentification allows only reliable evidence', () => {
  const weakParsed = {
    name: '粉色碎花泡泡袖方领连衣裙 OP',
    confidence: 'medium',
    recognized: false,
  };
  assert.equal(
    isReliableAiIdentification({ parsed: weakParsed, candidates: [{ matchLevel: 'exact' }] }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'high', recognized: true },
    }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'high', recognized: false },
    }),
    false,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: weakParsed,
      candidates: [{ matchLevel: 'similar' }, { matchLevel: 'unrelated' }],
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    false,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '草莓鲜奶油蛋糕 JSK', confidence: 'medium', recognized: false },
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    true,
  );
  assert.equal(
    isReliableAiIdentification({
      parsed: { name: '蕾丝', confidence: 'medium', recognized: false },
      matchedCatalog: [{ name: '草莓鲜奶油蛋糕 JSK' }],
    }),
    false,
  );
});

test('parseAiJsonResponse handles unrecognized empty name and legacy high confidence', () => {
  const parsedNoName = parseAiJsonResponse(
    JSON.stringify({
      recognized: false,
      name: '',
      brand: '',
      category: 'OP',
      color: '樱花粉',
      style_tag: '甜系',
      confidence: 'low',
      search_keywords: ['粉色 泡泡袖 连衣裙'],
    }),
  );
  assert.equal(parsedNoName.recognized, false);
  assert.equal(parsedNoName.name, '');

  const parsedLegacyHigh = parseAiJsonResponse(
    JSON.stringify({ name: '某款 JSK', confidence: 'high' }),
  );
  assert.equal(parsedLegacyHigh.recognized, true);
});
