'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../compare-engine.js');
const date = '2026-12-09';
const supported = ['legalName', 'businessId', 'revenueEur', 'operatingProfitEur', 'operatingMarginPercent', 'foundedYear', 'registeredAt', 'fiscalPeriodEnd'];
function company(changes = {}) {
  return { financials: {
    legalName: 'Testiyhtiö Oy', businessId: '1234567-1', scope: 'legal_entity',
    fiscalYear: 2025, fiscalPeriodEnd: '2025-12-31', fiscalPeriodMonths: 12,
    revenueEur: 2000000, operatingProfitEur: 100000, operatingMarginPercent: 5,
    foundedYear: 2011, foundingBasis: 'Yritystietolähteen perustamisvuosi.',
    checkedAt: date, sources: [{ url: 'https://example.com/yritys', label: 'Lähde', supports: supported }],
    ...changes
  } };
}
const facts = changes => engine.businessFacts(company(changes), date);

test('turnover classes have exact lower-inclusive boundaries and zero is not missing', () => {
  for (const [amount, level] of [[0, 1], [999999, 1], [1000000, 2], [9999999, 2], [10000000, 3]]) {
    assert.equal(facts({ revenueEur: amount }).size.level, level);
  }
  assert.equal(facts({ revenueEur: null }).size.level, 0);
  assert.equal(facts({ revenueEur: -1 }).size.level, 0);
});

test('profitability distinguishes losses, exact zero, ordinary profit, and above ten percent', () => {
  for (const [margin, profit, label, level] of [[-1, -20000, 'Tappiollinen', 1], [0, 0, 'Nollatulos', 2], [0.1, 2000, 'Kannattava', 2], [10, 200000, 'Kannattava', 2], [10.01, 200200, 'Todella kannattava', 3]]) {
    const f = facts({ operatingMarginPercent: margin, operatingProfitEur: profit });
    assert.equal(f.profitability.label, label);
    assert.equal(f.profitability.level, level);
  }
  assert.equal(facts({ operatingMarginPercent: 0, operatingProfitEur: -1 }).profitability.label, 'Tappiollinen');
});

test('consistent margins are calculated from source-backed operating profit and positive turnover', () => {
  const f = facts({ revenueEur: 324165, operatingProfitEur: 7443, operatingMarginPercent: null });
  assert.equal(f.profitability.marginPercent, 2.3);
  assert.equal(f.financials.marginCalculated, true);
  const differing = facts({ revenueEur: 11373000, operatingProfitEur: 1411000, operatingMarginPercent: 12.3 });
  assert.equal(differing.profitability.marginPercent, 12.41);
  assert.equal(differing.financials.reportedOperatingMarginPercent, 12.3);
  assert.equal(facts({ revenueEur: 0, operatingProfitEur: 200, operatingMarginPercent: null }).profitability.level, 0);
  assert.equal(facts({ operatingProfitEur: null, operatingMarginPercent: null }).profitability.level, 0);
});

test('figures need a legal-entity match, attribution, and a real check date', () => {
  for (const change of [{ sources: [] }, { businessId: '' }, { legalName: '' }, { checkedAt: null }, { checkedAt: '2026-12-10' }, { checkedAt: '2026-02-31' }]) {
    const f = facts(change);
    assert.equal(f.size.level, 0);
    assert.equal(f.profitability.level, 0);
    assert.equal(f.foundedYear, null);
  }
  const f = facts({ sources: [{ url: 'javascript:alert(1)', supports: supported }] });
  assert.equal(f.size.level, 0);
  assert.deepEqual(f.financials.sources, []);
});

test('network, group, and unidentified franchise operator figures do not become local-company badges', () => {
  for (const change of [{ scope: 'network' }, { scope: 'group' }, { cardScopeAppropriate: false }]) {
    const f = facts(change);
    assert.equal(f.size.level, 0);
    assert.equal(f.profitability.level, 0);
    assert.equal(f.foundedYear, null);
    assert.equal(f.financials.revenueEur, 2000000);
  }
});

test('nonannual and unknown period length cannot produce annual turnover classes', () => {
  for (const months of [11, 18, null]) {
    const f = facts({ fiscalPeriodMonths: months });
    assert.equal(f.size.level, 0);
    assert.equal(f.profitability.level, 2);
  }
  assert.match(facts({ fiscalPeriodMonths: 11 }).periodLabel, /11 kk/);
});

test('future and stale accounting figures cannot look current, but the founding date remains useful', () => {
  for (const change of [{ fiscalYear: 2027, fiscalPeriodEnd: '2027-12-31' }, { fiscalYear: 2023, fiscalPeriodEnd: '2023-12-31' }]) {
    const f = facts(change);
    assert.equal(f.size.level, 0);
    assert.equal(f.profitability.level, 0);
    assert.equal(f.foundedYear, 2011);
  }
});

test('registration is labelled separately and an unverifiable founding year stays unknown', () => {
  const f = facts({ foundedYear: null, registeredAt: '2021-08-31' });
  assert.equal(f.foundedYear, 2021);
  assert.equal(f.foundingLabel, 'Rekisteröity');
  assert.equal(f.ageYears, 5);
  assert.equal(facts({ foundedYear: 2027 }).foundedYear, null);
  assert.equal(facts({ foundedYear: '2011' }).foundedYear, null);
});

test('one unrelated source cannot certify all financial and founding fields', () => {
  const f = facts({ sources: [{ url: 'https://example.com/yhtiot', supports: ['legalName', 'businessId', 'registeredAt'] }], registeredAt: '2021-08-31' });
  assert.equal(f.size.level, 0);
  assert.equal(f.profitability.level, 0);
  assert.equal(f.foundedYear, 2021);
  assert.equal(f.foundingLabel, 'Rekisteröity');
});

test('month-precision accounting dates keep their precision and reject inconsistent periods', () => {
  const f = facts({ fiscalPeriodEnd: '2025-12' });
  assert.equal(f.periodLabel, '12/2025');
  assert.equal(f.financials.fiscalPeriodEnd, '2025-12');
  assert.equal(f.size.level, 2);
  assert.equal(facts({ fiscalYear: 2024, fiscalPeriodEnd: '2025-12' }).size.level, 0);
});
