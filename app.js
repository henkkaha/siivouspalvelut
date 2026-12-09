(function () {
  'use strict';

  var services = {
    kotisiivous: 'Kotisiivous',
    muuttosiivous: 'Muuttosiivous',
    ikkunanpesu: 'Ikkunanpesu',
    toimistosiivous: 'Toimistosiivous',
    taloyhtiosiivous: 'Taloyhtiösiivous'
  };
  var state = { companies: [], selected: new Set(), loaded: false, lastFocus: null };
  var el = {};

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
  function hasPrice(company) { return typeof company.price === 'number' && Number.isFinite(company.price) && company.price > 0; }
  function priceLabel(company) {
    return hasPrice(company) ? company.price.toLocaleString('fi-FI', { maximumFractionDigits: 2 }) + ' ' + (company.priceUnit || '€/h') : 'Pyydä tarjous';
  }
  function companyById(id) { return state.companies.find(function (company) { return company.id === String(id); }); }
  function announce(message) { el.announcement.textContent = message; }
  function initials(company) {
    return company.logoInitials || company.name.split(/\s+/).slice(0, 2).map(function (word) { return word[0]; }).join('');
  }
  function scrollToResults() {
    document.getElementById('yritykset').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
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
      var areas = Array.from(new Set(state.companies.flatMap(function (company) { return company.areas; }))).sort(function (a, b) { return a.localeCompare(b, 'fi'); });
      document.getElementById('available-cities').innerHTML = areas.map(function (area) { return '<option value="' + escapeHTML(area) + '"></option>'; }).join('');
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
    var area = normalise(el.area.value);
    var keyword = normalise(el.keyword.value);
    var filtered = state.companies.filter(function (company) {
      var serviceMatch = !service || company.services.includes(service);
      var areaMatch = !area || company.areas.some(function (place) {
        var known = normalise(place);
        return known === 'koko suomi' || known.includes(area);
      });
      return serviceMatch && areaMatch && (!keyword || normalise(company.name).includes(keyword));
    });
    filtered.sort(function (a, b) {
      if (el.sort.value === 'price') {
        if (hasPrice(a) && !hasPrice(b)) return -1;
        if (!hasPrice(a) && hasPrice(b)) return 1;
        if (hasPrice(a) && hasPrice(b) && a.price !== b.price) return a.price - b.price;
      }
      return a.name.localeCompare(b.name, 'fi');
    });
    el.count.innerHTML = filtered.length + ' ' + (filtered.length === 1 ? 'yritys' : 'yritystä') + '<span>Yrityslista täydentyy</span>';
    var tags = [];
    if (service) tags.push('<button class="filter-tag" type="button" data-clear="service">' + escapeHTML(serviceLabel(service)) + '<span aria-hidden="true">×</span><span class="sr-only">Poista palvelurajaus</span></button>');
    if (area) tags.push('<button class="filter-tag" type="button" data-clear="area">' + escapeHTML(el.area.value.trim()) + '<span aria-hidden="true">×</span><span class="sr-only">Poista aluerajaus</span></button>');
    if (keyword) tags.push('<button class="filter-tag" type="button" data-clear="keyword">' + escapeHTML(el.keyword.value.trim()) + '<span aria-hidden="true">×</span><span class="sr-only">Poista nimihaku</span></button>');
    if (tags.length > 1) tags.push('<button class="clear-filters" type="button" data-action="clear-filters">Poista rajaukset</button>');
    el.filters.innerHTML = tags.join('');
    if (!filtered.length) {
      el.grid.innerHTML = '<div class="empty-state"><h3>Sopivia yrityksiä ei vielä löytynyt.</h3><p>Kokeile toista kaupunkia tai laajempaa palveluhakua. Ensimmäisen julkaisun yrityslista ei vielä kata koko Suomea.</p><button class="button button-dark" type="button" data-action="clear-filters">Näytä kaikki yritykset <span aria-hidden="true"><svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></span></button></div>';
    } else {
      el.grid.innerHTML = filtered.map(renderCard).join('');
    }
    updateComparison();
  }

  function renderCard(company) {
    var selected = state.selected.has(company.id);
    var checked = dateLabel(company.checkedAt);
    var places = company.areas.slice(0, 3).join(', ');
    if (company.areas.length > 3) places += ' +' + (company.areas.length - 3);
    return '<article class="company-card' + (selected ? ' is-selected' : '') + '">' +
      '<div class="card-top"><div class="company-monogram" aria-hidden="true">' + escapeHTML(initials(company)) + '</div><div><h3 class="card-title"><button type="button" data-action="profile" data-id="' + escapeHTML(company.id) + '">' + escapeHTML(company.name) + '</button></h3><p class="card-type">Julkinen yritysprofiili</p></div></div>' +
      '<div class="card-body"><p class="card-description">' + escapeHTML(company.description || 'Tutustu yrityksen palveluihin ja toiminta-alueisiin.') + '</p>' +
      '<div class="service-tags">' + company.services.slice(0, 4).map(function (service) { return '<span class="service-tag">' + escapeHTML(serviceLabel(service)) + '</span>'; }).join('') + '</div>' +
      '<p class="card-location"><svg aria-hidden="true" viewBox="0 0 16 19"><path d="M14 7c0 4-6 10-6 10S2 11 2 7a6 6 0 1 1 12 0Z"/><circle cx="8" cy="7" r="2"/></svg><span>' + escapeHTML(places || 'Tarkista toiminta-alue yritykseltä') + '</span></p>' +
      '<div class="card-metrics"><div><span class="card-metric-label">Hintatieto</span><span class="card-metric-value' + (hasPrice(company) ? ' has-price' : '') + '">' + escapeHTML(priceLabel(company)) + '</span>' + (hasPrice(company) && company.priceNote ? '<p class="card-metric-note">' + escapeHTML(company.priceNote) + '</p>' : '') + '</div>' +
      '<div><span class="card-metric-label">Asiakasarviot</span><span class="card-metric-value">Avautuvat myöhemmin</span></div></div></div>' +
      '<div class="card-actions"><button type="button" class="card-profile" data-action="profile" data-id="' + escapeHTML(company.id) + '">Tutustu yritykseen <span aria-hidden="true"><svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></span></button><label class="compare-label"><input type="checkbox" data-compare="' + escapeHTML(company.id) + '" ' + (selected ? 'checked ' : '') + ((!selected && state.selected.size >= 3) ? 'disabled ' : '') + 'aria-label="Lisää ' + escapeHTML(company.name) + ' vertailuun">Vertailuun</label></div>' +
      '<p class="card-source">' + (checked ? 'Julkiset tiedot tarkistettu ' + escapeHTML(checked) : 'Tiedot yrityksen julkisilta verkkosivuilta') + '</p></article>';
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
  function profile(company) {
    if (!company) return;
    var website = safeURL(company.website);
    var email = emailFor(company);
    var phone = phoneFor(company);
    var source = sourceURL(company);
    var checked = dateLabel(company.checkedAt);
    var actions = '';
    if (email) actions += '<button type="button" class="button button-dark" data-action="quote" data-id="' + escapeHTML(company.id) + '">Valmistele tarjouspyyntö <span aria-hidden="true"><svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></span></button>';
    if (phone) actions += '<a class="button button-outline" href="tel:' + escapeHTML(phone) + '">Soita ' + escapeHTML(company.phone) + '</a>';
    if (website) actions += '<a class="button button-outline" href="' + escapeHTML(website) + '" target="_blank" rel="noopener noreferrer">Yrityksen verkkosivuille <span aria-hidden="true"><svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></span></a>';
    var content = '<p class="profile-intro">' + escapeHTML(company.description || '') + '</p>' +
      '<dl class="profile-summary"><div><dt>Palvelut</dt><dd>' + company.services.map(function (key) { return escapeHTML(serviceLabel(key)); }).join('<br>') + '</dd></div>' +
      '<div><dt>Toiminta-alueet</dt><dd>' + escapeHTML(company.areas.join(', ') || 'Varmista yritykseltä') + '</dd></div>' +
      '<div><dt>Hinta</dt><dd>' + escapeHTML(priceLabel(company)) + '</dd>' + (company.priceNote && hasPrice(company) ? '<p class="card-metric-note">' + escapeHTML(company.priceNote) + '</p>' : '') + '</div>' +
      '<div><dt>Asiakasarviot</dt><dd>Avautuvat myöhemmin</dd></div></dl>' +
      '<h3>Yhteys suoraan yritykseen</h3><p>Varmista yritykseltä saatavuus, tarkka palvelusisältö ja kokonaishinta. Sopimus syntyy sinun ja valitsemasi yrityksen välille.</p>' +
      '<div class="profile-contact">' + actions + '</div>' +
      (email ? '<p>Tarjouspyyntö avataan luonnoksena omaan sähköpostiohjelmaasi. Tarkistat ja lähetät viestin siellä itse.</p>' : '<p>Yrityksen julkista sähköpostiosoitetta ei ole vahvistettu tähän profiiliin. Voit soittaa tai käyttää yrityksen omaa yhteydenottolomaketta sen verkkosivulla.</p>') +
      '<p class="profile-source">Profiili on koottu julkisista tiedoista' + (checked ? '. Tiedot tarkistettu ' + escapeHTML(checked) : '') + '. ' + (source ? '<a href="' + escapeHTML(source) + '" target="_blank" rel="noopener noreferrer">Katso alkuperäinen lähde <svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></a>' : '') + '<br>Yrityslistan tiedot eivät ole laatutodistus tai lupaus palvelun saatavuudesta.</p>';
    openDialog(company.name, content);
  }

  function showComparison() {
    var companies = Array.from(state.selected).map(companyById).filter(Boolean);
    if (companies.length < 2) return;
    var rows = [
      ['Palvelut', function (company) { return company.services.map(function (key) { return escapeHTML(serviceLabel(key)); }).join('<br>'); }],
      ['Toiminta-alueet', function (company) { return escapeHTML(company.areas.join(', ')); }],
      ['Hintatieto', function (company) { return '<strong>' + escapeHTML(priceLabel(company)) + '</strong>' + (hasPrice(company) && company.priceNote ? '<br>' + escapeHTML(company.priceNote) : ''); }],
      ['Asiakasarviot', function () { return 'Avautuvat myöhemmin'; }],
      ['Tietojen tarkistus', function (company) { return escapeHTML(dateLabel(company.checkedAt) || 'Julkiset verkkosivut'); }],
      ['Yhteydenotto', function (company) { return '<button type="button" class="button button-dark" data-action="profile" data-id="' + escapeHTML(company.id) + '">Avaa profiili <svg class="icon-arrow" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 15 15 5M5 5h10v10"/></svg></button>'; }]
    ];
    var html = '<p class="comparison-note">Vertailussa näkyvät yritysten julkiset tiedot. Pienellä näytöllä voit vierittää taulukkoa sivusuunnassa.</p><div class="comparison-scroller" tabindex="0" role="region" aria-label="Yritysten vertailutaulukko"><table class="comparison-table"><thead><tr><th scope="col">Vertailutieto</th>' +
      companies.map(function (company) { return '<th scope="col">' + escapeHTML(company.name) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (row) { return '<tr><th scope="row">' + row[0] + '</th>' + companies.map(function (company) { return '<td>' + row[1](company) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><div class="info-panel">Tuntihinta ei yksin kerro kokonaishintaa. Varmista tarjouksesta myös minimiveloitus, matkat, aineet ja välineet sekä mahdolliset lisäkulut.</div>';
    openDialog('Sinun yritysvertailusi', html, true);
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
      openDialog('Näin vertailu toimii', '<h3>Haku ja järjestys</h3><p>Haku rajaa yrityksiä valitsemasi palvelun, kaupungin ja mahdollisen nimihaun perusteella. Oletusjärjestys on aakkosellinen. Hintajärjestyksessä numeerisen hintatiedon sisältävät yritykset näkyvät ensin, pienimmästä suurimpaan. Puuttuvaa hintaa ei arvioida.</p><h3>Tietojen alkuperä</h3><p>Palvelut, toiminta-alueet ja yhteystiedot kootaan yritysten julkisilta verkkosivuilta. Profiilissa näytetään lähde ja tarkistuspäivä. Yrityslista täydentyy, eikä ensimmäinen julkaisu kata koko markkinaa.</p><h3>Asiakasarviot ja laatupisteet</h3><p>Arvostelujärjestelmä ei ole vielä avoinna. Siksi yrityksille ei näytetä tekaistuja tähtiä, arvosanoja tai suositusjärjestystä. Arviointiperusteet ja kokemusten varmennustapa julkaistaan ennen arvostelujen avaamista.</p><div class="info-panel">Yrityksen oma markkinointiteksti ei ole näyttö työn laadusta. Hintatieto, palvelusisältö ja asiakkaiden kokemukset käsitellään erillisinä tietoina.</div><h3>Sinä valitset vastaanottajan</h3><p>Selaaminen ei lähetä yhteystietojasi yrityksille. Sähköpostiluonnos avataan yhdelle itse valitsemallesi yritykselle. Vasta sinä lähetät viestin omasta sähköpostistasi.</p><h3>Yritysten vuosimaksu</h3><p>Suunniteltu 50 euron vuosimaksu koskee profiilin hallintaa. Se ei tuo yritykselle parempaa arvosanaa tai etusijaa hakutuloksissa.</p>');
    } else if (type === 'privacy') {
      openDialog('Tietosuoja tässä julkaisussa', '<h3>Haku ilman käyttäjätiliä</h3><p>Voit selata ja vertailla yrityksiä ilman kirjautumista. Sivusto ei käytä analytiikkaevästeitä tai markkinointiseurantaa eikä tallenna hakuja tai vertailuvalintoja selaimen pysyvään tallennustilaan.</p><h3>Tarjouspyyntö</h3><p>Lomakkeen tiedot käsitellään selaimessasi sähköpostiluonnoksen muodostamista varten. Sivusto ei lähetä niitä palvelimelle eikä yritykselle. Kun avaat luonnoksen, tiedot siirtyvät valitsemaasi sähköpostiohjelmaan. Lähetät viestin siellä itse.</p><h3>Ulkoiset palvelut</h3><p>Sivusto julkaistaan GitHub Pages -palvelussa, joka toimittaa sivun ja siihen kuuluvat tiedostot. Yritysten sivuille, GitHub-palautteeseen tai sähköpostiohjelmaan siirtyessä sovelletaan myös kyseisen palvelun omia käytäntöjä.</p><h3>Julkiset yritystiedot ja palaute</h3><p>Yritystiedot on koottu profiileissa mainituista julkisista lähteistä. Tietovirheistä voi ilmoittaa sivun alalaidan GitHub-linkin kautta. GitHub-ilmoitus on julkinen: älä lisää siihen omia tai muiden henkilötietoja, asiakastietoja tai tarjouspyyntöjä.</p><div class="info-panel">Asiakastilit, arvioiden lähettäminen ja yritysten maksullinen hallinta avautuvat myöhemmin. Niiden henkilötietojen käsittelyä koskevat tiedot julkaistaan ennen käyttöönottoa.</div>');
    }
  }

  function setupEvents() {
    el.form.addEventListener('submit', function (event) { event.preventDefault(); applyFilters(); scrollToResults(); });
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
      var button = event.target.closest('[data-action], [data-service], [data-open], [data-clear]');
      if (!button) return;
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
      if (event.target.closest('a')) {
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
