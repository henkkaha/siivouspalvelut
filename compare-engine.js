(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SiivousCompare = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var criteria = [
    ['price_public', 'Hinnan määräytyminen'],
    ['scope_clear', 'Palvelun sisältö'],
    ['extras_clear', 'Lisäkulut ja välineet'],
    ['terms_public', 'Tilaus- ja peruutusehdot'],
    ['identity_clear', 'Yrityksen tunnistetiedot'],
    ['contact_clear', 'Yhteydenottotavat'],
    ['guarantee_public', 'Laatulupaus ja reklamaatio']
  ];
  var MAX_PRICE_AGE_DAYS = 120;

  function normalise(value) {
    return String(value || '').trim().toLocaleLowerCase('fi').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function positive(value) { return typeof value === 'number' && Number.isFinite(value) && value > 0; }
  function nonnegative(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0; }
  function round(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }
  function today() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' }); }
  function isISODate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    var ms = Date.parse(value + 'T12:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
  }
  function safeURL(value) {
    try { var u = new URL(String(value)); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; }
    catch (error) { return ''; }
  }
  function options(input) {
    var f = Object.assign({ service: 'kotisiivous', city: '', kind: 'recurring', frequency: 'biweekly' }, input || {});
    if (f.service === 'ikkunanpesu' || f.service === 'muuttosiivous') f.kind = 'oneoff';
    f.asOf = isISODate(f.asOf) ? f.asOf : today();
    return f;
  }
  function ageInDays(date, asOf) {
    if (!isISODate(date) || !isISODate(asOf)) return Infinity;
    var days = (Date.parse(asOf + 'T12:00:00Z') - Date.parse(date + 'T12:00:00Z')) / 86400000;
    return days < 0 ? Infinity : days;
  }
  function serves(company, f) {
    return (!f.service || (company.services || []).includes(f.service)) &&
      (!f.city || (company.areas || []).some(function (a) { return normalise(a) === normalise(f.city); }));
  }
  function active(p, f) {
    return (!p.validFrom || f.asOf >= p.validFrom) && (!p.validUntil || f.asOf <= p.validUntil);
  }
  function matches(p, f) {
    return p && p.service === f.service && p.kind === f.kind && active(p, f) &&
      (f.kind !== 'recurring' || p.frequency === 'any' || p.frequency === f.frequency) &&
      (!f.city || (p.areaScope || []).some(function (a) { return normalise(a) === normalise(f.city); }));
  }
  function prepareOffer(p, f) {
    var out = Object.assign({}, p);
    out.sourceUrl = safeURL(p.sourceUrl);
    out.baseAmount = positive(p.amount) ? p.amount : null;
    out.amount = out.baseAmount;
    out.seasonalActive = false;
    var seasonal = p.seasonalAdjustment;
    var seasonalCities = seasonal && (seasonal.confirmedCities || seasonal.areaScope);
    if (seasonal && out.amount && f.asOf >= (seasonal.startsOn || seasonal.validFrom || '9999') &&
        f.asOf <= (seasonal.endsOn || seasonal.validUntil || '') &&
        (!seasonalCities || Boolean(f.city && seasonalCities.some(function (a) { return normalise(a) === normalise(f.city); })))) {
      if (positive(seasonal.hourlySurcharge)) {
        out.amount = round(out.amount + seasonal.hourlySurcharge);
        if (positive(out.maxAmount)) out.maxAmount = round(out.maxAmount + seasonal.hourlySurcharge);
        out.seasonalActive = true;
      }
    }
    out.stale = ageInDays(out.checkedAt, f.asOf) > MAX_PRICE_AGE_DAYS;
    out.comparisonReason = '';
    if (!f.city) out.comparisonReason = 'Valitse kaupunki alueellista vertailua varten.';
    else if (!positive(out.amount) || out.unit !== 'hour') out.comparisonReason = 'Tuntihintaa ei ole julkaistu samalle palvelulle.';
    else if (out.benchmarkExcludedReason) out.comparisonReason = out.benchmarkExcludedReason;
    else if (out.vatIncluded !== true) out.comparisonReason = out.vatIncluded === false ? 'Veroton yrityshinta pidetään erillään kuluttajahinnoista.' : 'Arvonlisäveron sisältyminen on varmistamatta.';
    else if (out.confidence !== 'confirmed') out.comparisonReason = 'Hinnan ehdot on vahvistettava ennen vertailua.';
    else if (out.stale) out.comparisonReason = 'Hinnaston tarkistuksesta on yli 120 päivää.';
    else if (!out.sourceUrl) out.comparisonReason = 'Hinnan alkuperäinen lähde puuttuu.';
    else if (positive(out.maxAmount) && out.maxAmount !== out.amount) out.comparisonReason = 'Hintahaarukasta ei päätellä yhtä vertailuhintaa.';
    out.comparable = !out.comparisonReason;
    out.threeHourLabour = out.unit === 'hour' && positive(out.amount) ? round(out.amount * Math.max(3, out.minimumHours || 3)) : null;
    out.threeHourTotal = out.comparable && out.threeHourLabour !== null && out.vatIncluded === true && out.confidence === 'confirmed' &&
      nonnegative(out.visitFee) && nonnegative(out.minimumHours) && !out.isFrom && !out.benchmarkExcludedReason ? round(out.threeHourLabour + out.visitFee) : null;
    out.threeHourNote = 'Laskenta 3 henkilötyötunnille tai minimiveloitukselle. Valinnaiset välineet ja erikseen sovittavat työt eivät sisälly.';
    return out;
  }
  function getOffer(company, input) {
    var f = options(input);
    if (!company || !serves(company, f)) return null;
    var candidates = (company.prices || []).filter(function (p) { return matches(p, f); });
    if (!candidates.length) return null;
    candidates.sort(function (a, b) {
      if (positive(a.amount) !== positive(b.amount)) return positive(a.amount) ? -1 : 1;
      if ((a.frequency === f.frequency) !== (b.frequency === f.frequency)) return a.frequency === f.frequency ? -1 : 1;
      if ((a.confidence === 'confirmed') !== (b.confidence === 'confirmed')) return a.confidence === 'confirmed' ? -1 : 1;
      return (a.amount || Infinity) - (b.amount || Infinity);
    });
    var out = prepareOffer(candidates[0], f);
    if (!f.city) {
      var amounts = candidates.filter(function (p) { return p.unit === out.unit && positive(p.amount); }).map(function (p) { return prepareOffer(p, f).amount; });
      if (amounts.length && Math.max.apply(null, amounts) > out.amount) {
        out.maxAmount = Math.max.apply(null, amounts);
        out.locationUnspecified = true;
        out.threeHourTotal = null;
      }
    }
    return out;
  }
  function benchmark(companies, input) {
    var f = options(input);
    var seen = new Set();
    var available = (companies || []).filter(function (company) {
      if (!company || seen.has(company.id) || !serves(company, f)) return false;
      seen.add(company.id); return true;
    });
    var offers = available.map(function (company) {
      var p = getOffer(company, f);
      return p && p.comparable ? { companyId: company.id, name: company.name, amount: p.amount, isFrom: Boolean(p.isFrom), sourceUrl: p.sourceUrl, checkedAt: p.checkedAt, feeNote: p.feeNote || '', frequency: p.frequency } : null;
    }).filter(Boolean).sort(function (a, b) { return a.amount - b.amount; });
    var eligible = Boolean(f.city && f.service && offers.length >= 3);
    var middle = Math.floor(offers.length / 2);
    return {
      eligible: eligible, n: offers.length, label: 'Vertailun tuntihinnat', unit: 'hour',
      median: eligible ? round(offers.length % 2 ? offers[middle].amount : (offers[middle - 1].amount + offers[middle].amount) / 2) : null,
      min: eligible ? offers[0].amount : null, max: eligible ? offers[offers.length - 1].amount : null,
      offers: offers, excludedCount: available.length - offers.length,
      hasStartingPrices: offers.some(function (p) { return p.isFrom; }),
      reason: !f.city ? 'Valitse kaupunki, niin vertaamme alueen julkisia hinnastoja.' : !eligible ? 'Samaan palveluun tarvitaan vähintään kolme vertailukelpoista hinnastoa.' : '',
      basis: 'Sama kaupunki, palvelu ja siivoustiheys. Sisältää ALV:n. Ennen kotitalousvähennystä; käynti-, matka- ja välinelisät erikseen. Otos ei kuvaa koko alueen markkinaa.'
    };
  }
  function transparency(company) {
    var evidence = company && Array.isArray(company.evidence) ? company.evidence : [];
    var items = criteria.map(function (criterion) {
      var item = evidence.find(function (e) { return e.key === criterion[0]; });
      return Object.assign({ key: criterion[0], status: 'not_checked', note: '', sourceUrl: '' }, item || {}, { label: criterion[1], sourceUrl: safeURL(item && item.sourceUrl) });
    });
    var max = items.filter(function (i) { return i.status !== 'not_applicable'; }).length;
    var score = items.reduce(function (sum, i) { return sum + (i.status === 'yes' && i.sourceUrl ? 1 : i.status === 'partial' && i.sourceUrl ? 0.5 : 0); }, 0);
    return { available: evidence.length > 0, score: score, max: max, percent: max && evidence.length ? Math.round(score / max * 100) : null, items: items,
      description: 'Mittaa julkisilta sivuilta löytyvien tietojen avoimuutta. Ei arvio siivoustyön laadusta. Kyllä 1 piste, osittain 0,5, ei löydetty 0; ei sovellettava pois nimittäjästä.' };
  }
  function reputation(company, city) {
    var g = company && company.google;
    if (!g) return null;
    var permitted = ['google_direct', 'company_reported'];
    var numeric = permitted.includes(g.provenance) && Boolean(safeURL(g.sourceUrl)) && isISODate(g.checkedAt) &&
      positive(g.rating) && g.rating <= 5 && Number.isInteger(g.reviewCount) && g.reviewCount > 0;
    return Object.assign({}, g, { rating: numeric ? g.rating : null, reviewCount: numeric ? g.reviewCount : null,
      sourceUrl: safeURL(g.sourceUrl), googleMapsUrl: safeURL(g.googleMapsUrl),
      localMatch: Boolean(city && (g.scopeCities || []).some(function (a) { return normalise(a) === normalise(city); })),
      limitedSample: numeric && g.reviewCount < 20,
      label: g.provenance === 'company_reported' ? 'Yrityksen ilmoittama Google-arvio' : numeric ? 'Google Maps' : 'Google-arviot',
      warning: 'Toimipisteen ulkoinen arvio. Arvioijien asiakkuutta ei ole varmennettu tässä palvelussa. Ketjun eri toimipisteillä voi olla eri arvioita.' });
  }
  function value(company, b, p) {
    if (!b || !b.eligible || !p || !p.comparable || !positive(b.median) || !positive(p.amount)) return null;
    var difference = Math.round((p.amount / b.median - 1) * 100);
    return { ratio: p.amount / b.median, deltaPercent: difference, kind: difference < -5 ? 'lower' : difference > 5 ? 'higher' : 'typical',
      label: difference === 0 ? 'Tuntihinta vertailun mediaanissa' : 'Tuntihinta ' + Math.abs(difference) + ' % ' + (difference < 0 ? 'alle' : 'yli') + ' mediaanin' };
  }
  function businessFacts(company, referenceDate) {
    var asOf = isISODate(referenceDate) ? referenceDate : today();
    var year = Number(asOf.slice(0, 4));
    var input = company && company.financials || {};
    var sources = (Array.isArray(input.sources) ? input.sources : []).map(function (source) {
      return Object.assign({}, source, { url: safeURL(source.url), supports: Array.isArray(source.supports) ? source.supports : [] });
    }).filter(function (source) { return source.url; });
    function supports(key) { return sources.some(function (source) { return source.supports.includes(key); }); }
    function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
    var checked = isISODate(input.checkedAt) && input.checkedAt <= asOf;
    var identity = Boolean(input.legalName && /^\d{7}-\d$/.test(input.businessId || '') && supports('legalName') && supports('businessId'));
    var appropriate = input.scope === 'legal_entity' && input.cardScopeAppropriate !== false;
    var fiscalYear = Number.isInteger(input.fiscalYear) && input.fiscalYear >= 1900 && input.fiscalYear <= year ? input.fiscalYear : null;
    var monthPrecision = /^\d{4}-(0[1-9]|1[0-2])$/.test(input.fiscalPeriodEnd || '');
    var periodEnd = isISODate(input.fiscalPeriodEnd) || monthPrecision ? input.fiscalPeriodEnd : '';
    var periodMonths = positive(input.fiscalPeriodMonths) ? input.fiscalPeriodMonths : null;
    var futurePeriod = Boolean(periodEnd && periodEnd > (monthPrecision ? asOf.slice(0, 7) : asOf));
    var monthAge = periodEnd ? (year - Number(periodEnd.slice(0, 4))) * 12 + Number(asOf.slice(5, 7)) - Number(periodEnd.slice(5, 7)) : null;
    var stale = monthAge !== null ? monthAge > 24 : Boolean(fiscalYear && fiscalYear < year - 2);
    var periodSupported = supports('fiscalPeriodEnd') || supports('fiscalYear');
    var periodConsistent = !periodEnd || Number(periodEnd.slice(0, 4)) === fiscalYear;
    var financialReady = Boolean(checked && identity && appropriate && fiscalYear && periodSupported && periodConsistent && !futurePeriod && !stale);
    var revenue = finite(input.revenueEur) && input.revenueEur >= 0 && supports('revenueEur') ? input.revenueEur : null;
    var operatingProfit = finite(input.operatingProfitEur) && supports('operatingProfitEur') ? input.operatingProfitEur : null;
    var reportedMargin = finite(input.operatingMarginPercent) && supports('operatingMarginPercent') ? input.operatingMarginPercent : null;
    var margin = reportedMargin;
    var marginCalculated = false;
    if (positive(revenue) && operatingProfit !== null) {
      margin = round(operatingProfit / revenue * 100);
      marginCalculated = true;
    }
    var founding = Number.isInteger(input.foundedYear) && input.foundedYear >= 1600 && input.foundedYear <= year && supports('foundedYear') ? input.foundedYear : null;
    var registeredAt = isISODate(input.registeredAt) && input.registeredAt <= asOf && supports('registeredAt') ? input.registeredAt : null;
    var foundingLabel = input.foundingLabel === 'Rekisteröity' || input.foundingBasis === 'trade_register' || input.foundingBasis === 'registration' ? 'Rekisteröity' : 'Perustettu';
    if (founding === null && registeredAt) { founding = Number(registeredAt.slice(0, 4)); foundingLabel = 'Rekisteröity'; }
    if (!checked || !identity || !appropriate) founding = null;
    var size = { level: 0, label: '—', revenueEur: revenue, reason: '' };
    var profitability = { level: 0, label: '—', marginPercent: financialReady && positive(revenue) ? margin : null, reason: '' };
    if (financialReady && revenue !== null && periodMonths === 12) {
      size.level = revenue < 1000000 ? 1 : revenue < 10000000 ? 2 : 3;
      size.label = ['—', 'Pieni', 'Keskisuuri', 'Suuri'][size.level];
    } else if (!appropriate) size.reason = 'Tiedot eivät kuvaa yksilöityä paikallista palveluyhtiötä.';
    else if (stale) size.reason = 'Tilinpäätöstiedot ovat yli kaksi vuotta vanhoja.';
    else if (periodMonths !== 12 && revenue !== null) size.reason = 'Kokoluokka vaatii vahvistetun 12 kuukauden tilikauden.';
    else size.reason = 'Lähteistetty liikevaihto tai yhtiön kohdistus puuttuu.';
    if (profitability.marginPercent !== null) {
      var sign = margin === 0 && operatingProfit !== null ? Math.sign(operatingProfit) : Math.sign(margin);
      profitability.level = sign < 0 ? 1 : margin > 10 ? 3 : 2;
      profitability.label = sign < 0 ? 'Tappiollinen' : sign === 0 ? 'Nollatulos' : margin > 10 ? 'Todella kannattava' : 'Kannattava';
    } else profitability.reason = !appropriate ? 'Ketjun tai konsernin tulosta ei siirretä paikalliselle yritykselle.' : stale ? 'Tilinpäätöstiedot ovat yli kaksi vuotta vanhoja.' : 'Lähteistetty liiketulos tai vertailukelpoinen tilikausi puuttuu.';
    var scopeLabel = { legal_entity: 'Yhtiön tiedot', group: 'Konsernin tiedot', network: 'Ketjun tiedot' }[input.scope] || 'Yhtiö varmistamatta';
    if (input.cardScopeAppropriate === false) scopeLabel = 'Paikallinen yhtiö varmistettava';
    var periodLabel = periodEnd ? periodEnd.slice(5, 7) + '/' + periodEnd.slice(0, 4) : fiscalYear ? String(fiscalYear) : 'Tilikausi varmistamatta';
    if (periodMonths && periodMonths !== 12) periodLabel += ' · ' + periodMonths + ' kk';
    var notes = [];
    if (!size.level && size.reason) notes.push(size.reason);
    if (!profitability.level && profitability.reason && !notes.includes(profitability.reason)) notes.push(profitability.reason);
    if (input.periodLengthBasis === 'consecutive_reported_period_ends') notes.push('Tilikauden pituus on päätelty lähteen peräkkäisistä tilikausien päättymisajankohdista. Liikevaihtoa ei ole muunnettu vuositasolle.');
    if (marginCalculated) notes.push('Liikevoittomarginaali on laskettu julkaistuista liikevoitto- ja liikevaihtoluvuista.');
    if (input.amountPrecision === 'nearest_1000_eur') notes.push('Euromäärät ovat lähteen tuhansiin euroihin pyöristämiä.');
    return {
      size: size, profitability: profitability, foundedYear: founding,
      foundingLabel: foundingLabel, ageYears: founding === null ? null : year - founding,
      scopeLabel: scopeLabel, periodLabel: periodLabel, stale: stale, notes: notes,
      financials: Object.assign({}, input, { sources: sources, fiscalYear: fiscalYear, fiscalPeriodEnd: periodEnd || null,
        fiscalPeriodMonths: periodMonths, revenueEur: revenue, operatingProfitEur: operatingProfit,
        operatingMarginPercent: margin, reportedOperatingMarginPercent: reportedMargin, marginCalculated: marginCalculated, registeredAt: registeredAt }),
      methodology: {
        size: 'Palvelun oma liikevaihtoluokitus 12 kuukauden tilikaudesta: pieni alle 1 M€, keskisuuri 1–alle 10 M€, suuri vähintään 10 M€. Tämä ei ole virallinen pk-yritysluokitus.',
        profitability: 'Liiketulos suhteessa liikevaihtoon: tappiollinen alle 0 %, kannattava yli 0–10 %, todella kannattava yli 10 %. Tarkka nollatulos merkitään erikseen. Luokat eivät ole toimialan keskiarvoja. Liiketulos on ennen rahoituseriä ja veroja; se ei yksin kuvaa maksukykyä tai siivoustyön laatua.'
      }
    };
  }
  return { getOffer: getOffer, benchmark: benchmark, transparency: transparency, reputation: reputation, value: value, businessFacts: businessFacts, normalise: normalise, criteria: criteria, options: options };
}));
