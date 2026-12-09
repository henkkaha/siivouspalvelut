(function () {
  'use strict';

  var services = {
    kotisiivous: 'Kotisiivous',
    muuttosiivous: 'Muuttosiivous',
    ikkunanpesu: 'Ikkunanpesu',
    toimistosiivous: 'Toimistosiivous',
    taloyhtiosiivous: 'Taloyhtiösiivous'
  };
  var state = { companies: [], selected: new Set(), loaded: false, lastFocus: null, kind: 'recurring', cities: [], suggestions: [], activeCity: -1, benchmark: null, restored: false };
  var engine = window.SiivousCompare;
  var arrow = '<svg class="icon-arrow" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg>';
  var star = '<svg class="icon-star" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L2.2 7.7l5.4-.8Z"/></svg>';
  var evidenceLabels = {price_public:'Hinnasto',scope_clear:'Palvelun sisältö',extras_clear:'Lisäkulut',terms_public:'Sopimus- ja peruutusehdot',identity_clear:'Yrityksen tunnistetiedot',contact_clear:'Yhteystiedot',guarantee_public:'Palvelulupaus ja reklamaatio-ohje'};
  var el = {};
  var googleRatingsPromise = null;

  function googleRatings() {
    if (!window.SiivousGoogleRatings) return Promise.resolve(null);
    if (!googleRatingsPromise) googleRatingsPromise = window.SiivousGoogleRatings.load('integrations/google-ratings.config.json').catch(function () { return null; });
    return googleRatingsPromise;
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }
  function normalise(value) {
    return String(value || '').trim().toLocaleLowerCase('fi').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function safeURL(value) {
    try {
      var url = new URL(String(value));
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch (error) { return ''; }
  }
  function emailFor(company) {
    var email = String(company.email || '').trim();
    return /^[^\s@,;<>"\r\n]+@[^\s@,;<>"\r\n]+\.[^\s@,;<>"\r\n]+$/.test(email) ? email : '';
  }
  function phoneFor(company) {
    return String(company.phone || '').replace(/[^\d+]/g, '');
  }
  function sourceURL(company) { return safeURL(company.sourceUrl) || safeURL(company.website); }
  function dateLabel(date) {
    if (!date) return '';
    var parsed = new Date(String(date).slice(0, 10) + 'T12:00:00Z');
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('fi-FI');
  }
  function serviceLabel(key) { return services[key] || key; }
  function filters() { return { service: el.service.value, city: el.area.value.trim(), kind: state.kind, frequency: el.frequency.value }; }
  function offerFor(company) { return engine ? engine.getOffer(company, filters()) : null; }
  function money(number) { return Number(number).toLocaleString('fi-FI', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function hasPrice(company) { var offer = offerFor(company); return offer && typeof offer.amount === 'number' && Number.isFinite(offer.amount) && offer.amount > 0; }
  function offerLabel(offer) {
    if (!offer || typeof offer.amount !== 'number' || !Number.isFinite(offer.amount) || offer.amount <= 0) return 'Pyydä tarjous';
    if (offer.amountLabel) return offer.amountLabel;
    var range = typeof offer.maxAmount === 'number' && offer.maxAmount > offer.amount ? '–' + money(offer.maxAmount) : '';
    return (offer.isFrom && !range ? 'alk. ' : '') + money(offer.amount) + range + (offer.unit === 'hour' ? ' €/h' : offer.unit === 'visit' ? ' €/käynti' : ' €');
  }
  function priceLabel(company) { return offerLabel(offerFor(company)); }
  function frequencyLabel() { return {biweekly:'Joka toinen viikko',weekly:'Viikoittain',monthly:'Kerran kuussa'}[el.frequency.value] || 'Joka toinen viikko'; }
  function basisLabel() { return state.kind === 'recurring' ? 'Säännöllinen · ' + frequencyLabel().toLocaleLowerCase('fi') : 'Kertasiivous'; }
  function sourceLink(url, label, cssClass) { var href = safeURL(url); return href ? '<a class="' + (cssClass || 'source-link') + '" href="' + escapeHTML(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(label) + ' ' + arrow + '</a>' : escapeHTML(label); }
  function googleSearch(company) { return safeURL(company.google && company.google.googleMapsUrl) || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(company.name + ' ' + (el.area.value.trim() || company.areas[0] || 'Suomi')); }
  function reputationFor(company) { return engine ? engine.reputation(company, el.area.value.trim()) : null; }
  function reputationLabel(google) {
    if (!google) return 'Google-arviot';
    if (google.provenance === 'company_reported') return 'Yrityksen ilmoittama Google-arvio';
    if (google.provenance === 'google_direct') return 'Google Maps';
    return google.sourceLabel || 'Julkinen yritysarvio';
  }
  function reviewMarkup(company, detailed) {
    var g = reputationFor(company);
    if (!g || typeof g.rating !== 'number' || !Number.isFinite(g.rating) || g.provenance === 'unverified') return '<div class="review-unavailable">' + sourceLink(googleSearch(company), 'Katso Google-arviot', 'review-link') + '</div>' + (detailed && g && g.note ? '<p class="metric-detail">' + escapeHTML(g.note) + '</p>' : '');
    var count = typeof g.reviewCount === 'number' ? g.reviewCount.toLocaleString('fi-FI') + (g.reviewCountQualifier === 'more_than' ? '+' : '') + ' arviota' : 'arviomäärä ei vahvistettu';
    var location = g.locationLabel || '';
    var source = safeURL(g.sourceUrl) || googleSearch(company);
    var html = '<div class="review-value">' + star + '<strong>' + money(g.rating) + '</strong><span>/ 5</span><span class="review-count">' + escapeHTML(count) + '</span></div><p class="review-provenance">' + sourceLink(source, reputationLabel(g), 'review-source') + (location ? '<span>' + escapeHTML(location) + '</span>' : '') + '</p>';
    if (g.limitedSample) html += '<p class="metric-detail">Pieni arviomäärä: alle 20 arviota.</p>';
    if (detailed) {
      var scopeNote = g.scopeType === 'company_summary_unspecified' ? 'Yrityksen julkaisema koonti. Toimipisteitä tai arvioiden yhdistämistapaa ei ilmoitettu; luku ei ole paikallinen toimipistearvio.' : 'Arvosana koskee nimettyä profiilia. Se ei ole koko ketjun tai yksittäisen tulevan siivouksen arvosana.';
      html += '<p class="metric-detail">Tarkistettu ' + escapeHTML(dateLabel(g.checkedAt)) + '. ' + escapeHTML(scopeNote) + '</p>';
      if (g.note) html += '<p class="metric-detail">' + escapeHTML(g.note) + '</p>';
    }
    return html;
  }
  function transparencyFor(company) { return engine ? engine.transparency(company) : {score:0,max:0,percent:0,items:[]}; }
  function transparencyLabel(company) { var t = transparencyFor(company); return t.available !== false && t.max ? money(t.score) + '/' + t.max : 'Ei kartoitettu'; }
  function businessFactsFor(company) {
    if (engine && typeof engine.businessFacts === 'function') return engine.businessFacts(company);
    return {size:{level:0,label:'—'},profitability:{level:0,label:'—',marginPercent:null},foundedYear:null,ageYears:null,financials:{},scopeLabel:'',periodLabel:'',methodology:{}};
  }
  function sizeBars(level) {
    return '<span class="business-size-bars" aria-hidden="true">'+[1,2,3].map(function(n){return '<span'+(level>=n?' class="is-filled"':'')+'></span>';}).join('')+'</span>';
  }
  function compactBusinessFacts(company, inProfile) {
    var facts=businessFactsFor(company);
    var size=facts.size||{level:0,label:'—'}, profit=facts.profitability||{level:0,label:'—'};
    var founded=facts.foundedYear==null?'—':String(facts.foundedYear);
    var context=[facts.scopeLabel,facts.periodLabel].filter(Boolean).join(' · ');
    var description=company.name+': koko '+(size.level?size.label:'ei vahvistettu')+', kannattavuus '+(profit.level?profit.label:'ei vahvistettu')+', '+(facts.foundingLabel||'Perustettu').toLocaleLowerCase('fi')+' '+(facts.foundedYear==null?'ei vahvistettu':founded)+'. Avaa luvut, lähteet ja luokittelun perusteet.';
    return '<button class="business-facts'+(inProfile?' business-facts-profile':'')+'" type="button" data-action="financials" data-id="'+escapeHTML(company.id)+'" aria-label="'+escapeHTML(description)+'"><span class="business-facts-grid"><span class="business-fact"><span class="business-fact-label">Koko</span><span class="business-fact-value'+(!size.level?' is-unknown':'')+'">'+sizeBars(size.level)+'<strong>'+escapeHTML(size.label)+'</strong></span></span><span class="business-fact"><span class="business-fact-label">Kannattavuus</span><span class="business-fact-value'+(!profit.level?' is-unknown':'')+'"><strong>'+escapeHTML(profit.label)+'</strong></span></span><span class="business-fact"><span class="business-fact-label">'+escapeHTML(facts.foundingLabel||'Perustettu')+'</span><span class="business-fact-value'+(facts.foundedYear==null?' is-unknown':'')+'"><strong>'+escapeHTML(founded)+'</strong><span class="business-info" aria-hidden="true">i</span></span></span></span>'+(context?'<span class="business-facts-context">'+escapeHTML(context)+'</span>':'')+'</button>';
  }
  function financialDetail(company) {
    var facts=businessFactsFor(company), financials=facts.financials||{}, size=facts.size||{}, profit=facts.profitability||{};
    var finite=function(n){return typeof n==='number'&&Number.isFinite(n);};
    var rows=[['Yhtiö',financials.legalName||'Ei vahvistettu'],['Y-tunnus',financials.businessId||'Ei vahvistettu']];
    if (facts.scopeLabel) rows.push(['Tietojen kohde',facts.scopeLabel]);
    rows.push(['Tilikausi',facts.periodLabel||'Ei vahvistettu']);
    if (financials.fiscalPeriodMonths!=null && financials.fiscalPeriodMonths!==12) rows.push(['Tilikauden pituus',String(financials.fiscalPeriodMonths)+' kuukautta']);
    rows.push(['Liikevaihto',finite(financials.revenueEur)?money(financials.revenueEur)+' €':'Ei vahvistettu']);
    rows.push(['Liikevoitto / -tappio',finite(financials.operatingProfitEur)?money(financials.operatingProfitEur)+' €':'Ei vahvistettu']);
    rows.push(['Liikevoittomarginaali',finite(profit.marginPercent)?money(profit.marginPercent)+' %':finite(financials.operatingMarginPercent)?money(financials.operatingMarginPercent)+' %':'Ei vahvistettu']);
    rows.push(['Kokoluokka',size.level?size.label:'Ei luokitusta']);
    rows.push(['Kannattavuusluokka',profit.level?profit.label:'Ei luokitusta']);
    rows.push([facts.foundingLabel==='Rekisteröity'?'Rekisteröintivuosi':'Perustamisvuosi',facts.foundedYear==null?'Ei vahvistettu':String(facts.foundedYear)]);
    var html='<dl class="detail-rows financial-detail-rows">'+rows.map(function(row){return '<div><dt>'+escapeHTML(row[0])+'</dt><dd>'+escapeHTML(row[1])+'</dd></div>';}).join('')+'</dl>';
    if (facts.foundedYear==null && financials.registeredAt) html+='<p class="metric-detail">Taustayhtiö rekisteröity '+escapeHTML(dateLabel(financials.registeredAt))+'.</p>';
    if (financials.foundingBasis) html+='<p class="metric-detail">'+escapeHTML(financials.foundingBasis)+'</p>';
    if (financials.note) html+='<p class="financial-note">'+escapeHTML(financials.note)+'</p>';
    if (Array.isArray(facts.notes)) html+=facts.notes.filter(Boolean).map(function(note){return '<p class="financial-note">'+escapeHTML(note)+'</p>';}).join('');
    var methodology=facts.methodology||{};
    html+='<details class="profile-details financial-methodology"><summary>Näin luokat muodostuvat</summary><p><strong>Koko.</strong> '+escapeHTML(methodology.size||'Pieni: liikevaihto alle 1 miljoona euroa. Keskisuuri: 1–alle 10 miljoonaa euroa. Suuri: vähintään 10 miljoonaa euroa. Siivouspalvelut.fi:n oma luokitus, ei virallinen pk-yrityksen määritelmä.')+'</p><p><strong>Kannattavuus.</strong> '+escapeHTML(methodology.profitability||'Liikevoittomarginaali alle 0 %: tappiollinen; 0 %: nollatulos; yli 0–10 %: kannattava; yli 10 %: todella kannattava. Luokitus ei vertaa yritystä toimialan keskiarvoon.')+'</p><p>Luokat kuvaavat ilmoitettua tilikautta. Ne eivät ole luottoluokitus, maksukyvyn takuu tai arvio siivoustyön laadusta. Puuttuva tieto merkitään viivalla.</p></details>';
    var sources=Array.isArray(financials.sources)?financials.sources.filter(function(source){return source&&safeURL(source.url);}):[];
    if (sources.length) html+='<h3>Lähteet</h3><ul class="financial-sources">'+sources.map(function(source){return '<li>'+sourceLink(source.url,source.label||'Alkuperäinen lähde')+'</li>';}).join('')+'</ul>';
    if (financials.checkedAt) html+='<p class="metric-detail">Tarkistettu '+escapeHTML(dateLabel(financials.checkedAt))+'.</p>';
    return html;
  }
  function showFinancials(company) {
    if (!company) return;
    openDialog(company.name+' — yrityksen tausta',financialDetail(company));
  }
  function priceNotes(offer) {
    if (!offer || offer.amount == null) return '';
    var parts = [];
    if (offer.locationUnspecified) parts.push('Hinta vaihtelee alueittain');
    if (offer.vatIncluded === true) parts.push('sis. alv');
    else if (offer.vatIncluded === false) parts.push('alv ei sisälly');
    else parts.push('alv tarkistettava');
    if (offer.unit === 'hour' && typeof offer.minimumHours === 'number') parts.push('min. ' + money(offer.minimumHours) + ' h');
    return parts.join(' · ');
  }
  function cardFacts(company, offer) {
    var facts = [];
    if (offer && offer.feeNote) facts.push(offer.feeNote);
    else if (offer && typeof offer.visitFee === 'number') facts.push(offer.visitFee === 0 ? 'Ei erillistä käyntimaksua' : 'Käyntimaksu ' + money(offer.visitFee) + ' €');
    (company.highlights || []).forEach(function (item) { var label = typeof item === 'string' ? item : item.label; if (label && !facts.includes(label)) facts.push(label); });
    if (!facts.length && company.description) facts.push(company.description);
    return facts.slice(0, 2);
  }
  function companyById(id) { return state.companies.find(function (company) { return company.id === String(id); }); }
  function announce(message) { el.announcement.textContent = message; }
  function initials(company) {
    return company.logoInitials || company.name.split(/\s+/).slice(0, 2).map(function (word) { return word[0]; }).join('');
  }
  function scrollToResults() {
    document.getElementById('yritykset').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function restoreSearch() {
    var params = new URLSearchParams(window.location.search);
    var service = params.get('palvelu');
    if (service === 'kaikki') el.service.value = '';
    else if (service && Object.prototype.hasOwnProperty.call(services, service)) el.service.value = service;
    var city = state.cities.find(function (name) {return normalise(name) === normalise(params.get('kaupunki'));});
    if (city) el.area.value = city;
    var kind = params.get('tyyppi');
    if (kind === 'recurring' || kind === 'oneoff') state.kind = kind;
    var frequency = params.get('tiheys');
    if (['weekly','biweekly','monthly'].includes(frequency)) el.frequency.value = frequency;
    state.restored = true;
  }
  function syncSearchURL() {
    if (!window.history || !window.history.replaceState) return;
    var url = new URL(window.location.href);
    var city = state.cities.find(function (name) {return normalise(name) === normalise(el.area.value);});
    var values = {kaupunki:city || '',palvelu:el.service.value === 'kotisiivous' ? '' : el.service.value || 'kaikki',tyyppi:state.kind === 'recurring' ? '' : state.kind,tiheys:state.kind === 'recurring' && el.frequency.value !== 'biweekly' ? el.frequency.value : ''};
    Object.keys(values).forEach(function(key){if(values[key])url.searchParams.set(key,values[key]);else url.searchParams.delete(key);});
    var relative=url.pathname+url.search+url.hash;
    if(relative!==window.location.pathname+window.location.search+window.location.hash)window.history.replaceState(null,'',relative);
  }
  async function loadCompanies() {
    el.grid.setAttribute('aria-busy', 'true');
    el.count.textContent = 'Ladataan yrityksiä…';
    try {
      var response = await fetch('data/companies.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Yritystietojen lataus epäonnistui.');
      var data = await response.json();
      var entries = Array.isArray(data) ? data : data.companies;
      if (!Array.isArray(entries)) throw new Error('Yritystietojen muoto on virheellinen.');
      var seen = new Set();
      state.companies = entries.filter(function (company) {
        return company && company.id != null && typeof company.name === 'string' && !seen.has(String(company.id)) && seen.add(String(company.id));
      }).map(function (company) {
        return Object.assign({}, company, {
          id: String(company.id),
          services: Array.isArray(company.services) ? company.services : [],
          areas: Array.isArray(company.areas) ? company.areas : []
        });
      });
      state.loaded = true;
      state.cities = Array.from(new Set(state.companies.flatMap(function (company) { return company.areas; }))).filter(function (city) { return normalise(city) !== 'koko suomi'; }).sort(function (a, b) { return a.localeCompare(b, 'fi'); });
      if (!state.restored) restoreSearch();
      applyFilters();
    } catch (error) {
      state.loaded = false;
      el.count.textContent = 'Yritystietoja ei voitu ladata';
      el.grid.innerHTML = '<div class="empty-state"><h3>Yhteys katkesi hetkeksi.</h3><p>Yritystietojen lataaminen ei onnistunut. Tarkista verkkoyhteytesi ja kokeile uudelleen.</p><button class="button button-dark" type="button" data-action="retry">Yritä uudelleen</button></div>';
    } finally { el.grid.setAttribute('aria-busy', 'false'); }
  }

  function applyFilters() {
    if (!state.loaded) return;
    var service = el.service.value;
    var singleVisit = service === 'muuttosiivous' || service === 'ikkunanpesu';
    if (singleVisit) state.kind = 'oneoff';
    document.querySelectorAll('[data-kind]').forEach(function(node){ var active=node.dataset.kind===state.kind; node.classList.toggle('is-active',active); node.setAttribute('aria-pressed',String(active)); node.disabled=singleVisit&&node.dataset.kind==='recurring'; });
    var area = normalise(el.area.value);
    var keyword = normalise(el.keyword.value);
    var filtered = state.companies.filter(function (company) {
      var serviceMatch = !service || company.services.includes(service);
      var areaMatch = !area || company.areas.some(function (place) { var known = normalise(place); return known === 'koko suomi' || known === area; });
      return serviceMatch && areaMatch && (!keyword || normalise(company.name).includes(keyword));
    });
    state.benchmark = engine ? engine.benchmark(state.companies, filters()) : null;
    filtered.sort(function (a, b) {
      if (el.sort.value === 'price') {
        var aOffer = offerFor(a); var bOffer = offerFor(b);
        var aPrice = aOffer && aOffer.unit === 'hour' && aOffer.vatIncluded === true && aOffer.confidence === 'confirmed' && !aOffer.locationUnspecified && !aOffer.stale && !aOffer.benchmarkExcludedReason && !(aOffer.maxAmount > aOffer.amount) && typeof aOffer.amount === 'number' ? aOffer.amount : Infinity;
        var bPrice = bOffer && bOffer.unit === 'hour' && bOffer.vatIncluded === true && bOffer.confidence === 'confirmed' && !bOffer.locationUnspecified && !bOffer.stale && !bOffer.benchmarkExcludedReason && !(bOffer.maxAmount > bOffer.amount) && typeof bOffer.amount === 'number' ? bOffer.amount : Infinity;
        if (aPrice !== bPrice) return aPrice - bPrice;
      }
      if (el.sort.value === 'transparency') { var diff = transparencyFor(b).percent - transparencyFor(a).percent; if (diff) return diff; }
      return a.name.localeCompare(b.name, 'fi');
    });
    el.count.innerHTML = '<strong>' + filtered.length + ' ' + (filtered.length === 1 ? 'yritys' : 'yritystä') + '</strong>' + (area ? '<span>alueella ' + escapeHTML(el.area.value.trim()) + '</span>' : '<span>Valitse kaupunki tarkempaan vertailuun</span>');
    var tags = [];
    if (service) tags.push('<button class="filter-tag" type="button" data-clear="service">' + escapeHTML(serviceLabel(service)) + '<span aria-hidden="true">×</span><span class="sr-only">Poista palvelurajaus</span></button>');
    if (area) tags.push('<button class="filter-tag" type="button" data-clear="area">' + escapeHTML(el.area.value.trim()) + '<span aria-hidden="true">×</span><span class="sr-only">Poista aluerajaus</span></button>');
    if (keyword) tags.push('<button class="filter-tag" type="button" data-clear="keyword">' + escapeHTML(el.keyword.value.trim()) + '<span aria-hidden="true">×</span><span class="sr-only">Poista nimihaku</span></button>');
    el.filters.innerHTML = tags.join('');
    el.clearCity.hidden = !el.area.value;
    el.frequencyControl.hidden = state.kind !== 'recurring';
    renderBenchmark();
    syncSearchURL();
    if (!filtered.length) el.grid.innerHTML = '<div class="empty-state"><h3>Tälle haulle ei löytynyt yrityksiä.</h3><p>Valitse kaupunki ehdotuksista tai kokeile toista palvelua. Yrityslista täydentyy.</p><button class="button button-dark" type="button" data-action="clear-filters">Näytä kaikki yritykset ' + arrow + '</button></div>';
    else el.grid.innerHTML = filtered.map(renderCard).join('');
    updateComparison();
  }

  function renderBenchmark() {
    var b=state.benchmark;
    var city=el.area.value.trim();
    if (!city) {
      el.benchmark.innerHTML='<div class="benchmark-compact-title"><span class="small-label">HINTAPUNTARI</span><strong>Valitse kaupunki</strong></div><div class="popular-cities">'+['Espoo','Helsinki','Tampere'].filter(function(name){return state.cities.includes(name);}).map(function(name){return '<button type="button" data-city="'+escapeHTML(name)+'">'+escapeHTML(name)+'</button>';}).join('')+'</div>';
      return;
    }
    if (!b || !b.eligible) {
      el.benchmark.innerHTML='<div class="benchmark-compact-title"><span class="small-label">'+escapeHTML(city)+' · HINTAPUNTARI</span><strong>'+(b&&b.n?b.n+' hintaa':'Ei vielä hintavertailua')+'</strong></div><span class="benchmark-small-note">Mediaani vähintään 3 hinnastosta</span><button class="benchmark-info" type="button" data-open="benchmark" aria-label="Hintapuntarin perusteet" title="Hintapuntarin perusteet">i</button>';
      return;
    }
    el.benchmark.innerHTML='<div class="benchmark-compact-title"><span class="small-label">'+escapeHTML(city)+' · HINTAPUNTARI</span><strong>'+money(b.median)+' <span>€/h</span></strong><span class="benchmark-small-note">Mediaani · ennen lisäkuluja</span></div><div class="benchmark-compact-range"><strong>'+money(b.min)+'–'+money(b.max)+' <span>€/h</span></strong><span>'+b.n+' yritystä'+(b.hasStartingPrices?' · sis. alkaen-hintoja':'')+'</span></div><button class="benchmark-info" type="button" data-open="benchmark" aria-label="Hintapuntarin perusteet, hinnastot ja mahdolliset lisäkulut" title="Hinnastot ja laskentaperusteet">i</button>';
  }
  function compactRating(company) {
    var g=reputationFor(company);
    var numeric=g&&typeof g.rating==='number'&&Number.isFinite(g.rating)&&g.provenance!=='unverified';
    var count=numeric&&typeof g.reviewCount==='number'?g.reviewCount.toLocaleString('fi-FI')+(g.reviewCountQualifier==='more_than'?'+':''):'';
    var description=numeric?reputationLabel(g)+'. '+money(g.rating)+'/5, '+count+' arviota. '+(g.locationLabel||'')+'. Tarkistettu '+dateLabel(g.checkedAt)+'.':'Google-arvosanaa ja arviomäärää ei ole vahvistettu. Katso yrityksen Google Maps -profiili.';
    return '<div class="compact-rating"><div class="compact-metric-label">Google <button class="rating-info" type="button" data-action="reviews" data-id="'+escapeHTML(company.id)+'" aria-label="'+escapeHTML(description)+'" title="'+escapeHTML(description)+'">i</button></div><div class="compact-rating-number"'+(numeric?' aria-describedby="review-note-'+escapeHTML(company.id)+'"':' aria-label="Ei vahvistettua Google-arvosanaa"')+'>'+ (numeric?star+'<strong>'+money(g.rating)+'</strong><span>('+escapeHTML(count)+')</span>':'<strong class="no-rating">—</strong>')+'</div>'+(numeric&&g.provenance==='company_reported'?'<span class="reported-chip" title="Yrityksen omalla verkkosivulla ilmoitettu Google-arvio">Ilmoitettu</span>':'')+'<span class="sr-only" id="review-note-'+escapeHTML(company.id)+'">'+escapeHTML(description)+'</span></div>';
  }
  function renderCard(company) {
    var selected=state.selected.has(company.id);
    var offer=offerFor(company);
    var known=offer&&typeof offer.amount==='number'&&Number.isFinite(offer.amount)&&offer.amount>0;
    var tax=known?(offer.vatIncluded===true?'sis. alv':offer.vatIncluded===false?'alv ei sisälly':'alv varmistettava'):'';
    var price=known?offerLabel(offer):'—';
    var primary=emailFor(company)?'<button type="button" class="button button-dark" data-action="quote" data-id="'+escapeHTML(company.id)+'">Pyydä tarjous '+arrow+'</button>':sourceLink(company.website,'Pyydä tarjous','button button-dark');
    return '<article class="company-card compact-card'+(selected?' is-selected':'')+'"><div class="card-top"><h3 class="card-title"><button type="button" data-action="profile" data-id="'+escapeHTML(company.id)+'">'+escapeHTML(company.name)+'</button></h3></div><div class="compact-card-metrics"><div class="compact-price"><span class="compact-metric-label">'+(known&&offer.unit==='visit'?'Käyntihinta':'Tuntihinta')+'</span><strong'+(!known?' aria-label="Julkista hintaa ei saatavilla"':'')+'>'+escapeHTML(price)+'</strong><span class="compact-tax">'+escapeHTML(tax)+(known&&offer.locationUnspecified?' · aluekohtainen':'')+'</span></div>'+compactRating(company)+'</div>'+compactBusinessFacts(company,false)+'<div class="card-actions">'+primary+'<button class="card-details" type="button" data-action="profile" data-id="'+escapeHTML(company.id)+'">Tiedot</button>'+(phoneFor(company)?'<a class="card-call" href="tel:'+escapeHTML(phoneFor(company))+'" aria-label="Soita yritykselle '+escapeHTML(company.name)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 3 3 5-2 2c1 3 3 5 6 6l2-2 5 3c0 3-2 5-5 4C8 19 5 16 3 8c-1-3 1-5 4-5Z"/></svg></a>':'')+'</div><div class="card-footer"><label class="compare-label"><input type="checkbox" data-compare="'+escapeHTML(company.id)+'" '+(selected?'checked ':'')+((!selected&&state.selected.size>=3)?'disabled ':'')+'aria-label="Lisää '+escapeHTML(company.name)+' vertailuun">Vertaa</label></div></article>';
  }
  function showReviews(company) {
    if(!company)return;
    openDialog(company.name+' — Google-arviot','<div class="review-detail-block">'+reviewMarkup(company,true)+'</div><div id="google-live-slot" data-company="'+escapeHTML(company.id)+'" hidden></div><p>'+sourceLink(googleSearch(company),'Avaa Google Maps')+'</p><p class="metric-detail">Google-arviot ovat ulkopuolisen palvelun tietoja. Yrityksen ilmoittama luku on erotettu suoraan vahvistetusta tiedosta. Arvion tekijöiden asiakkuutta ei ole varmennettu tässä palvelussa.</p>');
    var slot = document.getElementById('google-live-slot');
    googleRatings().then(function (controller) {
      if (!controller || !slot.isConnected || !el.dialog.open || controller.status(company.id, {city:el.area.value.trim()}).status !== 'ready') return;
      slot.hidden = false;
      slot.innerHTML = '<button type="button" class="button button-outline" data-action="live-google" data-id="'+escapeHTML(company.id)+'">Lataa ajantasaiset Google-arviot</button><p class="metric-detail">Lataus muodostaa yhteyden Googleen. '+sourceLink('https://policies.google.com/privacy','Googlen tietosuoja')+'</p>';
    });
  }
  function loadLiveGoogle(company) {
    var slot = document.getElementById('google-live-slot');
    if (!company || !slot || slot.dataset.company !== company.id || !el.dialog.open) return;
    var button = slot.querySelector('button');
    if (button) button.disabled = true;
    googleRatings().then(function (controller) {
      if (!controller || !slot.isConnected || !el.dialog.open) return;
      return controller.mount(slot, company.id, {city:el.area.value.trim()});
    });
  }

  function openCities() {
    var query = normalise(el.area.value);
    var matches = state.cities.filter(function (city) { return !query || normalise(city).startsWith(query); });
    if (!matches.length && query) matches = state.cities.filter(function (city) { return normalise(city).includes(query); });
    var popular = ['Espoo','Helsinki','Vantaa','Tampere','Turku','Oulu'];
    matches.sort(function(a,b) { var ai=popular.indexOf(a),bi=popular.indexOf(b); if(ai!==-1||bi!==-1) return (ai===-1?99:ai)-(bi===-1?99:bi); return a.localeCompare(b,'fi'); });
    state.suggestions = matches.slice(0, 7); state.activeCity = -1;
    el.cityList.innerHTML = state.suggestions.map(function (city,index) { return '<li id="city-option-' + index + '" role="option" aria-selected="false" data-city="' + escapeHTML(city) + '"><span>' + escapeHTML(city) + '</span><span aria-hidden="true">' + arrow + '</span></li>'; }).join('') || '<li class="city-empty" role="presentation">Kaupunkia ei löytynyt vertailusta</li>';
    el.cityList.hidden = false; el.area.setAttribute('aria-expanded','true'); el.area.removeAttribute('aria-activedescendant'); el.clearCity.hidden = !el.area.value;
  }
  function closeCities() { el.cityList.hidden=true; el.area.setAttribute('aria-expanded','false'); el.area.removeAttribute('aria-activedescendant'); state.activeCity=-1; }
  function chooseCity(city) { el.area.value=city; applyFilters(); el.area.focus({preventScroll:true}); closeCities(); announce('Kaupunki valittu: ' + city + '.'); }
  function moveCity(direction) {
    if (el.cityList.hidden) openCities();
    if (!state.suggestions.length) return;
    state.activeCity = state.activeCity < 0 ? (direction > 0 ? 0 : state.suggestions.length - 1) : (state.activeCity + direction + state.suggestions.length) % state.suggestions.length;
    Array.from(el.cityList.querySelectorAll('[role="option"]')).forEach(function(option,index) { option.setAttribute('aria-selected',String(index===state.activeCity)); });
    el.area.setAttribute('aria-activedescendant','city-option-'+state.activeCity);
  }
  function clearFilters() {
    el.service.value = '';
    el.area.value = '';
    el.keyword.value = '';
    applyFilters();
  }
  function toggleComparison(id, selected) {
    if (!companyById(id)) return;
    var restoreCheckbox = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.compare === id;
    var restoreChip = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.action === 'remove-compare' && document.activeElement.dataset.id === id;
    if (selected && !state.selected.has(id) && state.selected.size >= 3) {
      announce('Voit vertailla enintään kolmea yritystä kerrallaan.');
      applyFilters();
      return;
    }
    if (selected) state.selected.add(id); else state.selected.delete(id);
    applyFilters();
    if (restoreCheckbox || restoreChip) {
      var checkbox = Array.from(document.querySelectorAll('[data-compare]')).find(function (node) { return node.dataset.compare === id; });
      if (checkbox && !checkbox.disabled) checkbox.focus({ preventScroll: true });
      else if (!el.openCompare.disabled) el.openCompare.focus({ preventScroll: true });
      else if (state.selected.size) document.getElementById('clear-compare').focus({ preventScroll: true });
      else el.keyword.focus({ preventScroll: true });
    }
    announce(state.selected.size + ' yritystä valittu vertailuun. Valitse vähintään kaksi.');
  }
  function updateComparison() {
    var chosen = Array.from(state.selected).map(companyById).filter(Boolean);
    el.compareBar.hidden = chosen.length === 0;
    document.body.classList.toggle('has-comparison', chosen.length > 0);
    el.compareChips.innerHTML = chosen.map(function (company) {
      return '<button class="compare-chip" type="button" data-action="remove-compare" data-id="' + escapeHTML(company.id) + '" aria-label="Poista ' + escapeHTML(company.name) + ' vertailusta"><span>' + escapeHTML(company.name) + '</span><span aria-hidden="true">×</span></button>';
    }).join('');
    el.openCompare.textContent = 'Vertaile (' + chosen.length + ')';
    el.openCompare.disabled = chosen.length < 2;
  }

  function openDialog(title, content, wide) {
    if (!el.dialog.open) state.lastFocus = document.activeElement;
    el.modalTitle.textContent = title;
    el.modalContent.innerHTML = content;
    el.dialog.classList.toggle('is-comparison', Boolean(wide));
    if (!el.dialog.open) el.dialog.showModal();
    document.body.classList.add('dialog-open');
    el.dialog.scrollTop = 0;
    el.modalTitle.setAttribute('tabindex', '-1');
    el.modalTitle.focus({ preventScroll: true });
  }
  function closeDialog() { el.dialog.close(); }
  function priceDetail(company) {
    var offer = offerFor(company);
    if (!offer || offer.amount == null) return '<div class="info-panel">Tähän palveluun ja valintaan ei ole vahvistettua julkista hintaa. Pyydä yritykseltä kokonaistarjous.</div>';
    var rows = [['Hintaperuste',basisLabel()],['Verollisuus',offer.vatIncluded === true ? 'Sisältää arvonlisäveron' : offer.vatIncluded === false ? 'Arvonlisävero lisätään hintaan' : 'Varmista arvonlisävero yritykseltä']];
    if (typeof offer.minimumHours === 'number') rows.push(['Minimiveloitus',money(offer.minimumHours)+' h']);
    rows.push(['Käyntimaksu',typeof offer.visitFee === 'number' ? money(offer.visitFee)+' €' : 'Varmista yritykseltä']);
    if (offer.includesSupplies != null) rows.push(['Aineet ja perusvälineet',offer.includesSupplies ? 'Sisältyvät hinnaston ehtojen mukaisesti' : 'Katso hinnaston väline- ja lisämaksuehdot']);
    var html = '<div class="profile-price-summary"><strong>' + escapeHTML(offerLabel(offer)) + '</strong><span>' + escapeHTML(serviceLabel(el.service.value)) + (el.area.value.trim() ? ' · ' + escapeHTML(el.area.value.trim()) : '') + '</span></div><dl class="detail-rows">' + rows.map(function(row) {return '<div><dt>'+escapeHTML(row[0])+'</dt><dd>'+escapeHTML(row[1])+'</dd></div>';}).join('')+'</dl>';
    if (offer.conditions) html += '<p class="price-conditions">'+escapeHTML(offer.conditions)+'</p>';
    if (offer.feeNote) html += '<p class="price-conditions">'+escapeHTML(offer.feeNote)+'</p>';
    if (typeof offer.threeHourTotal === 'number') html += '<div class="info-panel"><strong>Esimerkkikäynti: '+money(offer.threeHourTotal)+' €</strong><p>Laskenta 3 henkilötyötunnille tai sitä suuremmalle minimiveloitukselle sekä tunnetuille pakollisille maksuille. Valinnaiset välineet ja erikseen sovittavat työt eivät sisälly. Varmista tarjous yritykseltä.</p></div>';
    html += '<p class="profile-source">'+sourceLink(offer.sourceUrl,'Alkuperäinen hinnasto')+' · tarkistettu '+escapeHTML(dateLabel(offer.checkedAt))+'</p>';
    return html;
  }
  function alternatePriceMarkup(company) {
    var selected = offerFor(company);
    var currentService = el.service.value;
    var city = el.area.value.trim();
    var alternate = [];
    var seen = new Set();
    (company.prices || []).forEach(function(raw){
      if (currentService && raw.service !== currentService) return;
      if (typeof raw.amount !== 'number' || !Number.isFinite(raw.amount) || raw.amount <= 0) return;
      if (city && !(raw.areaScope || []).some(function(a){return normalise(a)===normalise(city);})) return;
      if (selected && raw.kind===state.kind && (raw.kind!=='recurring'||raw.frequency==='any'||raw.frequency===el.frequency.value)) return;
      var f={service:raw.service,city:city,kind:raw.kind,frequency:raw.frequency==='any'?'biweekly':raw.frequency};
      var offer=engine ? engine.getOffer(company,f) : raw;
      if (!offer || offer.amount==null) return;
      var key=[raw.service,raw.kind,raw.frequency,offer.amount,offer.maxAmount].join('|');
      if(seen.has(key))return; seen.add(key);
      var label=serviceLabel(raw.service)+' · '+(raw.kind==='oneoff'?'Kertasiivous':({weekly:'Viikoittain',biweekly:'Joka toinen viikko',monthly:'Kerran kuussa',any:'Säännöllinen siivous'}[raw.frequency]||'Katso hinnaston siivoustiheys'));
      alternate.push('<div class="alternate-price"><div><strong>'+escapeHTML(label)+'</strong><span>'+escapeHTML(offerLabel(offer))+'</span></div><p>'+escapeHTML(priceNotes(offer))+'</p>'+(offer.conditions?'<p>'+escapeHTML(offer.conditions)+'</p>':'')+sourceLink(offer.sourceUrl,'Hinnasto')+'</div>');
    });
    return alternate.length?'<details class="profile-details alternate-prices"'+(!selected?' open':'')+'><summary>Muut julkaistut hintavaihtoehdot</summary>'+alternate.join('')+'</details>':'';
  }
  function evidenceMarkup(company) {
    var t=transparencyFor(company);
    if (t.available === false) return '<div class="info-panel">Yrityksen tietojen avoimuutta ei ole vielä kartoitettu. Puuttuva kartoitus ei ole arvio palvelun laadusta.</div>';
    var items = t.items || company.evidence || [];
    return '<div class="evidence-summary"><strong>' + (t.max ? money(t.score)+'<span>/'+t.max+'</span>' : '–') + '</strong><div><h3>Tietojen avoimuus</h3><p>Kuinka kattavasti olennaiset tiedot löytyvät julkisista lähteistä.</p></div></div><ul class="evidence-list">'+items.map(function(item){var status=item.status||'not_found';var label= status==='yes'?'Löytyi':status==='partial'?'Osittain':status==='not_applicable'?'Ei sovellu':status==='not_checked'?'Ei kartoitettu':'Ei löytynyt';return '<li><span class="evidence-status '+status+'">'+(status==='yes'?'✓':status==='partial'?'½':'–')+'</span><div><strong>'+escapeHTML(item.label||evidenceLabels[item.key]||item.key)+'</strong><span class="evidence-verdict">'+label+'</span>'+(item.note?'<p>'+escapeHTML(item.note)+'</p>':'')+(item.sourceUrl?sourceLink(item.sourceUrl,'Lähde'):'')+'</div></li>';}).join('')+'</ul><p class="metric-detail">Löytyi = 1 piste, osittain = ½ pistettä. Ei sovellu -kohdat poistetaan enimmäispisteistä. Puuttuva tieto tarkoittaa, ettei sitä saatu vahvistettua; se ei osoita huonoa siivoustyötä. Maksu ei vaikuta pisteisiin.</p>';
  }
  function profile(company) {
    if (!company) return;
    var contact = emailFor(company) ? '<button type="button" class="button button-dark" data-action="quote" data-id="'+escapeHTML(company.id)+'">Pyydä tarjous '+arrow+'</button>' : sourceLink(company.website,'Pyydä tarjous yritykseltä','button button-dark');
    if (phoneFor(company)) contact+='<a class="button button-outline" href="tel:'+escapeHTML(phoneFor(company))+'">Soita '+escapeHTML(company.phone)+'</a>';
    var html = '<p class="profile-intro">'+escapeHTML(company.description||'')+'</p><div class="profile-contact">'+contact+sourceLink(company.website,'Yrityksen verkkosivu','button button-outline')+'</div><div class="profile-rating-row"><div>'+reviewMarkup(company,true)+'</div><button type="button" class="profile-score" data-action="evidence" data-id="'+escapeHTML(company.id)+'"><strong>'+transparencyLabel(company)+'</strong><span>Tietojen avoimuus</span></button></div>'+compactBusinessFacts(company,true)+'<h3>Hinta ja ehdot</h3>'+priceDetail(company)+alternatePriceMarkup(company)+'<details class="profile-details"><summary>Palvelut ja toiminta-alueet</summary><dl class="detail-rows"><div><dt>Palvelut</dt><dd>'+company.services.map(function(key){return escapeHTML(serviceLabel(key));}).join(', ')+'</dd></div><div><dt>Alueet</dt><dd>'+escapeHTML(company.areas.join(', '))+'</dd></div></dl></details><details class="profile-details"><summary>Tietojen avoimuuden perusteet</summary>'+evidenceMarkup(company)+'</details><div class="own-review-note"><strong>Palvelun omat asiakasarviot</strong><p>Kerääminen avataan, kun siivouskokemuksen varmennus ja arvioiden käsittely ovat käytössä.</p><button class="inline-button" type="button" data-open="own-reviews">Näin arviot toimivat</button></div><p class="profile-source">'+sourceLink(sourceURL(company),'Yritystietojen lähde')+' · tarkistettu '+escapeHTML(dateLabel(company.checkedAt))+'</p>';
    openDialog(company.name,html);
  }
  function showComparison() {
    var companies=Array.from(state.selected).map(companyById).filter(Boolean); if(companies.length<2)return;
    var rows=[
      ['Tuntihinta / palvelu',function(company){return '<strong>'+escapeHTML(priceLabel(company))+'</strong><br><span class="metric-detail">'+escapeHTML(priceNotes(offerFor(company)))+'</span>';}],
      ['Google ja muut lähdearviot',function(company){return reviewMarkup(company,false);}],
      ['Yrityksen koko',function(company){var f=businessFactsFor(company);return '<button class="inline-button" type="button" data-action="financials" data-id="'+escapeHTML(company.id)+'">'+escapeHTML(f.size&&f.size.label||'—')+'</button>'+(f.periodLabel?'<br><span class="metric-detail">'+escapeHTML(f.periodLabel)+'</span>':'');}],
      ['Kannattavuus',function(company){var f=businessFactsFor(company);return escapeHTML(f.profitability&&f.profitability.label||'—');}],
      ['Yhtiön alku',function(company){var f=businessFactsFor(company);return f.foundedYear==null?'—':escapeHTML(f.foundingLabel||'Perustettu')+' '+escapeHTML(f.foundedYear);}],
      ['Tietojen avoimuus',function(company){return '<button class="inline-button" type="button" data-action="evidence" data-id="'+escapeHTML(company.id)+'">'+transparencyLabel(company)+' · näytä perusteet</button>';}],
      ['Käyntimaksu',function(company){var o=offerFor(company);return o&&typeof o.visitFee==='number'?money(o.visitFee)+' €':'Varmista yritykseltä';}],
      ['Minimiveloitus',function(company){var o=offerFor(company);return o&&typeof o.minimumHours==='number'?money(o.minimumHours)+' h':'Varmista yritykseltä';}],
      ['Palvelun ehdot',function(company){var o=offerFor(company);return escapeHTML(o&&o.conditions||'Tarkista yrityksen tarjous.');}],
      ['Yhteydenotto',function(company){return '<button type="button" class="button button-dark" data-action="'+(emailFor(company)?'quote':'profile')+'" data-id="'+escapeHTML(company.id)+'">'+(emailFor(company)?'Pyydä tarjous':'Avaa tiedot')+' '+arrow+'</button>';}]
    ];
    var html='<p class="comparison-note">'+escapeHTML(serviceLabel(el.service.value)||'Kaikki palvelut')+(el.area.value.trim()?' · '+escapeHTML(el.area.value.trim()):'')+' · '+escapeHTML(basisLabel())+'. Tuntihinnat ennen mahdollisia käynti- ja matkakuluja.</p><div class="comparison-scroller" tabindex="0" role="region" aria-label="Yritysten vertailutaulukko"><table class="comparison-table"><thead><tr><th scope="col">Vertailutieto</th>'+companies.map(function(company){return '<th scope="col">'+escapeHTML(company.name)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){return '<tr><th scope="row">'+row[0]+'</th>'+companies.map(function(company){return '<td>'+row[1](company)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';
    openDialog('Sinun yritysvertailusi',html,true);
  }
  function showQuote(company) {
    if (!company || !emailFor(company)) return;
    var selectedService = company.services.includes(el.service.value) ? el.service.value : company.services[0];
    var options = company.services.map(function (key) { return '<option value="' + escapeHTML(key) + '"' + (key === selectedService ? ' selected' : '') + '>' + escapeHTML(serviceLabel(key)) + '</option>'; }).join('');
    var html = '<p>Vastaanottaja: <strong>' + escapeHTML(company.name) + '</strong> (' + escapeHTML(emailFor(company)) + '). Täytä olennaiset tiedot ja avaa viesti omaan sähköpostiohjelmaasi.</p>' +
      '<form class="quote-form" id="quote-form" data-id="' + escapeHTML(company.id) + '">' +
      '<div class="form-group"><label for="quote-service">Palvelu</label><select id="quote-service" name="service" required>' + options + '</select></div>' +
      '<div class="form-group"><label for="quote-area">Kaupunki *</label><input id="quote-area" name="area" value="' + escapeHTML(el.area.value.trim()) + '" required maxlength="100" autocomplete="address-level2"></div>' +
      '<div class="form-group"><label for="quote-size">Kohteen koko (m²)</label><input id="quote-size" name="size" type="number" min="1" max="100000" inputmode="numeric" placeholder="Esim. 85"></div>' +
      '<div class="form-group"><label for="quote-frequency">Siivoustiheys</label><select id="quote-frequency" name="frequency"><option>Kertasiivous</option><option>Viikoittain</option><option>Joka toinen viikko</option><option>Kerran kuussa</option><option>Sovitaan erikseen</option></select></div>' +
      '<div class="form-group"><label for="quote-date">Toivottu aloituspäivä</label><input id="quote-date" name="date" type="date"></div>' +
      '<div class="form-group"><label for="quote-name">Nimi *</label><input id="quote-name" name="name" required maxlength="100" autocomplete="name"></div>' +
      '<div class="form-group"><label for="quote-email">Sähköposti *</label><input id="quote-email" name="email" type="email" required maxlength="160" autocomplete="email"></div>' +
      '<div class="form-group"><label for="quote-phone">Puhelin</label><input id="quote-phone" name="phone" type="tel" maxlength="40" autocomplete="tel"></div>' +
      '<div class="form-group full"><label for="quote-message">Lisätiedot</label><textarea id="quote-message" name="message" rows="4" maxlength="1400" placeholder="Kerro kohteesta, tarpeistasi ja toivotusta palvelusisällöstä."></textarea><p class="form-help">Tietoja ei tallenneta sivustolle. Älä lisää arkaluonteisia tietoja.</p></div>' +
      '<div class="form-submit"><button class="button button-dark" type="submit">Avaa sähköpostiluonnos <svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></button><button class="button button-outline" type="button" data-action="copy-quote">Kopioi tarjouspyyntö</button></div>' +
      '<p id="quote-status" class="quote-status" role="status" aria-live="polite">Viestiä ei lähetetä automaattisesti. Tarkista ja lähetä luonnos sähköpostiohjelmassasi.</p></form>';
    openDialog('Tarjouspyyntö: ' + company.name, html);
    var frequencyField = document.getElementById('quote-frequency');
    if (frequencyField) frequencyField.value = state.kind === 'recurring' ? frequencyLabel() : 'Kertasiivous';
  }

  function quoteDetails(form) {
    var company = companyById(form.dataset.id);
    if (!company || !emailFor(company)) return null;
    var fields = new FormData(form);
    var subject = 'Tarjouspyyntö: ' + serviceLabel(fields.get('service')) + ' / ' + String(fields.get('area')).trim();
    var lines = [
      'Hei,',
      '',
      'Löysin yrityksenne Siivouspalvelut.fi-palvelusta ja pyytäisin tarjousta.',
      '',
      'Palvelu: ' + serviceLabel(fields.get('service')),
      'Kaupunki: ' + String(fields.get('area')).trim(),
      fields.get('size') ? 'Kohteen koko: ' + fields.get('size') + ' m²' : '',
      'Siivoustiheys: ' + fields.get('frequency'),
      fields.get('date') ? 'Toivottu aloituspäivä: ' + dateLabel(fields.get('date')) : '',
      '',
      fields.get('message') ? 'Lisätiedot:\n' + String(fields.get('message')).trim() : '',
      '',
      'Voisitteko kertoa kokonaishinnan, palvelusisällön ja saatavuuden?',
      '',
      'Ystävällisin terveisin',
      String(fields.get('name')).trim(),
      String(fields.get('email')).trim(),
      fields.get('phone') ? String(fields.get('phone')).trim() : ''
    ];
    return { email: emailFor(company), subject: subject, body: lines.join('\n').replace(/\n{3,}/g, '\n\n') };
  }
  function submitQuote(form) {
    if (!form.reportValidity()) return;
    var details = quoteDetails(form);
    if (!details) return;
    var link = 'mailto:' + details.email + '?subject=' + encodeURIComponent(details.subject) + '&body=' + encodeURIComponent(details.body);
    window.location.href = link;
    document.getElementById('quote-status').textContent = 'Sähköpostiluonnos on pyydetty avattavaksi. Tarkista ja lähetä viesti sähköpostiohjelmassasi. Jos ohjelma ei avaudu, voit kopioida tarjouspyynnön.';
  }
  async function copyQuote() {
    var form = document.getElementById('quote-form');
    if (!form || !form.reportValidity()) return;
    var details = quoteDetails(form);
    if (!details) return;
    var text = 'Vastaanottaja: ' + details.email + '\nAihe: ' + details.subject + '\n\n' + details.body;
    var status = document.getElementById('quote-status');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      status.textContent = 'Tarjouspyyntö kopioitu. Liitä se omaan sähköpostiisi ja lähetä yritykselle.';
    } catch (error) {
      status.textContent = 'Voit valita ja kopioida tekstin tästä:';
      var textarea = document.createElement('textarea');
      textarea.className = 'copy-fallback';
      textarea.value = text;
      textarea.readOnly = true;
      textarea.setAttribute('aria-label', 'Tarjouspyyntö kopioitavaksi');
      status.appendChild(textarea);
      textarea.focus();
      textarea.select();
    }
  }

  function showInformation(type) {
    if (type === 'company') {
      openDialog('Oma yritysprofiili — tulossa', '<p class="profile-intro">Hyvä työ ansaitsee löytyä. Yritysprofiilin hallinta on suunnitteilla 50 euron vuosihinnalla.</p><div class="info-panel"><strong>50 € / vuosi</strong><p>Itsepalvelu ja maksaminen eivät ole vielä avoinna. Tässä julkaisussa ei voi tehdä tilausta eikä maksuja veloiteta.</p></div><h3>Mitä profiilin hallintaan kuuluu?</h3><ul><li>Yrityksen kuvauksen, palvelujen ja toiminta-alueiden muokkaaminen.</li><li>Hinnaston, kuvien ja yhteystietojen päivittäminen.</li><li>Profiilin tietojen hallinta varmennetulla yritystunnuksella.</li></ul><h3>Näkyvyys ja arviot</h3><p>Perusprofiili ja hakutuloksissa näkyminen ovat maksuttomia. Vuosimaksu koskee profiilin hallintaa. Maksaminen ei paranna asiakasarvosanaa tai orgaanista hakusijoitusta.</p><p>Yritystietoja kerätään tällä hetkellä julkisista lähteistä. Profiilin lähde ja tarkistuspäivä näytetään avoimesti.</p><button type="button" class="button button-dark" data-action="close-dialog">Selvä</button>');
    } else if (type === 'methodology') {
      openDialog('Mihin vertailu perustuu?', '<h3>Kolme erillistä näkökulmaa</h3><p><strong>Asiakkaiden kokemukset:</strong> lähteeseen yhdistetty arvosana, arvioiden määrä ja toimipiste. Yrityksen itse julkaisema Google-luku merkitään yrityksen ilmoittamaksi. Se ei ole palvelumme varmentama asiakasarvio.</p><p><strong>Tietojen avoimuus:</strong> tarkistuslista hinnastosta, palvelun sisällöstä, lisäkuluista, sopimusehdoista, yrityksen tunnistetiedoista, yhteystiedoista ja palvelulupauksesta. Löytynyt tieto saa yhden pisteen ja osittainen puoli pistettä. Soveltumattomat kohdat poistetaan jakajasta.</p><p><strong>Hintataso:</strong> saman palvelun ja valitun siivoustiheyden julkaistut verolliset tuntihinnat. Pienempi tuntihinta ei yksin osoita parempaa hinta-laatusuhdetta.</p><div class="info-panel">Hintalaatua arvioidaan yhdessä hinnan, asiakkaiden kokemusten ja ehtojen avulla. Avoimuuspisteet kuvaavat julkaistujen tietojen selkeyttä; työn laatu selviää toteutuneista asiakaskokemuksista.</div><h3>Hintapuntarin otos</h3><p>Mediaani näytetään, kun kaupungista ja valitusta palvelusta löytyy vähintään kolme vertailukelpoista yritystä. Jokaiselta yritykseltä otetaan yksi sopiva hinta. Hintapuntari kattaa mukana olevat hinnastot, ei koko alueen markkinaa. Alkaen-hinnat merkitään. Käynti- ja matkakulut eivät sisälly tuntihintojen mediaaniin.</p><h3>Yrityksen tausta</h3><p>Koko perustuu saman yhtiön liikevaihtoon, kannattavuus liikevoittomarginaaliin ja vuosiluku perustamiseen tai rekisteröintiin. Tarkat rajat, luvut, tilikausi ja lähteet avautuvat kortin kolmen pikatiedon rivistä. Ketjun tietoja ei siirretä paikalliselle yrittäjälle.</p><h3>Hakujärjestys</h3><p>Oletuksena yritykset ovat aakkosjärjestyksessä. Voit järjestää tulokset verollisen tuntihinnan tai tietojen avoimuuden mukaan. Puuttuvia ja epävarmoja arvoja ei arvata. Yrityksen maksama profiilin vuosimaksu ei paranna pisteitä tai hakusijoitusta.</p>');
    } else if (type === 'benchmark') {
      var b = state.benchmark;
      var offers = b && b.offers || [];
      var html = '<p>'+escapeHTML(serviceLabel(el.service.value)||'Kaikki palvelut')+' · '+escapeHTML(el.area.value.trim()||'Valitse kaupunki')+' · '+escapeHTML(basisLabel())+'</p>';
      if (b && b.eligible) html += '<div class="info-panel"><strong>Mediaani '+money(b.median)+' €/h</strong><p>'+b.n+' yritystä · vaihteluväli '+money(b.min)+'–'+money(b.max)+' €/h</p></div>';
      else html += '<div class="info-panel">'+escapeHTML(b && b.reason || 'Valitse kaupunki nähdäksesi sen hintatiedot.')+'</div>';
      if (offers.length) html += '<ul class="benchmark-sources">'+offers.map(function(o){return '<li><div><strong>'+escapeHTML(o.name)+'</strong><span>'+escapeHTML(dateLabel(o.checkedAt))+'</span></div><strong>'+(o.isFrom?'alk. ':'')+money(o.amount)+' €/h</strong>'+sourceLink(o.sourceUrl,'Hinnasto')+'</li>';}).join('')+'</ul>';
      html += '<h3>Näin luku lasketaan</h3><p>Hinnat järjestetään pienimmästä suurimpaan. Mediaani on keskimmäinen arvo tai kahden keskimmäisen keskiarvo. Laskennassa on yksi vahvistettu, arvonlisäveron sisältävä tuntihinta yritystä kohti, samalle palvelulle, kaupungille ja siivoustiheydelle.</p><p>Tämä on mukana olevien yritysten hinnasto-otos. Alkaen-hinnat voivat olla ehdollisia. Tuntihinta ei sisällä mahdollisia käynti-, matka- tai muita erillisiä maksuja eikä kotitalousvähennystä.</p>';
      openDialog('Hintapuntarin perusteet',html);
    } else if (type === 'own-reviews') {
      openDialog('Omat, varmennetut asiakasarviot', '<p class="profile-intro">Tavoitteena ovat aidot kokemukset toteutuneesta siivouksesta.</p><div class="info-panel"><strong>Arvioiden vastaanotto valmistellaan erikseen.</strong><p>Tässä vaiheessa palvelu ei vielä vastaanota tai julkaise omia asiakasarvioita. Näkyvät ulkopuoliset arviot pidetään niistä erillään.</p></div><h3>Mitä arvioidaan?</h3><ul><li>Työn jälki ja sovittujen tehtävien toteutuminen.</li><li>Täsmällisyys, yhteydenpito ja ongelmien ratkaisu.</li><li>Toteutunut hinta ja asiakkaan kokema hinta-laatusuhde.</li></ul><h3>Miten kokemus varmistetaan?</h3><p>Arvion yhteys toteutuneeseen palveluun ja arvioijan yhteystieto tarkistetaan yksityisesti. Henkilötiedot, tarkka kotiosoite ja lasku eivät tule julkiseen arvioon. Yritys voi vastata arvioon, mutta maksaminen ei anna oikeutta poistaa asiallista palautetta.</p><p>Varmennustapa, tietosuoja ja moderointikäytännöt julkaistaan ennen keräämisen avaamista.</p>');
    } else if (type === 'privacy') {
      openDialog('Tietosuoja tässä julkaisussa', '<h3>Haku ilman käyttäjätiliä</h3><p>Voit selata ja vertailla yrityksiä ilman kirjautumista. Sivusto ei käytä analytiikkaevästeitä tai markkinointiseurantaa eikä tallenna hakuja tai vertailuvalintoja selaimen pysyvään tallennustilaan.</p><h3>Tarjouspyyntö</h3><p>Lomakkeen tiedot käsitellään selaimessasi sähköpostiluonnoksen muodostamista varten. Sivusto ei lähetä niitä palvelimelle eikä yritykselle. Kun avaat luonnoksen, tiedot siirtyvät valitsemaasi sähköpostiohjelmaan. Lähetät viestin siellä itse.</p><h3>Ulkoiset palvelut</h3><p>Sivusto julkaistaan GitHub Pages -palvelussa, joka toimittaa sivun ja siihen kuuluvat tiedostot. Yritysten sivuille, GitHub-palautteeseen tai sähköpostiohjelmaan siirtyessä sovelletaan myös kyseisen palvelun omia käytäntöjä.</p><h3>Google-arviot</h3><p>Google-linkit avaavat Googlen palvelun. Jos lataat Google-arvioelementin sivulla, selain muodostaa yhteyden Googleen, joka voi käsitellä esimerkiksi IP-osoitettasi ja selaimen teknisiä tietoja. Lataus käynnistyy omasta painalluksestasi. <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Googlen tietosuoja</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Google Mapsin käyttöehdot</a>.</p><h3>Julkiset yritystiedot ja palaute</h3><p>Yritystiedot on koottu profiileissa mainituista julkisista lähteistä. Tietovirheistä voi ilmoittaa sivun alalaidan GitHub-linkin kautta. GitHub-ilmoitus on julkinen: älä lisää siihen omia tai muiden henkilötietoja, asiakastietoja tai tarjouspyyntöjä.</p><div class="info-panel">Asiakastilit, arvioiden lähettäminen ja yritysten maksullinen hallinta avautuvat myöhemmin. Niiden henkilötietojen käsittelyä koskevat tiedot julkaistaan ennen käyttöönottoa.</div>');
    }
  }

  function setupEvents() {
    el.form.addEventListener('submit', function (event) { event.preventDefault(); var exact = state.cities.find(function(city){return normalise(city)===normalise(el.area.value);}); if(exact)el.area.value=exact; closeCities(); applyFilters(); scrollToResults(); });
    el.service.addEventListener('change', applyFilters);
    el.frequency.addEventListener('change', applyFilters);
    el.area.addEventListener('input', openCities);
    el.area.addEventListener('focus', openCities);
    el.area.addEventListener('keydown', function(event){
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();moveCity(event.key==='ArrowDown'?1:-1);}
      else if(event.key==='Enter'&&!el.cityList.hidden&&state.activeCity>=0){event.preventDefault();chooseCity(state.suggestions[state.activeCity]);}
      else if(event.key==='Enter'&&!el.cityList.hidden&&state.suggestions.length===1){event.preventDefault();chooseCity(state.suggestions[0]);}
      else if(event.key==='Escape'){event.preventDefault();closeCities();}
      else if(event.key==='Tab')closeCities();
    });
    el.cityList.addEventListener('pointerdown',function(event){if(event.target.closest('[data-city]'))event.preventDefault();});
    el.clearCity.addEventListener('click',function(){el.area.value='';applyFilters();el.area.focus();openCities();});
    el.keyword.addEventListener('input', applyFilters);
    el.sort.addEventListener('change', applyFilters);
    el.openCompare.addEventListener('click', showComparison);
    document.getElementById('clear-compare').addEventListener('click', function () {
      state.selected.clear(); applyFilters(); announce('Vertailu tyhjennetty.');
    });
    document.addEventListener('change', function (event) {
      if (event.target.matches('[data-compare]')) toggleComparison(event.target.dataset.compare, event.target.checked);
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('.location-field')) closeCities();
      var button = event.target.closest('[data-action], [data-service], [data-open], [data-clear], [data-city], [data-kind]');
      if (!button) return;
      if (button.hasAttribute('data-city')) { chooseCity(button.dataset.city); return; }
      if (button.hasAttribute('data-kind')) { state.kind=button.dataset.kind; document.querySelectorAll('[data-kind]').forEach(function(node){var active=node.dataset.kind===state.kind;node.classList.toggle('is-active',active);node.setAttribute('aria-pressed',String(active));}); applyFilters(); return; }
      if (button.hasAttribute('data-service')) {
        el.service.value = button.dataset.service;
        applyFilters(); scrollToResults(); return;
      }
      if (button.hasAttribute('data-clear')) {
        var field = button.dataset.clear;
        if (field === 'service') el.service.value = '';
        if (field === 'area') el.area.value = '';
        if (field === 'keyword') el.keyword.value = '';
        applyFilters(); return;
      }
      if (button.dataset.open) { showInformation(button.dataset.open); return; }
      switch (button.dataset.action) {
        case 'profile': profile(companyById(button.dataset.id)); break;
        case 'reviews': showReviews(companyById(button.dataset.id)); break;
        case 'live-google': loadLiveGoogle(companyById(button.dataset.id)); break;
        case 'financials': showFinancials(companyById(button.dataset.id)); break;
        case 'evidence': var company=companyById(button.dataset.id); if(company)openDialog(company.name+' — tietojen avoimuus',evidenceMarkup(company)); break;
        case 'quote': showQuote(companyById(button.dataset.id)); break;
        case 'copy-quote': copyQuote(); break;
        case 'remove-compare': toggleComparison(button.dataset.id, false); break;
        case 'clear-filters': clearFilters(); break;
        case 'close-dialog': closeDialog(); break;
        case 'retry': loadCompanies(); break;
      }
    });
    el.modalContent.addEventListener('submit', function (event) {
      if (event.target.id === 'quote-form') { event.preventDefault(); submitQuote(event.target); }
    });
    el.dialog.addEventListener('close', function () {
      document.body.classList.remove('dialog-open');
      el.modalContent.innerHTML = '';
      if (state.lastFocus && state.lastFocus.isConnected) state.lastFocus.focus({ preventScroll: true });
    });
    el.dialog.addEventListener('click', function (event) {
      if (event.target !== el.dialog) return;
      var rect = el.dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
    });
    var menu = document.querySelector('.menu-toggle');
    var nav = document.getElementById('main-nav');
    menu.addEventListener('click', function () {
      var open = menu.getAttribute('aria-expanded') !== 'true';
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Sulje valikko' : 'Avaa valikko');
      nav.classList.toggle('is-open', open);
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a, [data-open]')) {
        menu.setAttribute('aria-expanded', 'false');
        menu.setAttribute('aria-label', 'Avaa valikko');
        nav.classList.remove('is-open');
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open'); menu.setAttribute('aria-expanded', 'false'); menu.setAttribute('aria-label', 'Avaa valikko'); menu.focus();
      }
    });
  }

  function init() {
    el = {
      form: document.getElementById('search-form'),
      service: document.getElementById('service-select'),
      area: document.getElementById('area-input'),
      cityList: document.getElementById('city-suggestions'),
      clearCity: document.getElementById('clear-city'),
      frequency: document.getElementById('frequency-select'),
      frequencyControl: document.getElementById('frequency-control'),
      benchmark: document.getElementById('hintapuntari'),
      keyword: document.getElementById('company-search'),
      sort: document.getElementById('sort-select'),
      grid: document.getElementById('company-grid'),
      count: document.getElementById('results-count'),
      filters: document.getElementById('active-filters'),
      announcement: document.getElementById('live-announcement'),
      compareBar: document.getElementById('compare-bar'),
      compareChips: document.getElementById('compare-chips'),
      openCompare: document.getElementById('open-compare'),
      dialog: document.getElementById('content-dialog'),
      modalTitle: document.getElementById('modal-title'),
      modalContent: document.getElementById('modal-content')
    };
    document.getElementById('current-year').textContent = String(new Date().getFullYear());
    setupEvents();
    loadCompanies();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
