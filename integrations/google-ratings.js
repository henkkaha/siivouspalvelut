/* On-demand Google Places UI Kit. No rating extraction, persistence or crawling. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SiivousGoogleRatings = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var CONFIG_PATH = 'integrations/google-ratings.config.json';
  var idPattern = /^[A-Za-z0-9_-]{10,255}$/;
  var own = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };
  var norm = function (value) { return String(value || '').trim().toLocaleLowerCase('fi'); };
  var messages = {
    disabled: 'Google-arvioiden suora näyttö ei ole vielä käytössä.',
    missing_key: 'Google-yhteyttä ei ole vielä määritetty.',
    origin_not_allowed: 'Google-yhteys ei ole käytössä tässä osoitteessa.',
    unverified_place: 'Yrityksen Google-profiilia ei ole vielä yhdistetty.',
    unknown_company: 'Yrityksen Google-profiilia ei löytynyt.',
    invalid_config: 'Google-yhteyden asetukset on tarkistettava.',
    error: 'Google-arviot eivät latautuneet. Voit avata yrityksen Google-profiilin.',
    timeout: 'Google-arvioiden lataus kesti liian kauan.',
    loading: 'Ladataan Google-arvioita…',
    loaded: ''
  };

  function resolveStatus(config, companyId, origin, options) {
    config = config || {};
    if (config.enabled !== true) return { status: 'disabled' };
    if (typeof config.browserApiKey !== 'string' || !config.browserApiKey.trim()) return { status: 'missing_key' };
    if (!Array.isArray(config.allowedOrigins) || config.allowedOrigins.indexOf(origin) === -1) return { status: 'origin_not_allowed' };
    if (!config.profiles || !own(config.profiles, companyId)) return { status: 'unknown_company' };
    var profile = config.profiles[companyId];
    if (!profile || profile.mappingVerified !== true) return { status: 'unverified_place' };
    if (!idPattern.test(profile.placeId || '') || !profile.locationLabel || !profile.verificationSourceUrl || !profile.verifiedAt) return { status: 'invalid_config' };
    var cities = Array.isArray(profile.scopeCities) ? profile.scopeCities : [];
    var city = options && options.city;
    return {
      status: 'ready', placeId: profile.placeId, locationLabel: profile.locationLabel,
      scopeCities: cities.slice(), scopeMismatch: Boolean(city && cities.length && !cities.some(function (item) { return norm(item) === norm(city); }))
    };
  }

  function loadGoogleLibrary(win, doc, config) {
    if (win.google && win.google.maps && typeof win.google.maps.importLibrary === 'function') return win.google.maps.importLibrary('places');
    return new Promise(function (resolve, reject) {
      var callback = '__siivousGooglePlacesReady';
      var script = doc.createElement('script');
      var settled = false;
      var timer = win.setTimeout(function () { finish(new Error('timeout')); }, 15000);
      function finish(error) {
        if (settled) return;
        settled = true;
        win.clearTimeout(timer);
        // Keep a harmless callback for a late Google script; never retry implicitly.
        win[callback] = function () {};
        script.onerror = null;
        if (error) { script.remove(); reject(error); }
        else resolve();
      }
      win[callback] = function () {
        if (!(win.google && win.google.maps && typeof win.google.maps.importLibrary === 'function')) return finish(new Error('library_unavailable'));
        Promise.resolve(win.google.maps.importLibrary('places')).then(function () { finish(); }, finish);
      };
      var url = new URL('https://maps.googleapis.com/maps/api/js');
      url.searchParams.set('key', config.browserApiKey.trim());
      url.searchParams.set('loading', 'async');
      url.searchParams.set('libraries', 'places');
      url.searchParams.set('v', 'weekly');
      url.searchParams.set('language', 'fi');
      url.searchParams.set('region', 'FI');
      url.searchParams.set('callback', callback);
      script.src = url.href;
      script.async = true;
      script.onerror = function () { finish(new Error('library_unavailable')); };
      doc.head.appendChild(script);
    });
  }

  function create(config, dependencies) {
    dependencies = dependencies || {};
    var win = dependencies.window || root;
    var doc = dependencies.document || win.document;
    var origin = dependencies.origin || (win.location && win.location.origin) || '';
    var loadLibrary = dependencies.loadLibrary || function () { return loadGoogleLibrary(win, doc, config); };
    var libraryPromise;
    var mounts = new WeakMap();
    function status(companyId, options) { return resolveStatus(config, companyId, origin, options); }
    function showMessage(container, code) {
      container.replaceChildren();
      var p = doc.createElement('p');
      p.className = 'google-live-message';
      p.setAttribute('role', 'status');
      p.textContent = messages[code] || messages.error;
      container.appendChild(p);
    }
    function mount(container, companyId, options) {
      var current = status(companyId, options);
      if (!container || typeof container.replaceChildren !== 'function') return Promise.resolve({ status: 'invalid_container' });
      if (current.status !== 'ready') {
        showMessage(container, current.status);
        return Promise.resolve(current);
      }
      // Reusing a connected widget never triggers a second billable request.
      var old = mounts.get(container);
      if (old && old.companyId === companyId && (!old.widget || container.contains(old.widget))) return old.promise;
      showMessage(container, 'loading');
      container.classList.add('google-live-ratings');
      container.setAttribute('aria-busy', 'true');
      if (!libraryPromise) libraryPromise = Promise.resolve().then(loadLibrary);
      var entry = { companyId: companyId, widget: null, promise: null };
      var promise = libraryPromise.then(function () {
        if (mounts.get(container) !== entry) return { status: 'cancelled' };
        if (container.isConnected === false) return { status: 'cancelled' };
        return new Promise(function (resolve) {
          var widget = doc.createElement('gmp-place-details-compact');
          var request = doc.createElement('gmp-place-details-place-request');
          var rating = doc.createElement('gmp-place-rating');
          var attribution = doc.createElement('gmp-place-attribution');
          var label = doc.createElement('p');
          var settled = false;
          var timer;
          entry.widget = widget;
          widget.setAttribute('orientation', 'horizontal');
          widget.setAttribute('truncation-preferred', '');
          request.setAttribute('place', current.placeId);
          attribution.setAttribute('light-scheme-color', 'black');
          attribution.setAttribute('dark-scheme-color', 'white');
          widget.append(request, rating, attribution);
          label.className = 'google-live-location';
          label.textContent = current.locationLabel + (current.scopeMismatch ? ' · tämän toimipisteen arviot' : '');
          function finish(code) {
            if (settled) return;
            settled = true;
            win.clearTimeout(timer);
            widget.removeEventListener('gmp-load', loaded);
            widget.removeEventListener('gmp-error', failed);
            if (mounts.get(container) === entry) {
              container.setAttribute('aria-busy', 'false');
              if (code !== 'loaded') showMessage(container, code);
            }
            resolve({ status: code, companyId: companyId, locationLabel: current.locationLabel, scopeMismatch: current.scopeMismatch });
          }
          function loaded() { finish('loaded'); }
          function failed() { finish('error'); }
          widget.addEventListener('gmp-load', loaded);
          widget.addEventListener('gmp-error', failed);
          timer = win.setTimeout(function () { finish('timeout'); }, 15000);
          container.replaceChildren(label, widget);
          // Google renders its own rating/count, links and attribution. Do not read
          // shadow DOM, element.place.rating, review text, or persisted snapshots.
        });
      }).catch(function () {
        container.setAttribute('aria-busy', 'false');
        showMessage(container, 'error');
        return { status: 'error' };
      });
      entry.promise = promise;
      mounts.set(container, entry);
      return promise;
    }
    return { status: status, mount: mount };
  }

  async function load(configPath, dependencies) {
    dependencies = dependencies || {};
    var win = dependencies.window || root;
    var fetcher = dependencies.fetch || win.fetch.bind(win);
    var base = win.location && win.location.href;
    var url = new URL(configPath || CONFIG_PATH, base);
    if (url.origin !== new URL(base).origin) throw new Error('Google settings must be same-origin');
    var response = await fetcher(url.href, { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('Google settings unavailable');
    return create(await response.json(), dependencies);
  }

  return { create: create, load: load, resolveStatus: resolveStatus };
}));
