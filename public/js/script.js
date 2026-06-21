(function(){
  'use strict';

  var DISEASE_SH = 'https://disease.sh/v3/covid-19';
  var ENDPOINTS = {
    global: DISEASE_SH + '/all',
    countries: DISEASE_SH + '/countries?sort=cases',
    historical: DISEASE_SH + '/historical/all?lastdays=max',
    indiaCountry: DISEASE_SH + '/countries/India',
    indiaStates: '/api/india-states' // relayed server-side; covid19india.org has no CORS headers
  };

  var STATE_NAMES = {
    AN:'Andaman and Nicobar Islands', AP:'Andhra Pradesh', AR:'Arunachal Pradesh', AS:'Assam',
    BR:'Bihar', CH:'Chandigarh', CT:'Chhattisgarh', DL:'Delhi',
    DN:'Dadra and Nagar Haveli and Daman and Diu', GA:'Goa', GJ:'Gujarat', HP:'Himachal Pradesh',
    HR:'Haryana', JH:'Jharkhand', JK:'Jammu and Kashmir', KA:'Karnataka', KL:'Kerala',
    LA:'Ladakh', LD:'Lakshadweep', MH:'Maharashtra', ML:'Meghalaya', MN:'Manipur',
    MP:'Madhya Pradesh', MZ:'Mizoram', NL:'Nagaland', OR:'Odisha', PB:'Punjab',
    PY:'Puducherry', RJ:'Rajasthan', SK:'Sikkim', TG:'Telangana', TN:'Tamil Nadu',
    TR:'Tripura', UP:'Uttar Pradesh', UT:'Uttarakhand', WB:'West Bengal'
  };

  var STORAGE_KEY = 'covid-dashboard-theme';
  var REFRESH_SECONDS = 45;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var charts = { trend: null, country: null, state: null };
  var countriesCache = [];
  var rawHistorical = null;
  var indiaStatesCache = null;
  var globalRange = 'daily';
  var indiaRange = 'daily';
  var searchPaused = false;
  var countdownId = null;

  /* ---------- theme preference ---------- */
  function getPref(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (e) { return fallback; }
  }
  function setPref(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  /* ---------- formatting ---------- */
  function fmt(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '–';
    return Math.round(Number(n)).toLocaleString('en-US');
  }
  function pct(part, total) {
    return total > 0 ? ((part / total) * 100).toFixed(1) : '0.0';
  }
  function countUp(el, value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      el.textContent = '–';
      return;
    }
    if (reduceMotion) { el.textContent = fmt(value); return; }
    var duration = 700, start = performance.now(), target = Number(value);
    function tick(now) {
      var progress = Math.min((now - start) / duration, 1);
      el.textContent = fmt(target * progress);
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- fetch ---------- */
  async function fetchJSON(url, timeout) {
    var controller = new AbortController();
    var id = setTimeout(function(){ controller.abort(); }, timeout || 12000);
    try {
      var res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(id);
    }
  }

  /* ---------- stat cards ---------- */
  function renderStatCards(container, items) {
    container.innerHTML = items.map(function(i){
      return '<div class="stat-card" data-type="' + i.type + '">' +
        '<span class="stat-label">' + i.label + '</span>' +
        '<span class="stat-value mono"></span>' +
        '<span class="stat-caption">' + i.caption + '</span>' +
        '</div>';
    }).join('');
    var cards = container.querySelectorAll('.stat-card');
    cards.forEach(function(card, idx){
      countUp(card.querySelector('.stat-value'), items[idx].value);
    });
  }

  function overviewItems(data) {
    return [
      { type:'cases', label:'Total Cases', value:data.cases, caption:'+' + fmt(data.todayCases) + ' today' },
      { type:'active', label:'Active Cases', value:data.active, caption:'Currently infected' },
      { type:'recovered', label:'Recovered', value:data.recovered, caption: pct(data.recovered, data.cases) + '% of total' },
      { type:'deaths', label:'Deaths', value:data.deaths, caption: pct(data.deaths, data.cases) + '% fatality rate' }
    ];
  }

  function renderMovement(data) {
    document.getElementById('todayCases').textContent = '+' + fmt(data.todayCases);
    document.getElementById('todayRecovered').textContent = '+' + fmt(data.todayRecovered);
    document.getElementById('todayCasesBar').style.width = pct(data.todayCases, data.cases) + '%';
    document.getElementById('todayRecoveredBar').style.width = pct(data.todayRecovered, data.cases) + '%';
  }

  /* ---------- ticker ---------- */
  function updateTicker(g) {
    var updated = new Date(g.updated).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
    var text = 'GLOBAL CASES ' + fmt(g.cases) + '   ·   ACTIVE ' + fmt(g.active) +
      '   ·   RECOVERED ' + fmt(g.recovered) + '   ·   DEATHS ' + fmt(g.deaths) +
      '   ·   SOURCE DATA AS OF ' + updated + '        ';
    document.getElementById('ticker').textContent = text + text;
  }

  /* ---------- charts ---------- */
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  function baseChartOptions(showLegend) {
    var text = cssVar('--ink'), grid = cssVar('--border');
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: !!showLegend, labels: { color: text } },
        tooltip: { callbacks: { label: function(ctx){ return ctx.dataset.label + ': ' + fmt(ctx.raw); } } }
      },
      scales: {
        x: { ticks: { color: text }, grid: { color: grid } },
        y: { beginAtZero: true, ticks: { color: text, callback: fmt }, grid: { color: grid } }
      }
    };
  }
  function refreshChartTheme(chart, showLegend) {
    if (!chart) return;
    var opts = baseChartOptions(showLegend);
    chart.options.plugins.legend.labels.color = opts.plugins.legend.labels.color;
    chart.options.scales.x.ticks.color = opts.scales.x.ticks.color;
    chart.options.scales.x.grid.color = opts.scales.x.grid.color;
    chart.options.scales.y.ticks.color = opts.scales.y.ticks.color;
    chart.options.scales.y.grid.color = opts.scales.y.grid.color;
    chart.update();
  }

  // Pick the most recent `count` dates, then thin them out to one per `step`
  // days so "weekly"/"monthly" views show a longer span without huge datasets.
  function sampleDates(allDates, count, step) {
    var slice = allDates.slice(-count);
    if (step <= 1) return slice;
    var picked = [];
    for (var i = slice.length - 1; i >= 0; i -= step) picked.unshift(slice[i]);
    return picked;
  }

  function rangeToSample(allDates, range) {
    if (range === 'weekly') return sampleDates(allDates, 180, 7);
    if (range === 'monthly') return sampleDates(allDates, allDates.length, 30);
    return sampleDates(allDates, 14, 1);
  }

  function renderTrendChart() {
    if (!rawHistorical) return;
    var allDates = Object.keys(rawHistorical.cases || {});
    var dates = rangeToSample(allDates, globalRange);
    var labels = dates.map(function(d){
      return new Date(d).toLocaleDateString('en-US', { month:'short', day:'numeric', year: globalRange === 'monthly' ? '2-digit' : undefined });
    });
    var pick = function(series){ return dates.map(function(d){ return series[d]; }); };
    var ctx = document.getElementById('trendChart').getContext('2d');
    if (charts.trend) charts.trend.destroy();
    charts.trend = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          { label:'Cases', data:pick(rawHistorical.cases||{}), borderColor:cssVar('--accent-cases'), backgroundColor:'transparent', tension:.3 },
          { label:'Recovered', data:pick(rawHistorical.recovered||{}), borderColor:cssVar('--accent-recovered'), backgroundColor:'transparent', tension:.3 },
          { label:'Deaths', data:pick(rawHistorical.deaths||{}), borderColor:cssVar('--accent-deaths'), backgroundColor:'transparent', tension:.3 }
        ]
      },
      options: baseChartOptions(true)
    });
  }

  function renderCountryChart(list) {
    var ctx = document.getElementById('countryChart').getContext('2d');
    if (charts.country) charts.country.destroy();
    charts.country = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: list.map(function(c){ return c.country; }),
        datasets: [{ label:'Confirmed Cases', data:list.map(function(c){ return c.cases; }), backgroundColor:cssVar('--accent-cases') }]
      },
      options: baseChartOptions(false)
    });
  }

  /* ---------- country table ---------- */
  function renderCountryTable(list) {
    var tbody = document.getElementById('countryTableBody');
    tbody.innerHTML = list.slice(0, 25).map(function(c){
      var flag = (c.countryInfo && c.countryInfo.flag) ? c.countryInfo.flag : '';
      return '<tr>' +
        '<td>' + (flag ? '<img class="flag" src="' + flag + '" alt="">' : '') + c.country + '</td>' +
        '<td class="mono">' + fmt(c.cases) + '</td>' +
        '<td class="mono">' + fmt(c.active) + '</td>' +
        '<td class="mono">' + fmt(c.recovered) + '</td>' +
        '<td class="mono">' + fmt(c.deaths) + '</td>' +
        '</tr>';
    }).join('');
  }

  /* ---------- India: state & district breakdown ---------- */
  function deltaFor(node, range) {
    if (!node) return 0;
    if (range === 'weekly') return (node.delta7 && node.delta7.confirmed) || 0;
    if (range === 'monthly') return (node.delta21_14 && node.delta21_14.confirmed) || 0;
    return (node.delta && node.delta.confirmed) || 0;
  }
  function rangeLabel(range) {
    return range === 'weekly' ? 'weekly' : (range === 'monthly' ? 'monthly' : 'daily');
  }

  function stateRows() {
    if (!indiaStatesCache) return [];
    return Object.keys(indiaStatesCache)
      .filter(function(code){ return code !== 'TT' && STATE_NAMES[code]; })
      .map(function(code){
        var s = indiaStatesCache[code];
        var t = s.total || {};
        return {
          code: code,
          name: STATE_NAMES[code],
          confirmed: t.confirmed || 0,
          recovered: t.recovered || 0,
          deaths: t.deceased || 0,
          active: (t.confirmed || 0) - (t.recovered || 0) - (t.deceased || 0),
          change: deltaFor(s, indiaRange)
        };
      })
      .sort(function(a, b){ return b.confirmed - a.confirmed; });
  }

  function renderStateChart(rows) {
    var top = rows.slice().sort(function(a, b){ return b.change - a.change; }).slice(0, 10);
    var ctx = document.getElementById('stateChart').getContext('2d');
    if (charts.state) charts.state.destroy();
    charts.state = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: top.map(function(s){ return s.name; }),
        datasets: [{ label:'Change (' + rangeLabel(indiaRange) + ')', data: top.map(function(s){ return s.change; }), backgroundColor: cssVar('--accent-active') }]
      },
      options: baseChartOptions(false)
    });
  }

  function renderStateTable(rows) {
    var tbody = document.getElementById('stateTableBody');
    tbody.innerHTML = rows.map(function(s){
      return '<tr data-code="' + s.code + '">' +
        '<td>' + s.name + '</td>' +
        '<td class="mono">' + fmt(s.confirmed) + '</td>' +
        '<td class="mono">' + fmt(s.active) + '</td>' +
        '<td class="mono">' + fmt(s.recovered) + '</td>' +
        '<td class="mono">' + fmt(s.deaths) + '</td>' +
        '<td class="mono">+' + fmt(s.change) + '</td>' +
        '</tr>';
    }).join('');
  }

  function renderIndiaStates() {
    if (!indiaStatesCache) return;
    document.getElementById('stateChangeHead').textContent = 'Change (' + rangeLabel(indiaRange) + ')';
    document.getElementById('districtChangeHead').textContent = 'Change (' + rangeLabel(indiaRange) + ')';
    var rows = stateRows();
    renderStateTable(rows);
    renderStateChart(rows);
    renderDistrictTable();
  }

  function populateStateSelect() {
    var select = document.getElementById('stateSelect');
    if (!indiaStatesCache || select.options.length) return;
    var codes = Object.keys(indiaStatesCache).filter(function(c){ return c !== 'TT' && STATE_NAMES[c]; });
    codes.sort(function(a, b){ return STATE_NAMES[a].localeCompare(STATE_NAMES[b]); });
    select.innerHTML = codes.map(function(c){ return '<option value="' + c + '">' + STATE_NAMES[c] + '</option>'; }).join('');
    select.value = codes.indexOf('MH') !== -1 ? 'MH' : codes[0];
  }

  function renderDistrictTable() {
    var select = document.getElementById('stateSelect');
    var code = select.value;
    var state = indiaStatesCache && indiaStatesCache[code];
    var tbody = document.getElementById('districtTableBody');
    if (!state || !state.districts) { tbody.innerHTML = ''; return; }
    var rows = Object.keys(state.districts).map(function(name){
      var d = state.districts[name];
      var t = d.total || {};
      return { name: name, confirmed: t.confirmed || 0, recovered: t.recovered || 0, deaths: t.deceased || 0, change: deltaFor(d, indiaRange) };
    }).sort(function(a, b){ return b.confirmed - a.confirmed; });
    tbody.innerHTML = rows.map(function(d){
      return '<tr>' +
        '<td>' + d.name + '</td>' +
        '<td class="mono">' + fmt(d.confirmed) + '</td>' +
        '<td class="mono">' + fmt(d.recovered) + '</td>' +
        '<td class="mono">' + fmt(d.deaths) + '</td>' +
        '<td class="mono">+' + fmt(d.change) + '</td>' +
        '</tr>';
    }).join('');
  }

  /* ---------- theme ---------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.getElementById('darkToggle').textContent = theme === 'dark' ? '☀' : '🌙';
    refreshChartTheme(charts.trend, true);
    refreshChartTheme(charts.country, false);
    refreshChartTheme(charts.state, false);
  }

  /* ---------- view tabs ---------- */
  function switchView(view) {
    document.getElementById('viewGlobal').hidden = view !== 'global';
    document.getElementById('viewIndia').hidden = view !== 'india';
    document.getElementById('tabGlobal').classList.toggle('active', view === 'global');
    document.getElementById('tabGlobal').setAttribute('aria-selected', view === 'global');
    document.getElementById('tabIndia').classList.toggle('active', view === 'india');
    document.getElementById('tabIndia').setAttribute('aria-selected', view === 'india');
  }

  /* ---------- time filters ---------- */
  function bindTimeFilter(group, onChange) {
    group.querySelectorAll('.filter-btn').forEach(function(btn){
      btn.addEventListener('click', function(){
        group.querySelectorAll('.filter-btn').forEach(function(b){ b.classList.remove('active'); });
        btn.classList.add('active');
        onChange(btn.getAttribute('data-range'));
      });
    });
  }

  /* ---------- data load + render ---------- */
  async function loadAndRender() {
    var results = await Promise.allSettled([
      fetchJSON(ENDPOINTS.global),
      fetchJSON(ENDPOINTS.countries),
      fetchJSON(ENDPOINTS.historical),
      fetchJSON(ENDPOINTS.indiaCountry),
      fetchJSON(ENDPOINTS.indiaStates)
    ]);
    var globalR = results[0], countriesR = results[1], historicalR = results[2], indiaCountryR = results[3], indiaStatesR = results[4];
    var failures = [];

    if (globalR.status === 'fulfilled') {
      renderStatCards(document.getElementById('globalStats'), overviewItems(globalR.value));
      renderMovement(globalR.value);
      updateTicker(globalR.value);
      document.getElementById('lastUpdated').textContent = 'Source data as of ' + new Date(globalR.value.updated).toLocaleString();
    } else { failures.push('global figures'); }

    if (countriesR.status === 'fulfilled' && Array.isArray(countriesR.value)) {
      countriesCache = countriesR.value.slice().sort(function(a,b){ return b.cases - a.cases; });
      renderCountryTable(countriesCache);
      renderCountryChart(countriesCache.slice(0, 10));
    } else { failures.push('country comparison'); }

    if (historicalR.status === 'fulfilled') {
      rawHistorical = historicalR.value;
      renderTrendChart();
    } else { failures.push('historical trend'); }

    if (indiaCountryR.status === 'fulfilled') {
      renderStatCards(document.getElementById('indiaStats'), overviewItems(indiaCountryR.value));
    } else { failures.push('India national summary'); }

    if (indiaStatesR.status === 'fulfilled' && indiaStatesR.value && !indiaStatesR.value.error) {
      indiaStatesCache = indiaStatesR.value;
      var meta = indiaStatesCache.TT && indiaStatesCache.TT.meta;
      document.getElementById('indiaSnapshotNote').textContent = meta
        ? 'State/district figures last reported ' + meta.date + '. "Monthly" change uses the closest available window in the source data (day-21 to day-14 before that date).'
        : '';
      populateStateSelect();
      renderIndiaStates();
    } else { failures.push('India state/district data'); }

    var banner = document.getElementById('errorBanner');
    if (failures.length) {
      banner.hidden = false;
      banner.textContent = 'Could not load: ' + failures.join(', ') + '. The upstream API may be temporarily unavailable — try refreshing.';
    } else {
      banner.hidden = true;
    }

    document.getElementById('footerFetched').textContent = 'Page fetched ' + new Date().toLocaleString();
  }

  function resetCountdown() {
    var remaining = REFRESH_SECONDS;
    document.getElementById('refreshCountdown').textContent = 'Refreshing in ' + remaining + 's';
    if (countdownId) clearInterval(countdownId);
    countdownId = setInterval(function(){
      if (searchPaused) return;
      remaining -= 1;
      if (remaining <= 0) {
        loadAndRender();
        remaining = REFRESH_SECONDS;
      }
      document.getElementById('refreshCountdown').textContent = 'Refreshing in ' + remaining + 's';
    }, 1000);
  }

  /* ---------- init ---------- */
  async function init() {
    applyTheme(getPref(STORAGE_KEY, 'light'));

    document.getElementById('darkToggle').addEventListener('click', function(){
      var current = document.documentElement.getAttribute('data-theme') || 'light';
      var next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      setPref(STORAGE_KEY, next);
    });
    document.getElementById('refreshBtn').addEventListener('click', function(){ loadAndRender(); resetCountdown(); });

    document.getElementById('tabGlobal').addEventListener('click', function(){ switchView('global'); });
    document.getElementById('tabIndia').addEventListener('click', function(){ switchView('india'); });

    bindTimeFilter(document.querySelector('.time-filter[data-target="global"]'), function(range){
      globalRange = range;
      renderTrendChart();
    });
    bindTimeFilter(document.querySelector('.time-filter[data-target="india"]'), function(range){
      indiaRange = range;
      renderIndiaStates();
    });

    document.getElementById('stateSelect').addEventListener('change', renderDistrictTable);

    var searchInput = document.getElementById('countrySearch');
    searchInput.addEventListener('focus', function(){ searchPaused = true; });
    searchInput.addEventListener('blur', function(){ searchPaused = false; });
    searchInput.addEventListener('input', function(e){
      var q = e.target.value.trim().toLowerCase();
      var filtered = q ? countriesCache.filter(function(c){ return c.country.toLowerCase().indexOf(q) !== -1; }) : countriesCache;
      renderCountryTable(filtered);
    });

    resetCountdown();
    await loadAndRender();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
