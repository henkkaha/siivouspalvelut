const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const api = require('../integrations/google-ratings.js');

const companyId = 'ametro';
const profile = {
  placeId: 'ChIJByrkFEb2jUYR8l5J7G6CdEM', mappingVerified: true,
  locationLabel: 'Ametro Oy · Espoo', scopeCities: ['Espoo'],
  verificationSourceUrl: 'https://www.ametro.fi/', verifiedAt: '2026-12-09'
};
function config(overrides = {}) {
  return { enabled: true, browserApiKey: 'browser-key-for-test-only', allowedOrigins: ['https://henkkaha.github.io'], profiles: { ametro: { ...profile } }, ...overrides };
}
class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.attributes = {}; this.listeners = new Map(); this.isConnected = true; this.classList = { add() {} }; }
  setAttribute(name, value) { this.attributes[name] = value; }
  appendChild(child) { this.children.push(child); return child; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  contains(child) { return this.children.includes(child); }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  removeEventListener(name) { this.listeners.delete(name); }
  dispatch(name) { const fn = this.listeners.get(name); if (fn) fn(); }
}
function environment() {
  const timers = new Map(); let serial = 0; let loads = 0;
  const document = { createElement: tag => new Element(tag) };
  const window = {
    location: { origin: 'https://henkkaha.github.io', href: 'https://henkkaha.github.io/siivouspalvelut/' },
    setTimeout(fn) { timers.set(++serial, fn); return serial; }, clearTimeout(id) { timers.delete(id); }
  };
  return { document, window, timers, get loads() { return loads; }, loadLibrary: () => { loads++; }, container: new Element('div') };
}
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('checked-in configuration is disabled and contains no API key or Google review values', () => {
  const c = JSON.parse(readFileSync(new URL('../integrations/google-ratings.config.json', 'file://' + __filename), 'utf8'));
  assert.equal(c.enabled, false); assert.equal(c.browserApiKey, '');
  assert.equal(Object.keys(c.profiles).length, 9);
  for (const p of Object.values(c.profiles)) {
    assert.equal('rating' in p, false); assert.equal('reviewCount' in p, false);
    assert.equal('reviews' in p, false);
  }
  assert.equal(c.profiles.ametro.mappingVerified, true);
  assert.equal(Object.values(c.profiles).filter(p => p.mappingVerified).length, 1);
});

test('no external request is made while disabled, keyless, unmapped, or wrong-origin', async () => {
  for (const [c, id, expected] of [
    [config({ enabled: false }), companyId, 'disabled'],
    [config({ browserApiKey: '' }), companyId, 'missing_key'],
    [config({ profiles: { ametro: { ...profile, mappingVerified: false } } }), companyId, 'unverified_place'],
    [config(), 'not-in-directory', 'unknown_company'],
    [config({ allowedOrigins: ['https://example.com'] }), companyId, 'origin_not_allowed']
  ]) {
    const env = environment();
    const result = await api.create(c, env).mount(env.container, id);
    assert.equal(result.status, expected); assert.equal(env.loads, 0);
    assert.equal(env.container.children[0].attributes.role, 'status');
  }
});

test('unknown or invalid place IDs never pass the readiness gate', () => {
  const c = config({ profiles: { ametro: { ...profile, placeId: '../other' } } });
  assert.equal(api.resolveStatus(c, companyId, 'https://henkkaha.github.io').status, 'invalid_config');
  assert.equal(api.resolveStatus(config(), '__proto__', 'https://henkkaha.github.io').status, 'unknown_company');
});

test('a different selected city is disclosed as this branch, not an area aggregate', async () => {
  const env = environment(); const controller = api.create(config(), env);
  const pending = controller.mount(env.container, companyId, { city: 'Helsinki' });
  await nextTurn();
  assert.match(env.container.children[0].textContent, /Espoo · tämän toimipisteen arviot/);
  env.container.children[1].dispatch('gmp-load');
  assert.equal((await pending).scopeMismatch, true);
});

test('successful rendering keeps Google rating and attribution together and never returns raw ratings', async () => {
  const env = environment(); const controller = api.create(config(), env);
  const pending = controller.mount(env.container, companyId);
  const duplicate = controller.mount(env.container, companyId);
  assert.equal(duplicate, pending);
  await nextTurn();
  const widget = env.container.children[1];
  assert.equal(widget.tagName, 'gmp-place-details-compact');
  assert.deepEqual(widget.children.map(child => child.tagName), ['gmp-place-details-place-request', 'gmp-place-rating', 'gmp-place-attribution']);
  assert.equal(widget.children[0].attributes.place, profile.placeId);
  widget.dispatch('gmp-load');
  const result = await pending;
  assert.equal(result.status, 'loaded');
  assert.equal('rating' in result, false); assert.equal('reviewCount' in result, false);
  assert.equal(env.loads, 1); assert.equal(env.timers.size, 0);
  assert.equal(env.container.attributes['aria-busy'], 'false');
  assert.equal(controller.mount(env.container, companyId), pending);
});

test('upstream widget failure is visible, does not create a zero score, and does not retry', async () => {
  const env = environment(); const pending = api.create(config(), env).mount(env.container, companyId);
  await nextTurn(); env.container.children[1].dispatch('gmp-error');
  assert.equal((await pending).status, 'error');
  assert.equal(env.loads, 1); assert.equal(env.timers.size, 0);
  assert.match(env.container.children[0].textContent, /eivät latautuneet/);
});

test('slow widgets time out without infinite polling or fabricated fallback numbers', async () => {
  const env = environment(); const pending = api.create(config(), env).mount(env.container, companyId);
  await nextTurn(); [...env.timers.values()][0]();
  assert.equal((await pending).status, 'timeout');
  assert.equal(env.loads, 1); assert.equal(env.timers.size, 0);
});

test('closed containers cancel before making a place request', async () => {
  const env = environment(); env.container.isConnected = false;
  const result = await api.create(config(), env).mount(env.container, companyId);
  assert.equal(result.status, 'cancelled');
  assert.equal(env.container.children.some(child => child.tagName === 'gmp-place-details-compact'), false);
});

test('configuration fetch is same-origin and does not cache credentials', async () => {
  const env = environment(); let calls = 0;
  env.fetch = async (url, options) => {
    calls++; assert.equal(url, 'https://henkkaha.github.io/siivouspalvelut/integrations/google-ratings.config.json');
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => config({ enabled: false }) };
  };
  const controller = await api.load(undefined, env);
  assert.equal(controller.status(companyId).status, 'disabled');
  assert.equal(calls, 1); assert.equal(env.loads, 0);
  await assert.rejects(api.load('https://unrelated.example/settings.json', env), /same-origin/);
  assert.equal(calls, 1);
});
