'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../compare-engine.js');
const root = path.join(__dirname, '..');
const companies = JSON.parse(fs.readFileSync(path.join(root, 'data/companies.json'), 'utf8'));
const find = id => companies.find(company => company.id === id);
const filters = changes => ({ service: 'kotisiivous', city: 'Espoo', kind: 'recurring', frequency: 'biweekly', asOf: '2026-12-09', ...changes });
const clone = value => JSON.parse(JSON.stringify(value));

function fixture(changes = {}) {
  return {
    id: 'fixture', name: 'Testiyritys', services: ['kotisiivous'], areas: ['Espoo'],
    prices: [{
      service: 'kotisiivous', kind: 'recurring', frequency: 'any', areaScope: ['Espoo'],
      amount: 50, unit: 'hour', maxAmount: null, vatIncluded: true, isFrom: false,
      confidence: 'confirmed', checkedAt: '2026-12-09', minimumHours: 3, visitFee: 0,
      sourceUrl: 'https://example.com/hinnasto', ...changes
    }]
  };
}

test('Espoo biweekly benchmark contains exactly the four matching advertised gross rates', () => {
  const b = engine.benchmark(companies, filters());
  assert.equal(b.eligible, true);
  assert.equal(b.n, 4);
  assert.equal(b.median, 55.5);
  assert.equal(b.min, 50.5);
  assert.equal(b.max, 56.9);
  assert.equal(b.hasStartingPrices, true);
  assert.deepEqual(b.offers.map(offer => offer.companyId), ['ametro', 'helgi-palvelut', 'lempi-kodinhoito', 'freska']);
});

test('city matching is exact after normalization; a typed prefix is not a regional market', () => {
  assert.equal(engine.getOffer(find('ametro'), filters({ city: '  ESPOO ' })).amount, 50.5);
  for (const city of ['E', 'Esp', 'Unknown City']) {
    assert.equal(engine.getOffer(find('ametro'), filters({ city })), null);
    assert.equal(engine.benchmark(companies, filters({ city })).eligible, false);
  }
  const b = engine.benchmark(companies, filters({ city: '' }));
  assert.equal(b.eligible, false);
  assert.equal(b.median, null);
});

test('offer city scope is respected even when the company also serves another city', () => {
  const company = fixture();
  company.areas.push('Helsinki');
  assert.equal(engine.getOffer(company, filters({ city: 'Helsinki' })), null);
});

test('frequency selects the correct Freska tier and does not apply Koti Puhtaaksi monthly example biweekly', () => {
  assert.equal(engine.getOffer(find('freska'), filters({ frequency: 'weekly' })).amount, 51.9);
  assert.equal(engine.getOffer(find('freska'), filters({ frequency: 'biweekly' })).amount, 56.9);
  assert.equal(engine.getOffer(find('freska'), filters({ frequency: 'monthly' })).amount, 59.9);
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters()), null);
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters({ frequency: 'monthly' })).amount, 69.8);
});

test('monthly packages, unknown VAT and business VAT-exclusive rates never enter consumer hourly benchmark', () => {
  assert.equal(engine.getOffer(find('kotirinki'), filters()).comparable, false);
  assert.equal(engine.getOffer(find('kotova'), filters()).comparable, false);
  const business = engine.getOffer(find('helgi-palvelut'), filters({ service: 'toimistosiivous' }));
  assert.equal(business.amount, 45);
  assert.equal(business.vatIncluded, false);
  assert.equal(business.comparable, false);
});

test('one company is one observation and less than three observations does not produce a market figure', () => {
  const duplicates = companies.concat(clone(companies));
  assert.equal(engine.benchmark(duplicates, filters()).n, 4);
  const b = engine.benchmark([find('ametro'), find('helgi-palvelut')], filters());
  assert.equal(b.n, 2);
  assert.equal(b.eligible, false);
  assert.equal(b.median, null);
  assert.equal(b.min, null);
  assert.equal(b.max, null);
});

test('known zero visit fee differs from unknown fee or unknown minimum duration', () => {
  assert.equal(engine.getOffer(fixture({ visitFee: 0 }), filters()).threeHourTotal, 150);
  assert.equal(engine.getOffer(fixture({ visitFee: null }), filters()).threeHourTotal, null);
  assert.equal(engine.getOffer(fixture({ minimumHours: null }), filters()).threeHourTotal, null);
  assert.equal(engine.getOffer(fixture({ isFrom: true }), filters()).threeHourTotal, null);
  assert.equal(engine.getOffer(fixture({ minimumHours: 4, visitFee: 10 }), filters()).threeHourTotal, 210);
});

test('a range cannot become a precise three-hour total', () => {
  const offer = engine.getOffer(fixture({ maxAmount: 60 }), filters());
  assert.equal(offer.comparable, false);
  assert.equal(offer.threeHourTotal, null);
});

