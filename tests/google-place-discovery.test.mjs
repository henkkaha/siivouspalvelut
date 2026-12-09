import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSearchRequest, searchPlaceIds, TEXT_SEARCH_URL } from '../integrations/find-google-place-ids.mjs';

const company = { id: 'ametro', name: 'Ametro' };
test('ID discovery requires a named company and one city', () => {
  assert.throws(() => makeSearchRequest(null, 'Espoo'), /company/);
  assert.throws(() => makeSearchRequest(company, ''), /city/);
  assert.deepEqual(makeSearchRequest(company, 'Espoo'), { textQuery: 'Ametro siivous Espoo Suomi', languageCode: 'fi', regionCode: 'FI', pageSize: 5 });
});
test('missing server key performs no network request', async () => {
  let called = false;
  await assert.rejects(searchPlaceIds(company, 'Espoo', { fetcher: () => { called = true; } }), /Missing GOOGLE_/);
  assert.equal(called, false);
});
test('one ID-only request returns candidates without selecting or persisting Google content', async () => {
  let calls = 0;
  const result = await searchPlaceIds(company, 'Espoo', {
    apiKey: 'not-a-real-server-key',
    fetcher: async (url, request) => {
      calls++; assert.equal(url, TEXT_SEARCH_URL); assert.equal(request.method, 'POST');
      assert.equal(request.headers['X-Goog-FieldMask'], 'places.id');
      assert.equal(request.headers['X-Goog-Api-Key'], 'not-a-real-server-key');
      assert.equal(request.redirect, 'error');
      return { ok: true, json: async () => ({ places: [
        { id: 'ChIJByrkFEb2jUYR8l5J7G6CdEM', rating: 1, displayName: 'Discard this content' },
        { id: 'ChIJByrkFEb2jUYR8l5J7G6CdEM' }, { id: '../invalid' }, { id: 'ChIJKVjmwFkKkkYRMuRi85M4Sts' }
      ] }) };
    }
  });
  assert.equal(calls, 1); assert.equal(result.candidates.length, 2);
  assert.deepEqual(Object.keys(result.candidates[0]).sort(), ['mappingVerified', 'placeId']);
  assert.equal(result.candidates.every(item => item.mappingVerified === false), true);
  assert.equal(JSON.stringify(result).includes('not-a-real-server-key'), false);
});
test('quota denial terminates once and never exposes the upstream body or key', async () => {
  let calls = 0;
  await assert.rejects(searchPlaceIds(company, 'Espoo', {
    apiKey: 'sensitive-test-key', fetcher: async () => { calls++; return { ok: false, status: 429, json: () => { throw new Error('must not inspect'); } }; }
  }), /^Error: Google ID search failed \(HTTP 429\)$/);
  assert.equal(calls, 1);
});
