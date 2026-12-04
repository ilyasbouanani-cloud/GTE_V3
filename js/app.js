/* Conso GTE — application locale (aucune donnée n'est envoyée nulle part). */
(function () {
  'use strict';

  var KEY = 'conso-gte:v1';   // clé conservée : les anciennes données sont migrées automatiquement
  var APP_ID = 'conso-gte';

  /* ---------- Utilitaires ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  function nf(n, d) {
    if (n == null || !isFinite(n)) return '—';
    d = d == null ? 2 : d;
    return n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function eur(n, d) { return n == null ? '—' : nf(n, d) + ' €'; }
  function sg(n, d) { return (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + nf(Math.abs(n), d); }
  function sgEur(n) { return sg(n, 2) + ' €'; }
  function num(v) {
    if (v == null) return null;
    var s = String(v).trim().replace(/\s/g, '').replace(',', '.');
    if (s === '') return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function plain(n) { return n == null || n === '' ? '' : String(n).replace('.', ','); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseDate(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtDate(s) { return parseDate(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function fmtShort(t) { return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', ''); }

  var ICONS = {
    elec: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    essence: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h10M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3M7 8h4"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>'
  };
  function svg(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>'; }

  /* ---------- Données (+ migration des anciennes entrées) ---------- */
  function normalize(d) {
    d = d && typeof d === 'object' ? d : {};
    var s = clone(Calc.DEFAULTS), ds = d.settings || {};
    Object.keys(s).forEach(function (k) {
      if (k === 'carburants') {
        Object.keys(s.carburants).forEach(function (c) {      // seul le prix au litre est modifiable
          var src = (ds.carburants || {})[c] || {};
          if (typeof src.prixL === 'number' && isFinite(src.prixL) && src.prixL >= 0) s.carburants[c].prixL = src.prixL;
        });
      } else if (typeof ds[k] === 'number' && isFinite(ds[k]) && ds[k] >= 0) s[k] = ds[k];
    });
    var entries = (Array.isArray(d.entries) ? d.entries : []).map(cleanEntry).filter(Boolean);
    return { app: APP_ID, version: 2, settings: s, entries: entries,
             lastBackup: typeof d.lastBackup === 'string' ? d.lastBackup : null,
             ui: { installDismissed: !!(d.ui && d.ui.installDismissed) } };
  }
  function cleanEntry(e) {
    if (!e || typeof e !== 'object' || typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return null;
    var f = function (k) { var n = e[k]; return typeof n === 'number' && isFinite(n) && n >= 0 ? n : null; };
    var o = { id: String(e.id || uid()), date: e.date, note: String(e.note || '').slice(0, 200), createdAt: Number(e.createdAt) || Date.now() };
    if (typeof e.time === 'string' && /^\d{2}:\d{2}$/.test(e.time)) o.time = e.time;
    if (typeof e.ik === 'string' && e.ik) o.ik = e.ik.slice(0, 120);
    var t = e.type;
    if (t === 'maison') {                       // ancien format : recharge maison
      if (!(f('kwh') > 0) || f('prixKwh') == null) return null;
      o.type = 'elec'; o.qtyUnit = 'kwh'; o.qty = f('kwh'); o.costMode = 'unit'; o.costVal = f('prixKwh');
    } else if (t === 'ext') {                   // ancien format : recharge extérieure
      if (f('cout') == null || !(f('km') > 0 || f('kwh') > 0)) return null;
      o.type = 'elec'; o.costMode = 'total'; o.costVal = f('cout');
      if (f('kwh') > 0) { o.qtyUnit = 'kwh'; o.qty = f('kwh'); } else { o.qtyUnit = 'km'; o.qty = f('km'); }
    } else if (t === 'plein') {                 // ancien format : plein
      if (!(f('litres') > 0) || f('prixL') == null) return null;
      o.type = 'essence'; o.litres = f('litres'); o.costMode = 'unit'; o.costVal = f('prixL');
    } else if (t === 'elec') {
      o.type = 'elec'; o.qtyUnit = e.qtyUnit === 'km' ? 'km' : 'kwh'; o.qty = f('qty');
      o.costMode = e.costMode === 'total' ? 'total' : 'unit'; o.costVal = f('costVal');
      if (!(o.qty > 0) || o.costVal == null) return null;
    } else if (t === 'essence') {
      o.type = 'essence'; o.litres = f('litres'); o.costMode = e.costMode === 'total' ? 'total' : 'unit'; o.costVal = f('costVal');
      if (!(o.litres > 0) || o.costVal == null) return null;
    } else return null;
    return o;
  }
  function load() {
    try { var raw = localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) {}
    return normalize({});
  }
  var db = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { toast('Enregistrement impossible : stockage bloqué ou plein.'); return false; }
  }
  var S = function () { return db.settings; };

  /* ---------- État de l'interface ---------- */
  var state = { tab: 'home', period: 'all', filter: 'all', addType: 'elec', editId: null, addDate: null, form: null };
  var TITLES = {
    home: ['Vue d’ensemble', 'Électrique ou essence : ce que ça coûte vraiment'],
    history: ['Historique', 'Recharges et pleins'],
    add: ['Nouvelle entrée', 'Après une recharge ou un plein'],
    sim: ['Recharge au temps', 'Durée et prix d’une recharge facturée à la minute'],
    settings: ['Réglages', 'Prix, sauvegarde, installation'],
    import: ['Vérifier l\u2019import', 'Coche les lignes à ajouter']
  };

  /* ---------- Références carburant, seuils, gains ---------- */
  function refs() { var c = S().carburants; return { sp98: Calc.ref100(c.sp98), diesel: Calc.ref100(c.diesel) }; }
  /* Orange dès que l'électrique atteint le prix du diesel, rouge dès qu'elle atteint celui de l'essence. */
  function level(c100) {
    if (c100 == null) return { lvl: 'none', tone: '', mark: '', text: '' };
    var r = refs(), names = [];
    if (c100 >= r.sp98) names.push('le SP98');
    if (c100 >= r.diesel) names.push('le diesel');
    if (!names.length) return { lvl: 'ok', tone: 'good', mark: '', text: 'Moins cher que le SP98 et le diesel' };
    if (c100 >= Math.max(r.sp98, r.diesel)) return { lvl: 'bad', tone: 'bad', mark: '▲ ', text: 'Plus cher que ' + names.join(' et ') };
    return { lvl: 'warn', tone: 'warn', mark: '! ', text: 'Plus cher que ' + names.join(' et ') };
  }
  function toneFor(key) {            // couleur d'un écart positif selon le carburant
    var r = refs(); return r[key] >= Math.max(r.sp98, r.diesel) ? 'bad' : 'warn';
  }
  function inPeriod(e) {
    if (state.period === 'all') return true;
    return (Date.now() - parseDate(e.date).getTime()) / 864e5 <= Number(state.period);
  }
  function sk(e) { return e.date + (e.time || ''); }
  function fmtWhen(e) { return fmtDate(e.date) + (e.time ? ' · ' + e.time : ''); }
  function sorted(list) {
    return list.slice().sort(function (a, b) { var x = sk(a), y = sk(b); return x < y ? 1 : x > y ? -1 : b.createdAt - a.createdAt; });
  }

  /* ---------- Rendu général ---------- */
  function render(resetScroll) {
    var t = TITLES[state.tab];
    $('#title').textContent = state.tab === 'add' && state.editId ? 'Modifier l’entrée' : t[0];
    $('#sub').textContent = t[1];
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      if (b.dataset.tab === (state.tab === 'import' ? 'add' : state.tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    $('#view').innerHTML = { home: viewHome, history: viewHistory, add: viewAdd, sim: viewSim, settings: viewSettings, import: viewImport }[state.tab]();
    if (state.tab === 'add') updatePreview();
    if (state.tab === 'sim') updateSim();
    if (resetScroll) window.scrollTo(0, 0);
  }
  function go(tab) {
    state.tab = tab;
    if (tab !== 'add') state.editId = null;
    else if (!state.editId) state.form = null;
    render(true);
  }

  /* ---------- Graphiques SVG ---------- */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  function lineChart(o) {
    var W = 340, H = 176, L = 40, R = 14, T = 12, B = 26;
    var xs = [], ys = [];
    o.series.forEach(function (s) { s.pts.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); });
    if (!xs.length) return '';
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    if (x0 === x1) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
    var lo = Math.min(0, Math.min.apply(null, ys)), hi = Math.max(0, Math.max.apply(null, ys));
    if (hi === lo) hi = lo + 1;
    var raw = (hi - lo) / 4, pw = Math.pow(10, Math.floor(Math.log10(raw))), nr = raw / pw;
    var step = (nr <= 1 ? 1 : nr <= 2 ? 2 : nr <= 2.5 ? 2.5 : nr <= 5 ? 5 : 10) * pw;
    var y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil(hi / step - 1e-9) * step;
    var dec = step % 1 === 0 ? 0 : (step * 10) % 1 < 1e-9 ? 1 : 2;
    var X = function (t) { return L + (t - x0) / (x1 - x0) * (W - L - R); };
    var Y = function (v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); };
    var out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label) + '">';
    var nt = Math.round((y1 - y0) / step);
    for (var i = 0; i <= nt; i++) {
      var v = y0 + step * i, y = Y(v), zero = Math.abs(v) < 1e-9;
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" style="stroke:' + (zero ? 'var(--muted)' : 'var(--line)') + '" stroke-width="' + (zero ? 1.4 : 1) + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 3.5) + '" text-anchor="end" font-size="10" style="fill:var(--muted)">' + nf(v, dec) + '</text>';
    }
    out += '<text x="' + L + '" y="' + (H - 6) + '" font-size="10" style="fill:var(--muted)">' + fmtShort(x0) + '</text>' +
      '<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="10" style="fill:var(--muted)">' + fmtShort(x1) + '</text>';
    o.series.forEach(function (s) {
      var pts = s.pts.slice().sort(function (a, b) { return a[0] - b[0]; });
      if (pts.length > 1) {
        out += '<path d="' + pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('') +
          '" fill="none" style="stroke:' + s.color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="5 4"' : '') + '/>';
      }
      if (s.dots) pts.forEach(function (p) { out += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="3.6" style="fill:' + s.color + '"/>'; });
    });
    out += '</svg><div class="legend">' + o.series.map(function (s) {
      return '<span><i class="dot" style="background:' + s.color + (s.dash ? ';opacity:.8' : '') + '"></i>' + s.name + '</span>';
    }).join('') + '</div>';
    return out;
  }
  function chartsHtml(list) {
    var asc = list.filter(function (e) { return e.type === 'elec'; }).sort(function (a, b) { var x = sk(a), y = sk(b); return x < y ? -1 : x > y ? 1 : a.createdAt - b.createdAt; });
    if (!asc.length) return '';
    var r = refs(), t = function (e) { return parseDate(e.date).getTime(); };
    var cost = [], pk = [], g1 = [], g2 = [], c1 = 0, c2 = 0, tmin = t(asc[0]), tmax = t(asc[asc.length - 1]);
    asc.forEach(function (e) {
      var c = Calc.elec(e, S()), k = Calc.compare(c, S());
      cost.push([t(e), c.cout100]); pk.push([t(e), c.prixKwh]);
      c1 += k.sp98.gain; c2 += k.diesel.gain; g1.push([t(e), c1]); g2.push([t(e), c2]);
    });
    var span = function (v) { return [[tmin, v], [tmax, v]]; };
    return '<section class="card"><h2>Coût aux 100 km · € dans le temps</h2>' + lineChart({
      label: 'Coût aux 100 km de chaque recharge, avec les niveaux SP98 et diesel', dec: 0,
      series: [{ name: 'SP98 (seuil rouge)', color: 'var(--bad)', dash: true, pts: span(r.sp98) },
               { name: 'Diesel (seuil orange)', color: 'var(--warn)', dash: true, pts: span(r.diesel) },
               { name: 'Électrique', color: 'var(--primary)', dots: true, pts: cost }] }) + '</section>' +
      '<section class="card"><h2>Gain cumulé · € vs essence</h2>' + lineChart({
      label: 'Gain cumulé par rapport au SP98 et au diesel', dec: 0,
      series: [{ name: 'vs SP98', color: 'var(--primary)', dots: true, pts: g1 },
               { name: 'vs Diesel', color: 'var(--elec2)', dots: true, dash: true, pts: g2 }] }) + '</section>' +
      '<section class="card"><h2>Prix du kWh · € dans le temps</h2>' + lineChart({
      label: 'Prix du kWh de chaque recharge', dec: 2,
      series: [{ name: '€/kWh payé', color: 'var(--primary)', dots: true, pts: pk }] }) + '</section>';
  }

  /* ---------- Accueil ---------- */
  function viewHome() {
    var chips = [['all', 'Tout'], ['365', '12 mois'], ['30', '30 jours']].map(function (p) {
      return '<button class="chip" data-act="period" data-p="' + p[0] + '" aria-pressed="' + (state.period === p[0]) + '">' + p[1] + '</button>';
    }).join('');

    if (!db.entries.length) {
      return '<div class="card empty">' + svg('box') +
        '<h2>Aucune entrée pour le moment</h2>' +
        '<p class="muted">Ajoute ta première recharge ou ton premier plein pour voir apparaître ici tes gains, tes courbes et la comparaison électrique / essence.</p>' +
        '<div class="btns"><button class="btn" data-act="tab" data-tab="add">Ajouter une entrée</button>' +
        '<button class="btn alt sm" data-act="importDocs">Importer un PDF ou un CSV</button>' +
        '<button class="btn alt sm" data-act="samples">Charger les exemples du classeur</button></div></div>' + installBanner();
    }
    var list = sorted(db.entries.filter(inPeriod));
    var out = '<div class="chips" role="group" aria-label="Période">' + chips + '</div>';
    if (!list.length) return out + '<div class="card muted">Aucune entrée sur cette période.</div>' + installBanner();

    var r = Calc.resume(list, S()), ref = refs(), c100 = r.elec.cout100, lv = level(c100);

    /* Gain */
    out += '<section class="card hero"><div class="label">Gain par rapport à l’essence</div><div class="gains">';
    ['sp98', 'diesel'].forEach(function (k) {
      var g = r.gain[k];
      out += '<div class="g"><div class="gl">vs ' + S().carburants[k].nom + '</div><div class="gv ' + (r.elec.nb ? (g >= 0 ? 'good' : 'bad') : '') + '">' + (r.elec.nb ? sgEur(g) : '—') + '</div></div>';
    });
    out += '</div>';
    if (r.elec.nb) {
      out += '<p class="saving">Pour ' + nf(r.elec.km, 0) + ' km électriques, tu as payé <b>' + eur(r.elec.cout) + '</b> au lieu de <b>' + eur(r.trip.sp98) +
        '</b> en SP98 ou <b>' + eur(r.trip.diesel) + '</b> en diesel.</p>';
    } else out += '<p class="saving">Ajoute une recharge électrique pour calculer ton gain.</p>';
    out += '</section>';

    /* Comparaison aux 100 km */
    if (c100 != null) {
      out += '<section class="card"><h2>Comparaison · € aux 100 km</h2>' +
        '<div class="avg"><span class="big ' + lv.tone + '">' + (lv.mark ? '<span class="mk">' + lv.mark + '</span>' : '') + nf(c100) + '<small>€ / 100 km</small></span></div>' +
        '<span class="pill ' + (lv.tone === 'good' ? 'good' : lv.tone) + '">' + lv.text + '</span>';
      var rows = [{ l: 'Électrique · moyenne', v: c100, k: lv.lvl }];
      var last = sorted(list.filter(function (e) { return e.type === 'elec'; }))[0];
      if (last) { var lc = Calc.elec(last, S()); if (lc) rows.push({ l: 'Dernière recharge', v: lc.cout100, k: level(lc.cout100).lvl }); }
      rows.push({ l: 'Diesel', v: ref.diesel, k: 'fuel' }, { l: 'SP98', v: ref.sp98, k: 'fuel' });
      var max = Math.max.apply(null, rows.map(function (x) { return x.v; })) || 1;
      out += '<div class="bars" style="margin-top:14px">' + rows.map(function (x) {
        var cls = x.k === 'bad' ? 'bad' : x.k === 'warn' ? 'warn' : x.k === 'fuel' ? 'fuel' : 'ok';
        return '<div class="bar-row"><div class="top-line"><span>' + x.l + '</span><b class="' + (cls === 'bad' || cls === 'warn' ? cls : '') + '">' + (cls === 'bad' ? '▲ ' : cls === 'warn' ? '! ' : '') + eur(x.v) + '</b></div>' +
          '<div class="bar-track"><div class="bar ' + cls + '" style="width:' + Math.max(2, x.v / max * 100).toFixed(1) + '%"></div></div></div>';
      }).join('') + '</div>';
      out += '<table class="cmp"><thead><tr><th>Écart aux 100 km</th><th>SP98</th><th>Diesel</th></tr></thead><tbody><tr><td>Électrique − essence</td>' +
        ['sp98', 'diesel'].map(function (k) { var d = c100 - ref[k]; return '<td class="' + (d <= 0 ? 'good' : toneFor(k)) + '">' + sg(d, 2) + ' €</td>'; }).join('') +
        '</tr></tbody></table>' +
        '<p class="hint">Orange : l’électrique atteint le prix du diesel. Rouge : elle atteint celui du SP98. Négatif = tu gagnes.</p></section>';
    }

    /* Courbes */
    out += chartsHtml(list);

    /* Chiffres clés */
    out += '<section class="card"><h2>Chiffres clés</h2><div class="stats">' +
      stat(eur(r.coutTotal), 'Dépenses totales') +
      stat(nf(r.elec.km, 0) + '<small>km</small>', 'Km électriques (estimés)') +
      stat(nf(r.elec.kwh, 1) + '<small>kWh</small>', 'Énergie rechargée') +
      stat(r.elec.prixKwh != null ? nf(r.elec.prixKwh) + '<small>€/kWh</small>' : '—', 'Prix moyen du kWh');
    if (r.essence.nb) {
      out += stat(nf(r.essence.litres, 1) + '<small>L</small>', 'Essence achetée', 'fuel') +
        stat(nf(r.essence.prixL) + '<small>€/L</small>', 'Prix moyen du litre', 'fuel');
    }
    out += '</div></section>';

    out += monthsCard();
    out += '<section class="card"><h2>Dernières entrées</h2><ul class="list">' + sorted(db.entries).slice(0, 3).map(itemHtml).join('') +
      '</ul><div class="btns"><button class="btn alt sm" data-act="tab" data-tab="history">Voir tout l’historique</button></div></section>';
    return out + backupBanner() + installBanner();
  }
  function stat(v, l, cls) { return '<div class="stat ' + (cls || '') + '"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>'; }

  function monthsCard() {
    var now = new Date(), m = [];
    for (var i = 5; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      m.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'),
               lab: d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''), e: 0, f: 0 });
    }
    db.entries.forEach(function (e) {
      var c = Calc.calcEntry(e, S()); if (!c) return;
      var slot = m.filter(function (x) { return x.key === e.date.slice(0, 7); })[0];
      if (slot) { if (e.type === 'essence') slot.f += c.cout; else slot.e += c.cout; }
    });
    var max = Math.max.apply(null, m.map(function (x) { return x.e + x.f; }));
    if (!(max > 0)) return '';
    return '<section class="card"><h2>Dépenses · 6 derniers mois</h2><div class="months">' + m.map(function (x) {
      var tot = x.e + x.f, h = tot / max * 88;
      return '<div class="mcol"><span class="mv">' + (tot > 0 ? nf(tot, 0) + ' €' : '') + '</span>' +
        '<div class="stack" style="height:' + (tot > 0 ? Math.max(4, h) : 0) + 'px">' +
        (x.e > 0 ? '<div class="seg-e" style="height:' + (x.e / tot * 100) + '%"></div>' : '') +
        (x.f > 0 ? '<div class="seg-f" style="height:' + (x.f / tot * 100) + '%"></div>' : '') +
        '</div><span class="ml">' + x.lab + '</span></div>';
    }).join('') + '</div><div class="legend"><span><i class="dot" style="background:var(--primary)"></i>Électricité</span>' +
      '<span><i class="dot" style="background:var(--fuel)"></i>Essence</span></div></section>';
  }

  function isStandalone() { return window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); }
  function installBanner() {
    if (isStandalone() || db.ui.installDismissed) return '';
    return '<div class="banner"><div>Installe l’app sur ton écran d’accueil pour l’utiliser hors connexion. ' +
      '<button class="lnk" data-act="guide">Voir comment faire</button></div><button class="x" data-act="dismissInstall" aria-label="Masquer">×</button></div>';
  }
  function backupBanner() {
    if (db.entries.length < 5) return '';
    var old = !db.lastBackup || (Date.now() - new Date(db.lastBackup).getTime()) > 30 * 864e5;
    return old ? '<div class="banner"><div>Pense à faire une sauvegarde : les données ne sont que sur cet iPhone. <button class="lnk" data-act="goBackup">Sauvegarder</button></div></div>' : '';
  }

  /* ---------- Historique ---------- */
  function entryTitle(e) { return e.type === 'elec' ? 'Recharge électrique' : 'Plein d’essence'; }
  function entryDetail(e, c) {
    if (!c) return '';
    if (e.type === 'elec') return nf(c.kwh) + ' kWh · ' + nf(c.km, 0) + ' km · ' + nf(c.prixKwh) + ' €/kWh';
    return nf(c.litres) + ' L · ' + nf(c.prixL) + ' €/L';
  }
  function itemHtml(e) {
    var c = Calc.calcEntry(e, S()), right = '', cls = '';
    if (c && e.type === 'elec') { var lv = level(c.cout100); right = lv.mark + nf(c.cout100) + ' €/100 km'; cls = lv.lvl === 'bad' || lv.lvl === 'warn' ? lv.lvl : ''; }
    return '<li><button class="item" data-act="open" data-id="' + esc(e.id) + '">' +
      '<span class="ico ' + (e.type === 'essence' ? 'fuel' : '') + '">' + svg(e.type) + '</span>' +
      '<span class="mid"><div class="t">' + esc(entryTitle(e)) + '</div><div class="s">' + esc(fmtWhen(e) + ' · ' + entryDetail(e, c)) + '</div></span>' +
      '<span class="r"><b>' + (c ? eur(c.cout) : '—') + '</b><span class="' + cls + '">' + right + '</span></span></button></li>';
  }
  function viewHistory() {
    var filters = [['all', 'Tout'], ['elec', 'Électricité'], ['essence', 'Essence']];
    var chips = '<div class="chips" role="group" aria-label="Filtre">' + filters.map(function (f) {
      return '<button class="chip" data-act="filter" data-f="' + f[0] + '" aria-pressed="' + (state.filter === f[0]) + '">' + f[1] + '</button>';
    }).join('') + '</div>';
    var list = sorted(db.entries.filter(function (e) { return state.filter === 'all' || e.type === state.filter; }));
    if (!list.length) {
      return chips + '<div class="card empty">' + svg('box') + '<h2>Rien à afficher</h2><p class="muted">Aucune entrée dans cette catégorie.</p>' +
        '<div class="btns"><button class="btn" data-act="tab" data-tab="add">Ajouter une entrée</button></div></div>';
    }
    var out = chips, cur = '';
    list.forEach(function (e) {
      var g = parseDate(e.date).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      if (g !== cur) { if (cur) out += '</ul></section>'; out += '<div class="group">' + g + '</div><section class="card"><ul class="list">'; cur = g; }
      out += itemHtml(e);
    });
    out += '</ul></section>';
    var t = Calc.resume(list, S());
    return out + '<p class="hint" style="text-align:center">' + list.length + ' entrée' + (list.length > 1 ? 's' : '') + ' · ' + eur(t.coutTotal) + '</p>';
  }

  /* ---------- Lignes de résultats (saisie en direct et détail) ---------- */
  function rowsHtml(rows) {
    return rows.map(function (r) {
      return '<div class="row' + (r.main ? ' main' : '') + '"><span class="k">' + r.k + '</span><span class="v ' + (r.tone || '') + '">' + r.v + ' <small>' + (r.u || '') + '</small></span></div>';
    }).join('');
  }
  function elecRows(c) {
    var lv = level(c.cout100);
    return [
      { k: 'Énergie rechargée', v: nf(c.kwh), u: 'kWh' },
      { k: 'Distance équivalente', v: nf(c.km, 1), u: 'km' },
      { k: 'Coût de la recharge', v: nf(c.cout), u: '€' },
      { k: 'Prix du kWh', v: nf(c.prixKwh), u: '€/kWh' },
      { k: 'Coût aux 100 km', v: lv.mark + nf(c.cout100), u: '€', main: true, tone: lv.tone === 'good' ? '' : lv.tone }
    ];
  }
  /* Même trajet en essence : coût équivalent et écart, instantanément */
  function compareHtml(c) {
    var k = Calc.compare(c, S()), lv = level(c.cout100), s = S().carburants;
    var cell = function (key) {
      var d = k[key];
      var tone = d.ecart100 <= 0 ? 'good' : toneFor(key);
      return { trip: eur(d.trip), ecart: sgEur(-d.gain), e100: sg(d.ecart100, 2) + ' €', tone: tone };
    };
    var a = cell('sp98'), b = cell('diesel');
    return '<div class="res cmpbox"><h3>Mêmes ' + nf(c.km, 1) + ' km en essence</h3>' +
      '<table class="cmp"><thead><tr><th></th><th>' + s.sp98.nom + '</th><th>' + s.diesel.nom + '</th></tr></thead><tbody>' +
      '<tr><td>Coût équivalent</td><td>' + a.trip + '</td><td>' + b.trip + '</td></tr>' +
      '<tr><td>Écart sur ce trajet</td><td class="' + a.tone + '">' + a.ecart + '</td><td class="' + b.tone + '">' + b.ecart + '</td></tr>' +
      '<tr><td>Écart aux 100 km</td><td class="' + a.tone + '">' + a.e100 + '</td><td class="' + b.tone + '">' + b.e100 + '</td></tr></tbody></table>' +
      '<p class="lvlmsg ' + lv.tone + '">' + (lv.lvl === 'ok' ? '✓ ' : lv.mark) + lv.text + (lv.lvl === 'ok' ? ' : tu économises sur ce trajet.' : '.') + '</p></div>';
  }
  function essenceRows(c) {
    return [
      { k: 'Litres', v: nf(c.litres), u: 'L' },
      { k: 'Prix au litre', v: nf(c.prixL), u: '€/L' },
      { k: 'Coût du plein', v: nf(c.cout), u: '€', main: true }
    ];
  }

  /* ---------- Saisie : Électricité / Essence ---------- */
  function lastOf(type) { return sorted(db.entries.filter(function (e) { return e.type === type; }))[0]; }
  function initForm(type, ed) {
    var f = { qtyUnit: 'kwh', costMode: 'unit', qty: '', vals: { unit: '', total: '' } };
    if (ed) {
      if (type === 'elec') { f.qtyUnit = ed.qtyUnit; f.qty = plain(ed.qty); } else f.qty = plain(ed.litres);
      f.costMode = ed.costMode; f.vals[ed.costMode] = plain(ed.costVal);
    } else {
      var l = lastOf(type);
      if (type === 'elec') {
        f.qtyUnit = l ? l.qtyUnit : 'kwh';
        var lu = db.entries.filter(function (e) { return e.type === 'elec' && e.costMode === 'unit'; });
        f.vals.unit = plain(lu.length ? sorted(lu)[0].costVal : S().prixKwhMaison);
      } else {
        var le = db.entries.filter(function (e) { return e.type === 'essence' && e.costMode === 'unit'; });
        f.vals.unit = plain(le.length ? sorted(le)[0].costVal : S().carburants.sp98.prixL);
      }
      f.costMode = l ? l.costMode : 'unit';
    }
    state.form = f;
  }
  function mini(act, cur, opts) {
    return '<span class="mini" role="group">' + opts.map(function (o) {
      return '<button type="button" data-act="' + act + '" data-v="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</span>';
  }
  function inp(name, unit, value, ph, id) {
    return '<span class="inp"><input name="' + name + '" id="' + id + '" type="text" inputmode="decimal" autocomplete="off" value="' + esc(value) + '"' + (ph ? ' placeholder="' + ph + '"' : '') + '>' +
      '<span class="unit" id="' + id + 'U">' + unit + '</span></span>';
  }
  function viewAdd() {
    var ed = state.editId ? db.entries.filter(function (e) { return e.id === state.editId; })[0] : null;
    if (ed) state.addType = ed.type;
    if (!state.form) initForm(state.addType, ed);
    var t = state.addType, f = state.form, date = ed ? ed.date : (state.addDate || todayStr());
    var seg = ed ? '' : '<div class="seg two" role="group" aria-label="Type d’entrée">' +
      [['elec', 'Électricité'], ['essence', 'Essence']].map(function (s) {
        return '<button type="button" data-act="addType" data-t="' + s[0] + '" aria-pressed="' + (t === s[0]) + '">' + s[1] + '</button>';
      }).join('') + '</div>';
    var h = '<label class="field"><span class="lab"><span>Date</span></span><span class="inp"><input name="date" type="date" value="' + date + '"></span></label>';
    if (t === 'elec') {
      h += '<div class="field"><div class="lab"><label for="fq">Recharge</label>' + mini('qtyUnit', f.qtyUnit, [['kwh', 'kWh'], ['km', 'km']]) + '</div>' +
        inp('qty', f.qtyUnit === 'kwh' ? 'kWh' : 'km', f.qty, f.qtyUnit === 'kwh' ? '5' : '23', 'fq') +
        '<span class="hint" id="qHint"></span></div>';
      h += '<div class="field"><div class="lab"><label for="fc">Coût</label>' + mini('costMode', f.costMode, [['unit', '€/kWh'], ['total', '€ total']]) + '</div>' +
        inp('costVal', f.costMode === 'unit' ? '€/kWh' : '€', f.vals[f.costMode], '', 'fc') + '</div>';
    } else {
      h += '<div class="field"><div class="lab"><label for="fq">Carburant acheté</label></div>' + inp('qty', 'L', f.qty, '38,5', 'fq') + '</div>';
      h += '<div class="field"><div class="lab"><label for="fc">Coût</label>' + mini('costMode', f.costMode, [['unit', '€/L'], ['total', '€ total']]) + '</div>' +
        inp('costVal', f.costMode === 'unit' ? '€/L' : '€', f.vals[f.costMode], '', 'fc') + '</div>';
    }
    h += '<label class="field"><span class="lab"><span>Note</span><em>facultatif</em></span><span class="inp"><input name="note" type="text" value="' + esc(ed ? ed.note : '') + '"></span></label>';
    return (ed ? '' : importCard()) + '<form id="addForm" class="card" novalidate>' + seg + h +
      '<div id="preview"></div><p class="err" id="formErr" hidden></p>' +
      '<div class="btns' + (ed ? ' two' : '') + '"><button type="submit" class="btn" data-act="save">' + (ed ? 'Enregistrer' : 'Ajouter') + '</button>' +
      (ed ? '<button type="button" class="btn alt" data-act="cancelEdit">Annuler</button>' : '') + '</div></form>';
  }
  function readAdd() {
    var f = $('#addForm'); if (!f) return null;
    var fm = state.form, t = state.addType;
    var base = { type: t, date: f.elements.date.value, note: (f.elements.note.value || '').trim(), costMode: fm.costMode, costVal: num(f.elements.costVal.value) };
    if (t === 'elec') { base.qtyUnit = fm.qtyUnit; base.qty = num(f.elements.qty.value); }
    else base.litres = num(f.elements.qty.value);
    return base;
  }
  function updatePreview() {
    var e = readAdd(), box = $('#preview'); if (!e || !box) return;
    var c = Calc.calcEntry(e, S()), hint = $('#qHint');
    if (hint) hint.textContent = state.form.qtyUnit === 'km' ? 'Autonomie gagnée affichée par la voiture, convertie à ' + nf(S().autonomieKm, 0) + ' km pour ' + nf(S().capaciteKwh, 0) + ' kWh.' : '';
    if (!c) { box.innerHTML = '<div class="res"><p class="muted small" style="margin:0">Renseigne la quantité et le coût pour voir les résultats.</p></div>'; return; }
    box.innerHTML = '<div class="res"><h3>Résultats <span class="tag calc">Calculé</span></h3>' + rowsHtml(e.type === 'elec' ? elecRows(c) : essenceRows(c)) + '</div>' +
      (e.type === 'elec' ? compareHtml(c) : '');
  }
  function toggleField(act, v) {
    var f = state.form, form = $('#addForm');
    if (act === 'qtyUnit') {
      f.qtyUnit = v; $('#fqU').textContent = v === 'kwh' ? 'kWh' : 'km'; $('#fq').placeholder = v === 'kwh' ? '5' : '23';
    } else {
      f.vals[f.costMode] = form.elements.costVal.value; f.costMode = v;
      form.elements.costVal.value = f.vals[v];
      $('#fcU').textContent = v === 'total' ? '€' : (state.addType === 'elec' ? '€/kWh' : '€/L');
    }
    document.querySelectorAll('#addForm [data-act="' + act + '"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === v)); });
    updatePreview();
  }
  function saveEntry() {
    var e = readAdd(), err = $('#formErr'), bad = [];
    var q = e.type === 'elec' ? e.qty : e.litres;
    if (!(q > 0)) bad.push('qty');
    if (e.costVal == null || e.costVal < 0) bad.push('costVal');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) bad.push('date');
    document.querySelectorAll('.inp.bad').forEach(function (n) { n.classList.remove('bad'); });
    if (bad.length) {
      bad.forEach(function (k) { var i = $('#addForm [name="' + k + '"]'); if (i) i.closest('.inp').classList.add('bad'); });
      err.textContent = 'Vérifie les champs en rouge : valeurs numériques positives attendues.'; err.hidden = false; return;
    }
    err.hidden = true;
    var clean = cleanEntry(Object.assign({}, e, { id: state.editId || uid() }));
    if (!clean) { err.textContent = 'Entrée invalide.'; err.hidden = false; return; }
    if (state.editId) {
      var old = db.entries.filter(function (x) { return x.id === state.editId; })[0];
      clean.createdAt = old ? old.createdAt : clean.createdAt;
      db.entries = db.entries.map(function (x) { return x.id === state.editId ? clean : x; });
    } else db.entries.push(clean);
    if (!save()) return;
    var wasEdit = !!state.editId;
    state.editId = null; state.addDate = null; state.form = null;
    toast(wasEdit ? 'Entrée modifiée' : 'Entrée ajoutée');
    go(wasEdit ? 'history' : 'home');
  }

  /* ---------- Simulateur : recharge au temps ---------- */
  function viewSim() {
    var s = S();
    return '<form class="card" onsubmit="return false" novalidate>' +
      setField('Énergie à recharger', 'kwhARecharger', 'kWh', s.kwhARecharger, 'saisie') +
      setField('Puissance de recharge', 'puissanceKw', 'kW', s.puissanceKw, 'fixe') +
      setField('Prix à la minute', 'prixMinute', '€/min', s.prixMinute, 'saisie') +
      '<div class="res" id="simRes"></div></form>' +
      '<p class="hint" style="padding:0 6px">Mêmes calculs que le classeur : durée = kWh ÷ kW, minutes = durée × 60, prix = minutes × €/min. Les valeurs saisies sont conservées.</p>';
  }
  function updateSim() {
    var s = S(), box = $('#simRes'); if (!box) return;
    var r = Calc.auTemps({ kwh: s.kwhARecharger, kw: s.puissanceKw, prixMin: s.prixMinute });
    if (!r) { box.innerHTML = '<p class="muted small" style="margin:0">Renseigne une puissance supérieure à 0.</p>'; return; }
    var h = Math.floor(r.minutes / 60), m = Math.round(r.minutes - h * 60);
    if (m === 60) { h++; m = 0; }
    var maison = s.kwhARecharger * s.prixKwhMaison;
    box.innerHTML = '<h3>Résultats <span class="tag calc">Calculé</span></h3>' +
      '<div class="row"><span class="k">Durée</span><span class="v">' + nf(r.heures) + ' <small>h</small></span></div>' +
      '<div class="row"><span class="k">Minutes de recharge</span><span class="v">' + nf(r.minutes) + ' <small>min · ' + h + ' h ' + String(m).padStart(2, '0') + '</small></span></div>' +
      '<div class="row main"><span class="k">Prix de la recharge</span><span class="v">' + nf(r.prix) + ' <small>€</small></span></div>' +
      '<div class="row"><span class="k">Équivalent au kWh</span><span class="v">' + nf(r.prixKwh) + ' <small>€/kWh</small></span></div>' +
      '<div class="row"><span class="k">Même énergie au prix du kWh par défaut</span><span class="v">' + nf(maison) + ' <small>€</small></span></div>';
  }

  /* ---------- Réglages ---------- */
  function setField(label, path, unit, val, tag, hint) {
    return '<label class="field"><span class="lab"><span>' + label + '<span class="tag ' + tag + '">' + (tag === 'fixe' ? 'Fixe' : 'Saisie') + '</span></span></span>' +
      '<span class="inp"><input type="text" inputmode="decimal" autocomplete="off" data-set="' + path + '" value="' + plain(val) + '"><span class="unit">' + unit + '</span></span>' +
      (hint ? '<span class="hint">' + hint + '</span>' : '') + '</label>';
  }
  function viewSettings() {
    var s = S(), c = s.carburants, r = refs();
    var last = db.lastBackup ? 'Dernière sauvegarde : ' + new Date(db.lastBackup).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Aucune sauvegarde effectuée pour l’instant.';
    return '<section class="card"><h2>Prix des carburants de référence</h2>' +
      '<p class="muted small" style="margin-top:0">Servent à la comparaison et au calcul du gain. Coût aux 100 km = prix au litre × consommation (fixe).</p>' +
      setField('SP98 · prix au litre', 'carburants.sp98.prixL', '€/L', c.sp98.prixL, 'saisie', 'Consommation fixe : ' + nf(c.sp98.l100, 1) + ' L/100 km → ' + nf(r.sp98) + ' €/100 km (seuil rouge).') +
      setField('Diesel · prix au litre', 'carburants.diesel.prixL', '€/L', c.diesel.prixL, 'saisie', 'Consommation fixe : ' + nf(c.diesel.l100, 1) + ' L/100 km → ' + nf(r.diesel) + ' €/100 km (seuil orange).') + '</section>' +

      '<section class="card"><h2>Électricité</h2>' +
      setField('Prix du kWh par défaut', 'prixKwhMaison', '€/kWh', s.prixKwhMaison, 'saisie', 'Proposé à la première saisie (ensuite, le dernier prix saisi est repris).') +
      setField('Prix à la minute (borne)', 'prixMinute', '€/min', s.prixMinute, 'saisie') + '</section>' +

      '<section class="card"><h2>Valeurs fixes du véhicule</h2>' +
      setField('Autonomie électrique du plein', 'autonomieKm', 'km', s.autonomieKm, 'fixe', 'Classeur B2 : 31 km pour un plein de 7 kWh.') +
      setField('Capacité du plein', 'capaciteKwh', 'kWh', s.capaciteKwh, 'fixe', 'Classeur C2. Conversion kWh ↔ km partout : 31 ÷ 7 = ' + nf(s.autonomieKm / s.capaciteKwh) + ' km/kWh.') +
      setField('Puissance de recharge', 'puissanceKw', 'kW', s.puissanceKw, 'fixe', 'Classeur E6.') +
      '<div class="btns"><button class="btn alt sm" data-act="resetSettings">Revenir aux valeurs du classeur</button></div></section>' +

      '<section class="card"><h2>Sauvegarde</h2>' +
      '<p class="muted small" style="margin-top:0">Tes données restent sur cet iPhone. Exporte un fichier pour les conserver ou les transférer, sans passer par un service en ligne.</p>' +
      '<p class="small"><b>' + db.entries.length + ' entrée' + (db.entries.length > 1 ? 's' : '') + '</b> · ' + last + '</p>' +
      '<div class="btns"><button class="btn" data-act="export">Exporter la sauvegarde (.json)</button>' +
      '<button class="btn alt" data-act="import">Importer une sauvegarde…</button>' +
      '<button class="btn alt sm" data-act="exportCsv">Exporter en tableau (.csv)</button></div></section>' +

      '<section class="card" id="guide"><details class="guide"' + (state.openGuide ? ' open' : '') + '><summary>Installer sur l’écran d’accueil (iPhone)</summary>' +
      '<ol class="steps"><li>Ouvre l’adresse de l’application dans <b>Safari</b>.</li>' +
      '<li>Touche le bouton <b>Partager</b> (carré avec une flèche vers le haut).</li>' +
      '<li>Choisis <b>« Sur l’écran d’accueil »</b> (parfois sous « Plus »), puis <b>Ajouter</b>.</li>' +
      '<li>Ouvre ensuite l’app <b>depuis son icône</b>. Elle fonctionne alors hors connexion.</li></ol>' +
      '<p class="small"><b>Important :</b> les données de Safari et celles de l’icône sur l’écran d’accueil sont séparées. Installe l’app d’abord, puis saisis tout depuis l’icône. Pour transférer des données déjà saisies dans Safari : exporte-les dans Safari, puis importe-les dans l’app installée.</p></details></section>' +

      '<section class="card"><h2>Données</h2><div class="btns">' +
      (db.entries.length ? '' : '<button class="btn alt sm" data-act="samples">Charger les exemples du classeur</button>') +
      '<button class="btn danger sm" data-act="wipe">Effacer toutes les données</button></div>' +
      '<p class="hint">Aucun compte, aucun serveur, aucune statistique : tout reste dans le stockage local de l’app.</p></section>';
  }
  function setPath(path, val) {
    var p = path.split('.'), o = S();
    for (var i = 0; i < p.length - 1; i++) o = o[p[i]];
    o[p[p.length - 1]] = val;
  }

  /* ---------- Feuilles modales ---------- */
  var overlay = $('#overlay');
  function openSheet(html) {
    overlay.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    overlay.hidden = false;
  }
  function closeSheet() { overlay.hidden = true; overlay.innerHTML = ''; }
  function ask(o) {
    return new Promise(function (resolve) {
      openSheet('<h3>' + esc(o.title) + '</h3>' + (o.text ? '<p class="sub">' + esc(o.text) + '</p>' : '') +
        '<div class="btns">' + o.buttons.map(function (b, i) {
          return '<button class="btn ' + (b.cls || '') + '" data-ans="' + i + '">' + esc(b.label) + '</button>';
        }).join('') + '<button class="btn alt" data-ans="-1">Annuler</button></div>');
      overlay.onclick = function (ev) {
        var b = ev.target.closest('[data-ans]');
        if (b || ev.target === overlay) { overlay.onclick = null; closeSheet(); resolve(b ? Number(b.dataset.ans) : -1); }
      };
    });
  }
  function openEntry(id) {
    var e = db.entries.filter(function (x) { return x.id === id; })[0]; if (!e) return;
    var c = Calc.calcEntry(e, S());
    openSheet('<h3>' + esc(entryTitle(e)) + '</h3><p class="sub">' + esc(fmtWhen(e) + ' · ' + entryDetail(e, c)) + '</p>' +
      (c ? '<div class="res">' + rowsHtml(e.type === 'elec' ? elecRows(c) : essenceRows(c)) + '</div>' + (e.type === 'elec' ? compareHtml(c) : '') : '') +
      (e.note ? '<p class="small muted">Note : ' + esc(e.note) + '</p>' : '') +
      '<div class="btns"><button class="btn" data-sheet="edit">Modifier</button>' +
      '<button class="btn danger" data-sheet="del">Supprimer</button>' +
      '<button class="btn alt" data-sheet="close">Fermer</button></div>');
    overlay.onclick = function (ev) {
      if (ev.target === overlay) { overlay.onclick = null; return closeSheet(); }
      var b = ev.target.closest('[data-sheet]'); if (!b) return;
      overlay.onclick = null; closeSheet();
      if (b.dataset.sheet === 'edit') { state.editId = id; state.form = null; state.tab = 'add'; render(true); }
      if (b.dataset.sheet === 'del') {
        ask({ title: 'Supprimer cette entrée ?', text: entryTitle(e) + ' du ' + fmtDate(e.date) + '. Cette action est définitive.', buttons: [{ label: 'Supprimer', cls: 'danger' }] })
          .then(function (n) { if (n === 0) { db.entries = db.entries.filter(function (x) { return x.id !== id; }); save(); toast('Entrée supprimée'); render(); } });
      }
    };
  }

  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  /* ---------- Export / import ---------- */
  function deliver(name, mime, text) {
    var blob = new Blob([text], { type: mime }), file;
    try { file = new File([blob], name, { type: mime }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: name }).then(function () { return true; }, function (err) { return err && err.name === 'AbortError' ? false : fallback(); });
    }
    return Promise.resolve(fallback());
    function fallback() {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); return true;
    }
  }
  function exportJson() {
    var payload = { app: APP_ID, version: 2, exportedAt: new Date().toISOString(), settings: db.settings, entries: db.entries };
    deliver('conso-gte-sauvegarde-' + todayStr() + '.json', 'application/json', JSON.stringify(payload, null, 2)).then(function (ok) {
      if (ok) { db.lastBackup = new Date().toISOString(); save(); toast('Sauvegarde exportée'); if (state.tab === 'settings') render(); }
    });
  }
  function exportCsv() {
    var head = ['date', 'type', 'kWh', 'km_equivalents', 'cout_eur', 'prix_kWh_eur', 'cout_100km_eur', 'gain_SP98_eur', 'gain_diesel_eur', 'litres', 'prix_L_eur', 'note'];
    var q = function (v) { v = v == null ? '' : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var f = function (n) { return n == null ? '' : String(Math.round(n * 1e4) / 1e4).replace('.', ','); };
    var lines = [head.join(';')].concat(sorted(db.entries).reverse().map(function (e) {
      var c = Calc.calcEntry(e, S()) || {}, k = e.type === 'elec' && c.km ? Calc.compare(c, S()) : null;
      return [e.date, e.type === 'elec' ? 'electricite' : 'essence', f(c.kwh), f(c.km), f(c.cout), f(c.prixKwh), f(c.cout100),
        f(k && k.sp98.gain), f(k && k.diesel.gain), f(c.litres), f(c.prixL), e.note].map(q).join(';');
    }));
    deliver('conso-gte-' + todayStr() + '.csv', 'text/csv', '﻿' + lines.join('\n')).then(function (ok) { if (ok) toast('Tableau exporté'); });
  }
  function handleImport(file) {
    var rd = new FileReader();
    rd.onload = function () {
      var d;
      try { d = JSON.parse(rd.result); } catch (e) { return toast('Fichier illisible (JSON invalide).'); }
      if (!d || d.app !== APP_ID || !Array.isArray(d.entries)) return toast('Ce fichier n’est pas une sauvegarde Conso GTE.');
      var inc = normalize(d), n = inc.entries.length;
      ask({ title: 'Importer ' + n + ' entrée' + (n > 1 ? 's' : '') + ' ?', text: 'Fusionner ajoute les entrées absentes. Remplacer efface les données actuelles (' + db.entries.length + ' entrée' + (db.entries.length > 1 ? 's' : '') + ') et reprend aussi les réglages du fichier.',
        buttons: [{ label: 'Fusionner avec mes données' }, { label: 'Remplacer mes données', cls: 'danger' }] }).then(function (c) {
        if (c === 0) {
          var ids = {}; db.entries.forEach(function (e) { ids[e.id] = 1; });
          var added = inc.entries.filter(function (e) { return !ids[e.id]; });
          db.entries = db.entries.concat(added); save(); toast(added.length + ' entrée(s) ajoutée(s)');
        } else if (c === 1) {
          var keep = db.ui; db = inc; db.ui = keep; db.lastBackup = new Date().toISOString(); save(); toast('Données remplacées');
        } else return;
        render();
      });
    };
    rd.readAsText(file);
  }
  function loadSamples() {
    var now = Date.now(), d = todayStr();
    db.entries.push(
      { id: uid(), type: 'elec', date: d, qtyUnit: 'kwh', qty: 5, costMode: 'unit', costVal: 0.44, note: 'Exemple du classeur', createdAt: now },
      { id: uid(), type: 'elec', date: d, qtyUnit: 'km', qty: 23, costMode: 'total', costVal: 4.95, note: 'Exemple du classeur', createdAt: now + 1 });
    save(); toast('Exemples chargés'); render();
  }

  /* ---------- Import de relevés (PDF / CSV) : lecture 100 % locale ---------- */
  function importCard() {
    return '<section class="card"><h2>Importer un relevé</h2>' +
      '<p class="muted small" style="margin-top:0">Ajoute d’un coup les recharges d’un PDF (facture Ze-Watt, rapport Wallbox, reçu Electroverse) ou d’un CSV. Le fichier est lu sur ton iPhone, rien n’est envoyé.</p>' +
      '<div class="btns"><button class="btn alt" data-act="importDocs">Choisir un PDF ou un CSV…</button>' +
      '<button class="btn alt sm" data-act="csvModel">Télécharger un modèle CSV</button></div></section>';
  }
  var pdfjsP;
  function loadPdfjs() {
    if (!pdfjsP) {
      pdfjsP = import(new URL('vendor/pdf.min.js', document.baseURI).href).then(function (m) {
        m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', document.baseURI).href;
        return m;
      });
      pdfjsP.catch(function () { pdfjsP = null; });
    }
    return pdfjsP;
  }
  function readBuf(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(new Error('Lecture du fichier impossible.')); };
      r.readAsArrayBuffer(file);
    });
  }
  async function pdfToText(buf) {
    var lib = await loadPdfjs();
    var doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise;
    var pages = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var tc = await (await doc.getPage(p)).getTextContent();
      pages.push(Importer.itemsToLines(tc.items.filter(function (i) { return typeof i.str === 'string'; })
        .map(function (i) { return { s: i.str, x: i.transform[4], y: i.transform[5] }; })));
    }
    return pages.join('\n');
  }
  async function readDoc(file) {
    var buf = await readBuf(file);
    if (String.fromCharCode.apply(null, new Uint8Array(buf.slice(0, 5))) === '%PDF-') return Importer.parseDocument(await pdfToText(buf));
    var text = new TextDecoder('utf-8').decode(buf);
    if (text.indexOf('�') > -1) { try { text = new TextDecoder('windows-1252').decode(buf); } catch (e) {} }
    return Importer.parseCsv(text);
  }
  function isDup(r) {
    return db.entries.some(function (e) {
      if (r.ik && e.ik === r.ik) return true;
      if (e.date !== r.date || e.type !== r.type) return false;
      var c = Calc.calcEntry(e, S()); if (!c) return false;
      var q = r.type === 'essence' ? c.litres : (r.qtyUnit === 'kwh' ? c.kwh : c.km);
      return Math.abs(q - r.qty) < 0.006 && Math.abs(c.cout - r.cost) < 0.006;
    });
  }
  function markRows(g) { g.rows.forEach(function (r) { r.dup = isDup(r); r.sel = !r.dup; }); }
  function makeGroup(name, r) {
    var g = { name: name, kind: r.kind, label: r.label, raw: r.rows, check: r.check, warnings: r.warnings || [],
              grouped: false, canGroup: Importer.canGroup(r.rows) };
    g.rows = r.rows.map(function (x) { return Object.assign({}, x); }); markRows(g);
    return g;
  }
  async function onDocs(files) {
    toast('Lecture du document…');
    var groups = [];
    for (var i = 0; i < files.length; i++) {
      try { groups.push(makeGroup(files[i].name, await readDoc(files[i]))); }
      catch (e) { groups.push({ name: files[i].name, error: (e && e.message) || 'Lecture impossible.' }); }
    }
    $('#toast').hidden = true;
    state.imp = { groups: groups };
    go('import');
  }
  function impTotals() {
    var t = { n: 0, kwh: 0, cost: 0, dup: 0 };
    (state.imp ? state.imp.groups : []).forEach(function (g) {
      (g.rows || []).forEach(function (r) {
        if (r.dup) t.dup++;
        if (!r.sel) return;
        t.n++; t.cost += r.cost; if (r.type === 'elec' && r.qtyUnit === 'kwh') t.kwh += r.qty;
      });
    });
    return t;
  }
  function impSummary() {
    var t = impTotals();
    return '<section class="card"><h2>Import</h2><p style="margin:0 0 4px"><b>' + t.n + ' entrée' + (t.n > 1 ? 's' : '') + ' sélectionnée' + (t.n > 1 ? 's' : '') + '</b>' +
      (t.n ? ' · ' + nf(t.kwh) + ' kWh · ' + eur(t.cost) : '') + '</p>' +
      (t.dup ? '<p class="hint" style="margin:0 0 8px">' + t.dup + ' ligne' + (t.dup > 1 ? 's' : '') + ' déjà présente' + (t.dup > 1 ? 's' : '') + ' (décochée' + (t.dup > 1 ? 's' : '') + ' par défaut).</p>' : '') +
      '<div class="btns"><button class="btn" data-act="confirmImport"' + (t.n ? '' : ' disabled') + '>Importer ' + t.n + ' entrée' + (t.n > 1 ? 's' : '') + '</button>' +
      '<button class="btn alt" data-act="cancelImport">Annuler</button></div></section>';
  }
  function impRow(r, gi, ri) {
    var q = r.type === 'essence' ? nf(r.qty) + ' L' : r.qtyUnit === 'kwh' ? nf(r.qty) + ' kWh' : nf(r.qty, 1) + ' km';
    var sub = [q], right = '', cls = '';
    if (r.minutes) sub.push(Importer.fmtDur(r.minutes));
    if (r.type === 'elec') {
      var c = Calc.elec({ qtyUnit: r.qtyUnit, qty: r.qty, costMode: 'total', costVal: r.cost }, S());
      if (c) { var lv = level(c.cout100); right = lv.mark + nf(c.cout100, 1) + ' €/100 km'; cls = lv.lvl === 'bad' || lv.lvl === 'warn' ? lv.lvl : ''; sub.push(nf(c.prixKwh) + ' €/kWh'); }
    } else if (r.qty > 0) sub.push(nf(r.cost / r.qty) + ' €/L');
    return '<li><label class="irow' + (r.dup ? ' dupe' : '') + '"><input type="checkbox" data-sel="' + gi + ':' + ri + '"' + (r.sel ? ' checked' : '') + '>' +
      '<span class="imid"><b>' + esc(fmtDate(r.date) + (r.time ? ' · ' + r.time : '')) + (r.dup ? ' <span class="badge">Déjà présent</span>' : '') + '</b>' +
      '<span class="s">' + esc(sub.join(' · ')) + '</span></span>' +
      '<span class="ir"><b>' + eur(r.cost) + '</b><span class="' + cls + '">' + right + '</span></span></label></li>';
  }
  function checkLine(g) {
    var k = g.check; if (!k) return '';
    var parts = [];
    if (k.claimed.count != null) parts.push(k.claimed.count + ' session' + (k.claimed.count > 1 ? 's' : ''));
    if (k.claimed.kwh != null) parts.push(nf(k.claimed.kwh) + ' kWh');
    if (k.claimed.cost != null) parts.push(eur(k.claimed.cost));
    return k.ok ? '<p class="chk good">✓ Conforme au total du document : ' + parts.join(' · ') + '</p>'
      : '<p class="chk bad">▲ Écart avec le total du document (' + parts.join(' · ') + ') : vérifie les lignes avant d’importer.</p>';
  }
  function viewImport() {
    if (!state.imp) return '<div class="card muted">Rien à importer.</div>';
    var out = '<div id="impSum">' + impSummary() + '</div>';
    state.imp.groups.forEach(function (g, gi) {
      if (g.error) { out += '<section class="card"><h2>' + esc(g.name) + '</h2><p class="err" style="margin:0">' + esc(g.error) + '</p></section>'; return; }
      out += '<section class="card"><h2>' + esc(g.label) + '</h2><p class="small muted" style="margin-top:0;word-break:break-all">' + esc(g.name) + '</p>' + checkLine(g) +
        g.warnings.map(function (w) { return '<p class="chk bad">' + esc(w) + '</p>'; }).join('') +
        (g.canGroup ? '<label class="toggle"><input type="checkbox" data-grp="' + gi + '"' + (g.grouped ? ' checked' : '') + '><span>Regrouper les recharges d’un même jour</span></label>' : '') +
        '<div class="btns two" style="margin:8px 0 4px"><button class="btn alt sm" data-act="selAll" data-g="' + gi + '" data-v="1">Tout cocher</button>' +
        '<button class="btn alt sm" data-act="selAll" data-g="' + gi + '" data-v="0">Tout décocher</button></div>' +
        '<ul class="list">' + g.rows.map(function (r, ri) { return impRow(r, gi, ri); }).join('') + '</ul></section>';
    });
    return out + '<div class="btns" style="margin-top:4px"><button class="btn alt" data-act="cancelImport">Annuler</button></div>';
  }
  function confirmImport() {
    var n = 0, now = Date.now();
    state.imp.groups.forEach(function (g) {
      (g.rows || []).forEach(function (r) {
        if (!r.sel) return;
        var base = { id: uid(), date: r.date, time: r.time, ik: r.ik, note: r.note, createdAt: now + n, costMode: 'total', costVal: r.cost };
        var e = cleanEntry(r.type === 'essence' ? Object.assign(base, { type: 'essence', litres: r.qty })
          : Object.assign(base, { type: 'elec', qtyUnit: r.qtyUnit, qty: r.qty }));
        if (e) { db.entries.push(e); n++; }
      });
    });
    if (!save()) return;
    state.imp = null;
    toast(n + ' entrée' + (n > 1 ? 's' : '') + ' ajoutée' + (n > 1 ? 's' : ''));
    go('home');
  }
  function csvModel() {
    var txt = '﻿' + ['date;type;kWh;litres;cout_eur;note', '2026-11-27;electricite;5,2;;1,10;Maison', '2026-11-28;essence;;38,5;75,08;Plein'].join('\n') + '\n';
    deliver('modele-conso-gte.csv', 'text/csv', txt).then(function (ok) { if (ok) toast('Modèle CSV prêt'); });
  }

  /* ---------- Événements ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]'); if (!t) return;
    var a = t.dataset.act;
    if (a === 'tab') go(t.dataset.tab);
    else if (a === 'period') { state.period = t.dataset.p; render(); }
    else if (a === 'filter') { state.filter = t.dataset.f; render(); }
    else if (a === 'open') openEntry(t.dataset.id);
    else if (a === 'addType') { var f = $('#addForm'); if (f) state.addDate = f.elements.date.value; state.addType = t.dataset.t; state.form = null; render(); }
    else if (a === 'qtyUnit' || a === 'costMode') toggleField(a, t.dataset.v);
    else if (a === 'importDocs') $('#importDocs').click();
    else if (a === 'csvModel') csvModel();
    else if (a === 'confirmImport') confirmImport();
    else if (a === 'cancelImport') { state.imp = null; go('add'); }
    else if (a === 'selAll') {
      state.imp.groups[+t.dataset.g].rows.forEach(function (r) { r.sel = t.dataset.v === '1'; });
      render();
    }
    else if (a === 'cancelEdit') { state.editId = null; state.form = null; go('history'); }
    else if (a === 'export') exportJson();
    else if (a === 'exportCsv') exportCsv();
    else if (a === 'import') $('#importFile').click();
    else if (a === 'samples') loadSamples();
    else if (a === 'dismissInstall') { db.ui.installDismissed = true; save(); render(); }
    else if (a === 'guide') { state.openGuide = true; state.tab = 'settings'; render(); var g = $('#guide'); if (g) g.scrollIntoView(); }
    else if (a === 'goBackup') go('settings');
    else if (a === 'resetSettings') {
      ask({ title: 'Revenir aux valeurs du classeur ?', text: 'Les réglages (pas les entrées) reprennent leurs valeurs d’origine, y compris les prix des carburants.', buttons: [{ label: 'Réinitialiser' }] })
        .then(function (n) { if (n === 0) { db.settings = clone(Calc.DEFAULTS); save(); toast('Réglages réinitialisés'); render(); } });
    }
    else if (a === 'wipe') {
      ask({ title: 'Effacer toutes les données ?', text: 'Toutes les entrées et tous les réglages seront supprimés de cet iPhone. Pense à exporter une sauvegarde avant.', buttons: [{ label: 'Tout effacer', cls: 'danger' }] })
        .then(function (n) { if (n === 0) { db = normalize({}); save(); toast('Données effacées'); render(true); } });
    }
  });
  document.addEventListener('submit', function (ev) { if (ev.target.id === 'addForm') { ev.preventDefault(); saveEntry(); } });
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.closest('#addForm')) { var bx = t.closest('.inp'); if (bx) bx.classList.remove('bad'); updatePreview(); }
    if (t.dataset && t.dataset.set) {
      var v = num(t.value), box = t.closest('.inp');
      if (v == null || v < 0) { box.classList.add('bad'); return; }
      box.classList.remove('bad'); setPath(t.dataset.set, v); save();
      if (state.tab === 'sim') updateSim();
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.closest && t.closest('#addForm')) updatePreview();
    if (t.dataset && t.dataset.sel != null && state.imp) {
      var p = t.dataset.sel.split(':');
      state.imp.groups[+p[0]].rows[+p[1]].sel = t.checked;
      $('#impSum').innerHTML = impSummary();
    }
    if (t.dataset && t.dataset.grp != null && state.imp) {
      var g = state.imp.groups[+t.dataset.grp];
      g.grouped = t.checked;
      g.rows = g.grouped ? Importer.groupByDay(g.raw, g.kind, g.label) : g.raw.map(function (x) { return Object.assign({}, x); });
      markRows(g); render();
    }
  });
  $('#importDocs').addEventListener('change', function (ev) {
    var fs = Array.prototype.slice.call(ev.target.files || []); ev.target.value = '';
    if (fs.length) onDocs(fs);
  });
  $('#importFile').addEventListener('change', function (ev) {
    var f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (f) handleImport(f);
  });

  /* ---------- Démarrage ---------- */
  render();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController) { try { sessionStorage.setItem('noSplash', '1'); } catch (e) {} location.reload(); } });
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