test('Freska seasonal surcharge applies only inside published service dates', () => {
  const f = filters({ kind: 'oneoff' });
  assert.equal(engine.getOffer(find('freska'), { ...f, asOf: '2026-12-06' }).amount, 69.9);
  assert.equal(engine.getOffer(find('freska'), { ...f, asOf: '2026-12-07' }).amount, 74.9);
  assert.equal(engine.getOffer(find('freska'), { ...f, asOf: '2026-12-27' }).amount, 74.9);
  assert.equal(engine.getOffer(find('freska'), { ...f, asOf: '2026-12-28' }).amount, 69.9);
});

test('a confirmed Helsinki seasonal surcharge does not silently apply to Espoo or Tampere suburbs', () => {
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters({ kind: 'oneoff', city: 'Helsinki' })).amount, 79);
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters({ kind: 'oneoff', city: 'Espoo' })).amount, 74);
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters({ kind: 'oneoff', city: 'Tampere' })).amount, 75);
  assert.equal(engine.getOffer(find('koti-puhtaaksi'), filters({ kind: 'oneoff', city: 'Pirkkala' })).amount, 70);
});

test('expired or not-yet-active offers are not selected', () => {
  assert.equal(engine.getOffer(fixture({ validUntil: '2026-12-08' }), filters()), null);
  assert.equal(engine.getOffer(fixture({ validFrom: '2026-12-10' }), filters()), null);
});

test('stale and impossible source dates cannot count as a current verified price', () => {
  assert.equal(engine.getOffer(fixture({ checkedAt: '2025-01-01' }), filters()).comparable, false);
  assert.equal(engine.getOffer(fixture({ checkedAt: null }), filters()).comparable, false);
  assert.equal(engine.getOffer(fixture({ checkedAt: '2026-13-40' }), filters()).comparable, false);
});

test('unverified local-search snapshots do not masquerade as Google rating numbers', () => {
  const g = { rating: 4.9, reviewCount: 123, provenance: 'google_places_lookup', sourceUrl: 'https://example.com/', googleMapsUrl: 'https://maps.google.com/', checkedAt: '2026-12-09', scopeCities: ['Espoo'] };
  const result = engine.reputation({ google: g }, 'Espoo');
  assert.equal(result.rating, null);
  assert.equal(result.reviewCount, null);
  assert.equal(result.localMatch, true);
});

test('company-reported Google data retains explicit provenance and branch scope', () => {
  const g = { rating: 4.7, reviewCount: 287, provenance: 'company_reported', sourceUrl: 'https://www.ametro.fi/', googleMapsUrl: 'https://search.google.com/local/reviews?placeid=example', checkedAt: '2026-12-09', scopeCities: ['Espoo'], locationLabel: 'Espoon toimipiste' };
  const result = engine.reputation({ google: g }, 'Helsinki');
  assert.equal(result.rating, 4.7);
  assert.equal(result.reviewCount, 287);
  assert.match(result.label, /Yrityksen ilmoittama/);
  assert.equal(result.localMatch, false);
  assert.equal(result.locationLabel, 'Espoon toimipiste');
});

test('a numeric reputation needs an attributable safe source and check date', () => {
  const base = { rating: 4.7, reviewCount: 287, provenance: 'company_reported', sourceUrl: 'https://www.ametro.fi/', checkedAt: '2026-12-09' };
  assert.equal(engine.reputation({ google: { ...base, sourceUrl: '' } }, 'Espoo').rating, null);
  assert.equal(engine.reputation({ google: { ...base, sourceUrl: 'javascript:alert(1)' } }, 'Espoo').rating, null);
  assert.equal(engine.reputation({ google: { ...base, checkedAt: null } }, 'Espoo').rating, null);
});

test('transparency scores distinct source-backed dimensions, handles partial and not applicable', () => {
  const evidence = engine.criteria.map(([key]) => ({ key, status: 'yes', sourceUrl: 'https://example.com/evidence' }));
  evidence[0].status = 'not_applicable';
  evidence[1].status = 'partial';
  evidence[2].status = 'not_found';
  const result = engine.transparency({ evidence: evidence.concat(evidence) });
  assert.equal(result.available, true);
  assert.equal(result.max, 6);
  assert.equal(result.score, 4.5);
  assert.equal(result.percent, 75);
  assert.equal(result.items.length, 7);
});

test('missing transparency research is unknown, not a zero quality rating; unsupported assertions score no points', () => {
  assert.equal(engine.transparency({}).available, false);
  assert.equal(engine.transparency({}).percent, null);
  const score = engine.transparency({ evidence: [{ key: 'price_public', status: 'yes', sourceUrl: 'javascript:alert(1)' }] });
  assert.equal(score.score, 0);
  assert.equal(score.items[0].sourceUrl, '');
});

test('price position describes price only and cannot classify an excluded offer', () => {
  const b = engine.benchmark(companies, filters());
  const position = engine.value(find('ametro'), b, engine.getOffer(find('ametro'), filters()));
  assert.equal(position.deltaPercent, -9);
  assert.match(position.label, /Tuntihinta 9 % alle mediaanin/);
  assert.equal(engine.value(find('kotova'), b, engine.getOffer(find('kotova'), filters())), null);
});
