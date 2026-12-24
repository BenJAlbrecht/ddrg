/* The `dash` runtime: loads the counts, runs calcs, redraws charts, keeps filters in the URL. */
(function () {
  'use strict';
  const CONFIG = {"sources": {"counts": "data/counts.json?v=8cda49831d"}, "defaults": {"region": "", "place": "", "category": "", "substance": "", "year_from": "", "year_to": "", "source": ""}};
  const DEFAULTS = CONFIG.defaults || {};
  const LOADING = Object.freeze({ status: 'loading' });
  const MEMO_LIMIT = 16;

  const calcs = Object.create(null);      // id -> { inputs, fn, title, description }
  const draws = Object.create(null);      // name -> fn(el)
  const listeners = [];
  const sources = Object.create(null);    // id -> { status, data | error }
  const usesParams = Object.create(null); // calc id -> true once it has read dash.params()
  const memo = Object.create(null);       // calc id -> Map(params signature -> result)
  const running = [];                     // calcs being computed, innermost last

  // ---- params, kept in the URL hash ----
  const isDefault = (k, v) => v === '' || v == null || (k in DEFAULTS && DEFAULTS[k] === v);
  const clean = (p) => {
    const out = {};
    Object.keys(p).forEach((k) => { if (!isDefault(k, p[k])) out[k] = p[k]; });
    return out;
  };
  const keyOrder = (p) => [...Object.keys(DEFAULTS).filter((k) => k in p), ...Object.keys(p).filter((k) => !(k in DEFAULTS)).sort()];
  const sigOf = (p) => JSON.stringify(keyOrder(p).map((k) => [k, p[k]]));
  const toHash = (p) => {
    const u = new URLSearchParams();
    keyOrder(p).forEach((k) => u.append(k, String(p[k])));
    const s = u.toString();
    return s ? `#${s}` : '';
  };
  // null means the hash is a plain anchor, not params, so leave the filters alone.
  const fromHash = () => {
    const raw = location.hash.replace(/^#/, '');
    if (!raw) return {};
    if (!raw.includes('=')) return null;
    const out = {};
    new URLSearchParams(raw).forEach((v, k) => {
      out[k] = typeof DEFAULTS[k] === 'number' || /^-?\d+$/.test(v) ? Number(v) : v;
    });
    return out;
  };

  let params = clean(fromHash() || {});
  let paramSig = sigOf(params);
  let rule = (p) => p; // which filters go together: see dash.rule below

  function setAll(p) {
    params = clean(rule({ ...DEFAULTS, ...p }));
    paramSig = sigOf(params);
  }

  function writeHash(replace = false) {
    const want = toHash(params);
    if (want === location.hash || (!want && !location.hash)) return;
    // Some embedded previews refuse address changes; the filters still work without them.
    try { history[replace ? 'replaceState' : 'pushState'](null, '', want || `${location.pathname}${location.search}`); } catch (error) { /* no shareable link here */ }
  }
  // Applies the rule to an address someone opened, and corrects the address if that changed anything.
  function follow(p) {
    setAll(p);
    if (paramSig !== sigOf(clean(p))) writeHash(true);
  }

  function onNavigate() {
    const next = fromHash();
    if (next === null) return;
    const was = paramSig;
    follow(next);
    if (paramSig !== was) refresh();
  }
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('hashchange', onNavigate);

  // ---- calcs: lazy, dependency-ordered, memoised per params ----
  function dependsOnParams(id, seen = new Set()) {
    if (usesParams[id]) return true;
    const c = calcs[id];
    if (!c || seen.has(id)) return false;
    seen.add(id);
    return c.inputs.some((i) => dependsOnParams(i, seen));
  }

  function result(id, stack = []) {
    if (id in sources) return sources[id];
    const c = calcs[id];
    if (!c) return { status: 'error', error: new Error(`No data named "${id}"`) };
    if (stack.includes(id)) return { status: 'error', error: new Error(`Calcs depend on each other: ${[...stack, id].join(' -> ')}`) };
    const ins = c.inputs.map((i) => result(i, [...stack, id]));
    const failed = ins.find((r) => r.status === 'error');
    if (failed) return { status: 'error', error: failed.error };
    if (ins.some((r) => r.status !== 'ok')) return LOADING;
    const m = memo[id] || (memo[id] = new Map());
    const before = dependsOnParams(id) ? paramSig : '';
    if (m.has(before)) return m.get(before);
    let out;
    running.push(id);
    try {
      out = { status: 'ok', data: c.fn(...ins.map((r) => r.data)) };
    } catch (error) {
      console.error(`[dash] calc "${id}" failed:`, error);
      out = { status: 'error', error };
    } finally {
      running.pop();
    }
    m.set(dependsOnParams(id) ? paramSig : '', out);
    if (m.size > MEMO_LIMIT) m.delete(m.keys().next().value);
    return out;
  }

  // ---- drawings ----
  function drawEl(name, el) {
    try {
      draws[name](el);
      if (el.hasAttribute('data-draw-error')) el.removeAttribute('data-draw-error');
    } catch (error) {
      console.error(`[dash] drawing "${name}" failed:`, error);
      el.setAttribute('data-draw-error', String((error && error.message) || error));
    }
  }
  function drawName(name) {
    if (!draws[name]) return;
    document.querySelectorAll(`[data-draw="${CSS.escape(name)}"]`).forEach((el) => drawEl(name, el));
  }
  function refresh() {
    // What is on screen redraws now; the rest follows in idle moments, so a click never waits for it.
    const turn = (refresh.turn = (refresh.turn || 0) + 1);
    const later = [];
    const onScreen = (el) => { const box = el.getBoundingClientRect(); return box.bottom > -100 && box.top < window.innerHeight + 100; };
    document.querySelectorAll('[data-draw]').forEach((el) => {
      const name = el.dataset.draw;
      if (!draws[name]) return;
      if (onScreen(el) || /^(P|SPAN)$/.test(el.tagName)) drawEl(name, el); else later.push([name, el]);
    });
    const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 60 }) : (fn) => setTimeout(fn, 16);
    let hurry = true;
    const next = (time) => {
      if (turn !== refresh.turn) return;
      do {
        if (!later.length) return;
        // Someone may have scrolled since: anything now on screen goes first.
        const seen = later.findIndex(([, el]) => onScreen(el));
        drawEl(...later.splice(Math.max(seen, 0), 1)[0]);
      } while (hurry && time && time.timeRemaining() > 8);
      if (hurry) idle(next); else setTimeout(() => idle(next), 160);
    };
    // The first time, at the top of the page, the charts below wait until the opening has made its entrance, then draw one
    // at a time with room for its frames in between, so it does not stutter. Anything the reader does ends the wait.
    if (turn === 1 && window.scrollY < 80) {
      hurry = false;
      const wait = setTimeout(() => idle(next), 2300);
      const acts = ['scroll', 'pointerdown', 'keydown', 'focusin'];
      const act = () => { hurry = true; clearTimeout(wait); acts.forEach((a) => window.removeEventListener(a, act, true)); idle(next); };
      acts.forEach((a) => window.addEventListener(a, act, { capture: true, passive: true }));
    } else idle(next);
    listeners.slice().forEach((fn) => {
      try { fn(); } catch (error) { console.error('[dash] onData listener failed:', error); }
    });
  }

  // ---- data loading ----
  const domReady = document.readyState === 'loading'
    ? new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();
  function showLoadError(error) {
    if (document.querySelector('.dash-load-error')) return;
    const box = document.createElement('div');
    box.className = 'dash-load-error';
    box.setAttribute('role', 'alert');
    box.textContent = window.COPY.messages.load_error.replace('{error}', (error && error.message) || error);
    (document.querySelector('main') || document.body).prepend(box);
  }
  Object.entries(CONFIG.sources).forEach(([id, url]) => {
    sources[id] = LOADING;
    const got = Promise.resolve().then(() => {
      if (!window.d3) throw new Error('d3 did not load');
      return fetch(url);
    }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res.json();
    });
    Promise.all([got, domReady]).then(([data]) => {
      sources[id] = { status: 'ok', data };
      follow(params); // the rule can need the data
      refresh();
    }, (error) => {
      console.error(`[dash] could not load "${id}" from ${url}:`, error);
      sources[id] = { status: 'error', error };
      domReady.then(() => { showLoadError(error); refresh(); });
    });
  });

  // ---- the API the page calls ----
  window.dash = {
    calc(id, spec) {
      calcs[id] = { inputs: [], ...spec };
      delete memo[id];
      delete usesParams[id];
    },
    draw(name, fn) {
      if (typeof fn === 'function') draws[name] = fn;
      drawName(name);
    },
    data(id) {
      return result(id);
    },
    params() {
      if (running.length) usesParams[running[running.length - 1]] = true;
      return { ...DEFAULTS, ...params };
    },
    setParams(partial) {
      setAll({ ...params, ...(partial || {}) });
      writeHash();
      refresh();
    },
    resetParams() {
      setAll({});
      writeHash();
      refresh();
    },
    // A function that takes all the filters and gives back the ones that can be used together.
    rule(fn) {
      rule = fn;
      follow(params);
    },
    onData(fn) {
      if (typeof fn === 'function') listeners.push(fn);
    },
  };
})();

/* What the menus ask for, worked out from data/counts.json. That file has no samples in it, only groups of them: the ones sold
   as the same kind of drug, from one state, one year and one source, with how many had each result. */
const RESULTS = ['only', 'plus', 'missing', 'none'];
const share = (a, b) => (b ? (a / b) * 100 : null); // rounded once, where it is shown
// Adds groups up.
const tally = (groups) => {
  const t = { only: 0, plus: 0, missing: 0, none: 0, fentanyl: 0 };
  groups.forEach((g) => Object.keys(t).forEach((k) => { t[k] += g[k] || 0; }));
  t.claimed = t.only + t.plus + t.missing;
  t.total = t.claimed + t.none;
  return t;
};
// One filter test; `skip` names the filters a chart sets itself and so should not apply to it.
const passes = (p, skip = []) => {
  const on = (k) => p[k] && !skip.includes(k);
  const from = on('year_from') ? Number(p.year_from) : -Infinity;
  const to = on('year_to') ? Number(p.year_to) : Infinity;
  return (g) => ['source', 'region', 'place', 'category'].every((k) => !on(k) || g[k] === p[k]) && g.year >= from && g.year <= to;
};

// An old link may ask for something the menus don't have, such as a place the site doesn't count. It opens without that.
// "Contains" works by itself. What was in a sample is only counted by what it was sold as, never by place, source or year, so
// it can't be told what was in any one of them.
dash.rule((p) => {
  const { status, data: c } = dash.data('counts');
  if (status !== 'ok') return p;
  const offered = {
    category: c.drugs, substance: c.substances.map((s) => s.name), region: c.regions, place: c.places.map(([place]) => place), source: c.sources,
    year_from: c.groups.year, year_to: c.groups.year,
  };
  const known = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k in offered && offered[k].includes(v) ? v : '']));
  return known.substance ? { substance: known.substance } : known;
});

dash.calc('groups', {
  inputs: ['counts'],
  title: 'Samples by drug, place, year and source',
  description: 'How many samples had each result, and how many contained fentanyl.',
  fn: ({ drugs, places, sources, groups: c }) => c.year.map((year, i) => {
    const [place, place_name, region] = places[c.place[i]];
    const g = { category: drugs[c.drug[i]], place, place_name, region, source: sources[c.source[i]], year, fentanyl: c.fentanyl[i] };
    RESULTS.forEach((k) => { g[k] = c[k][i]; });
    return g;
  }),
});

// The substance picked under "Contains", if there is one.
const picked = (counts) => { const { substance } = dash.params(); return substance ? counts.substances.find((s) => s.name === substance) : null; };

dash.calc('filtered', {
  inputs: ['counts', 'groups'],
  title: 'Groups matching the menus',
  description: 'The groups left after every menu. With a substance picked: how many samples with it were sold as each kind of drug, and their results.',
  fn: (counts, groups) => {
    const s = picked(counts);
    if (!s) return groups.filter(passes(dash.params()));
    return s.drugs.map(([drug, ...n]) => ({ category: counts.drugs[drug], ...Object.fromEntries(RESULTS.map((k, i) => [k, n[i]])) }));
  },
});

dash.calc('headline', {
  inputs: ['counts', 'groups', 'filtered'],
  title: 'Headline figures',
  description: 'Counts and shares for every sample (scope all) and for the samples that match the menus (scope filtered).',
  fn: (counts, groups, filtered) => {
    const summarize = (scope, t) => ({
      scope, total: t.total, claimed: t.claimed, fentanyl_n: t.fentanyl, fentanyl_pct: share(t.fentanyl, t.total),
      ...Object.fromEntries(['only', 'plus', 'missing'].flatMap((k) => [[`${k}_n`, t[k]], [`${k}_pct`, share(t[k], t.claimed)]])),
    });
    const s = picked(counts);
    return [summarize('all', tally(groups)), summarize('filtered', { ...tally(filtered), ...(s ? { fentanyl: s.fentanyl } : {}) })];
  },
});

dash.calc('drug_years', {
  inputs: ['counts', 'groups'],
  title: 'Outcomes by drug and year',
  description: 'For each drug group and year with at least 100 samples sold as a specific drug: the shares only as sold, not as sold and with fentanyl. Every menu applies except drug and years. There are none for a substance, which is never counted by year.',
  fn: (counts, groups) => {
    const p = dash.params();
    if (p.substance) return [];
    const line = (category, year, n, only, missing, fentanyl) => ({ category, year, n, only: share(only, n), missing: share(missing, n), fentanyl: share(fentanyl, n) });
    // Counted when the site was built: [drug, year, samples, exactly as sold, not as sold, with fentanyl].
    if (!(p.source || p.region || p.place)) return counts.trend.map(([drug, ...rest]) => line(counts.drugs[drug], ...rest));
    // "Other" is a handful of unrelated drugs, so a line for it would say nothing.
    const mine = groups.filter((g) => !['Other', 'Not specified'].includes(g.category)).filter(passes(p, ['category', 'year_from', 'year_to']));
    return d3.rollups(mine, tally, (g) => g.category, (g) => g.year)
      .flatMap(([category, years]) => years.filter(([, t]) => t.claimed >= counts.min_year).map(([year, t]) => line(category, year, t.claimed, t.only, t.missing, t.fentanyl)))
      .sort((a, b) => d3.ascending(a.category, b.category) || a.year - b.year);
  },
});

// What each menu offers.
dash.calc('substance_list', { inputs: ['counts'], title: 'Substances to filter by', description: 'The substances found in the most samples.', fn: (counts) => counts.substances.map((s) => ({ substance: s.name })) });
dash.calc('years', { inputs: ['groups'], title: 'Years with results', description: 'For the year menus.', fn: (groups) => [...new Set(groups.map((g) => g.year))].sort((a, b) => a - b).map((year) => ({ year })) });
dash.calc('sources', { inputs: ['counts'], title: 'Where the samples come from', description: 'For the source menu, the largest first.', fn: (counts) => counts.sources.map((source) => ({ source })) });
dash.calc('regions', { inputs: ['counts'], title: 'Regions', description: 'For the region menu, the lists of places and the dots.', fn: (counts) => counts.regions });
dash.calc('place_list', { inputs: ['counts'], title: 'Places to filter by', description: 'Every state with a result, and its region.', fn: (counts) => counts.places.map(([place, place_name, region]) => ({ place, place_name, region })) });

// Worked out when the site was built (see calcs.js): the 100 bars in the opening, and the findings.
dash.calc('plates', { inputs: ['counts'], title: 'Outcomes for the 100 bars in the opening', description: 'For all drugs and for each one. Ignores the menus.', fn: (counts) => counts.opening });
dash.calc('site_story', { inputs: ['counts'], title: 'Figures for the findings', description: 'Ignores the menus.', fn: (counts) => counts.findings });

// How pure the DEA's exhibits were. These are seizures, a different source from the samples, and are never added to them.
// For each drug and year: how many exhibits the labs measured, the share at each ten points of purity, weakest first, and the
// step the middle exhibit falls in. A year needs as many exhibits as a line over time does.
dash.calc('strength', {
  inputs: ['counts'],
  title: 'How pure the DEA\u2019s exhibits were',
  description: 'For cocaine, heroin, fentanyl and meth: the share of measured exhibits at each ten points of purity, by year.',
  fn: (counts) => counts.strength.drugs.map((drug, at) => {
    const years = counts.strength.rows.filter((r) => r[0] === at).map(([, year, ...steps]) => {
      const n = d3.sum(steps);
      let seen = 0;
      const typical = steps.findIndex((v) => { seen += v; return seen >= n / 2; });
      return { year, n, steps, shares: steps.map((v) => v / n), typical, shown: n >= counts.min_year };
    });
    const shown = years.filter((y) => y.shown), n = d3.sum(shown, (y) => y.n);
    return { drug, years, shown, n, low_pct: share(d3.sum(shown, (y) => y.steps[0]), n), high_pct: share(d3.sum(shown, (y) => y.steps[9]), n) };
  }),
});

/* Helpers used by every chart. */
window.UI = (() => {
  const COPY = window.COPY;
  const CATS = ['MDMA / ecstasy', 'Opioids', 'Psychedelics', 'Benzodiazepines / sedatives', 'Cocaine / crack', 'Stimulants', 'Ketamine / dissociatives', 'Other', 'Not specified'];
  const BRIEF = { 'Not specified': COPY.outcomes.no_claim, 'MDMA / ecstasy': 'MDMA', 'Benzodiazepines / sedatives': 'Sedatives', 'Cocaine / crack': 'Cocaine', 'Ketamine / dissociatives': 'Ketamine' };
  const brief = (c) => BRIEF[c] || c; // short name for charts
  const full = (c) => (c === 'Not specified' ? COPY.outcomes.no_claim : c);
  const KEYS = ['only', 'plus', 'missing', 'none'];
  const LABEL = { ...COPY.outcomes, none: COPY.outcomes.no_claim };
  const num = (v) => (v == null ? '—' : d3.format(',')(Math.round(v)));
  const pct = (a, b) => (b ? `${d3.format('.0f')((a / b) * 100)}%` : '—');
  const pct1 = (v) => (v == null ? '—' : `${Math.round(v * 10) / 10}%`);

  // Fill {placeholders}; <b> in the copy deck becomes a real element, everything else stays text.
  const fill = (text, values = {}) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
  const rich = (el, text, values) => {
    el.replaceChildren(...fill(text, values).split(/(<b>.*?<\/b>)/).filter(Boolean).map((p) => {
      const m = /^<b>(.*)<\/b>$/.exec(p);
      return m ? mk('b', '', m[1]) : document.createTextNode(p);
    }));
  };
  function mk(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  const swatch = (key) => mk('i', `sw b-${key}`);

  const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || document.hidden;
  const ms = (t) => (still() ? 0 : t);
  const css = (name, el = document.documentElement) => getComputedStyle(el).getPropertyValue(name).trim();

  // ---- drawing surfaces ----
  // One canvas pixel for each of the screen's own, up to `most` per CSS pixel. Returns the pixels per CSS pixel. On
  // Windows at 125% or 150% a canvas rarely starts exactly on a screen pixel, and browsers then blend each pixel with
  // its neighbor. "pixelated" copies them one to one instead, which is only right when the two match. Whole-number
  // screens line up by themselves (and Safari, which keeps quiet about page zoom, always claims to be one).
  const fit = (canvas, w, h, most = 3) => {
    const own = window.devicePixelRatio || 1, ratio = Math.min(most, own);
    const [cw, ch] = [Math.round(w * ratio), Math.round(h * ratio)];
    if (canvas.width !== cw || canvas.height !== ch) Object.assign(canvas, { width: cw, height: ch });
    Object.assign(canvas.style, { width: `${cw / ratio}px`, height: `${ch / ratio}px`, imageRendering: ratio === own && own % 1 ? 'pixelated' : '' });
    return ratio;
  };
  // Richer colors where the screen can show them. site.css has the values to match.
  const deep = window.matchMedia && window.matchMedia('(color-gamut: p3)').matches;
  const pen = (canvas) => canvas.getContext('2d', deep ? { colorSpace: 'display-p3' } : undefined);

  const params = () => dash.params();
  const toggle = (key, value, also = {}) => dash.setParams({ [key]: String(params()[key]) === String(value) ? '' : value, ...also });
  const get = (id) => { const r = dash.data(id); return r.status === 'ok' ? r.data : null; };
  // The chart's rows, or null while loading. Says so in the chart if they failed.
  const ready = (el, id) => {
    const r = dash.data(id);
    if (r.status === 'error') message(el, COPY.messages.chart_error);
    return r.status === 'ok' ? r.data : null;
  };
  const message = (el, text) => { el.__state = null; el.replaceChildren(mk('p', 'empty', text)); };

  // ---- one tooltip for the whole page ----
  const tip = mk('div', 'tip');
  tip.hidden = true;
  document.body.append(tip);
  const place = (x, y) => {
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const vw = document.documentElement.clientWidth;
    tip.style.left = `${Math.max(8, Math.min(vw - w - 8, x + 16 + w > vw ? x - w - 16 : x + 16))}px`;
    tip.style.top = `${y - h - 14 < 8 ? y + 18 : y - h - 14}px`;
  };
  // rows: [label, value, outcome key?]
  const showTip = (ev, title, rows = [], foot) => {
    const list = mk('dl');
    rows.forEach(([label, value, key]) => { const dt = mk('dt', '', label); if (key) dt.prepend(swatch(key)); list.append(dt, mk('dd', '', value)); });
    unpin();
    tip.replaceChildren(mk('strong', '', title), ...(rows.length ? [list] : []), ...(foot ? [mk('p', '', foot)] : []));
    tip.hidden = false;
    place(ev.clientX, ev.clientY);
  };
  const pinned = () => tip.classList.contains('is-pinned');
  const hideTip = () => { if (!pinned()) tip.hidden = true; };
  // Keep the tooltip up until the next click, tap or scroll. `undo` clears whatever it lit up in the chart.
  let undoPin = null;
  const pinTip = (ev, undo) => { tip.classList.add('is-pinned'); undoPin = undo; place(ev.clientX, ev.clientY); };
  const unpin = () => {
    const undo = undoPin;
    undoPin = null;
    tip.classList.remove('is-pinned');
    tip.hidden = true;
    if (undo) undo();
  };
  window.addEventListener('scroll', unpin, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') unpin(); });
  document.addEventListener('pointerdown', (e) => { if (pinned() && !tip.contains(e.target)) unpin(); });

  // Show details on hover. A tap has no hover, so it keeps them up.
  const hover = (sel, show, hide) => sel
    .on('pointermove', (ev, d) => { if (ev.pointerType !== 'touch' && !pinned()) show(ev, d); })
    .on('pointerleave', () => { if (!pinned()) hide(); })
    .on('click', (ev, d) => { if (show(ev, d) === false) unpin(); else if (ev.pointerType !== 'mouse') pinTip(ev, hide); });

  // The dot under the pointer. The one already lit wins a near tie, since a click reports whole pixels and could
  // otherwise land on its neighbor.
  const closest = (found, lit, [x, y]) => {
    const far = (d) => Math.hypot(d.x - x, d.y - y);
    return found && lit && far(lit) < far(found) + 1.5 ? lit : found;
  };

  // Where space is tight.
  const SOURCES = { 'UNC Street Drug Analysis Lab': 'UNC lab' };
  const sourceName = (s) => SOURCES[s] || s;
  const many = (n) => (n === 1 ? COPY.dots.one : fill(COPY.dots.many, { n: num(n) })); // "212 samples"
  // A substance inside a sentence: "xylazine", but "MDMA" and "4-ANPP".
  const inText = (s) => s.replace(/\b[A-Z](?=[a-z]{2})/g, (c) => c.toLowerCase());
  const shares = (t) => ['only', 'plus', 'missing'].filter((k) => t[k]).map((k) => [LABEL[k], `${pct(t[k], t.claimed)}`, k]);

  // ---- tabs: UI.tabs(name, first, onChange) returns a function that gives the current tab ----
  // Its `limit` switches off the tabs that aren't in a list. The one chosen before comes back once the limit is lifted.
  const tabs = (name, first, onChange) => {
    let now = first, allowed = null;
    const btns = [...document.querySelectorAll(`[data-tabs="${name}"] [data-tab]`)];
    const tab = () => (allowed && !allowed.includes(now) ? allowed[0] : now);
    const paint = () => btns.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tab === tab())); b.disabled = Boolean(allowed) && !allowed.includes(b.dataset.tab); });
    btns.forEach((b) => b.addEventListener('click', () => { if (tab() !== b.dataset.tab) { now = b.dataset.tab; paint(); onChange(now); } }));
    paint();
    return Object.assign(tab, { limit: (list) => { allowed = list; paint(); } });
  };

  // ---- "show as table" under a chart: cols [{h, v, r}] with r for right-aligned ----
  const table = (name, cols, rows) => {
    const box = document.querySelector(`[data-table="${name}"]`);
    if (!box) return;
    if (!box.__draw) {
      const s = box.querySelector('summary');
      box.append(mk('div', 'scroll scroll-mid'));
      const name_it = () => { s.textContent = box.open ? COPY.table_toggle.hide : COPY.table_toggle.show; };
      box.addEventListener('toggle', () => { name_it(); box.__draw(); });
      name_it(); // it may have been opened before there was anything to show
    }
    box.__draw = () => {
      if (!box.open) return;
      const t = mk('table', 'data');
      const head = mk('tr');
      cols.forEach((c) => head.append(mk('th', c.r ? 'r' : '', c.h)));
      const thead = mk('thead'); thead.append(head);
      const body = mk('tbody');
      rows.forEach((d) => { const tr = mk('tr'); cols.forEach((c) => tr.append(mk('td', c.r ? 'r' : '', c.v(d)))); body.append(tr); });
      t.append(thead, body);
      box.lastChild.replaceChildren(t);
    };
    box.__draw();
  };

  // ---- redraw a chart when its box changes width ----
  const onResize = (names) => {
    let t = 0;
    const widths = new Map();
    const ro = new ResizeObserver((entries) => {
      const changed = entries.filter((e) => { const w = Math.round(e.contentRect.width); const was = widths.get(e.target); widths.set(e.target, w); return was != null && was !== w; });
      if (!changed.length) return;
      clearTimeout(t);
      t = setTimeout(() => names.forEach((n) => dash.draw(n)), 120);
    });
    names.forEach((n) => document.querySelectorAll(`[data-draw="${n}"]`).forEach((el) => ro.observe(el)));
  };

  // Split 100 across shares so the parts always add up to 100 (largest remainder).
  const hundred = (values) => {
    const sum = d3.sum(values) || 1;
    const raw = values.map((v) => (v / sum) * 100);
    const out = raw.map(Math.floor);
    d3.range(values.length).sort((a, b) => (raw[b] - out[b]) - (raw[a] - out[a])).slice(0, 100 - d3.sum(out)).forEach((i) => { out[i] += 1; });
    return out;
  };

  // Roll a number from what it shows now to its new value.
  const roll = (el, to, fmt = num, time = 700) => {
    const from = el.__v ?? 0;
    el.__v = to;
    d3.select(el).interrupt();
    if (to == null || !ms(time) || from === to) { el.textContent = fmt(to); return; }
    d3.select(el).transition().duration(time).ease(d3.easeCubicOut).tween('text', () => { const i = d3.interpolateNumber(from, to); return (t) => { el.textContent = fmt(i(t)); }; });
    setTimeout(() => { if (el.__v === to) el.textContent = fmt(to); }, time + 150); // in case frames are paused
  };

  // Run once, the first time an element is well inside the window.
  const once = (el, fn, threshold = 0.4) => {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold });
    io.observe(el);
  };

  return { COPY, CATS, KEYS, LABEL, brief, full, num, pct, pct1, many, inText, fill, rich, mk, swatch, ms, css, fit, pen, params, toggle, get, ready, message, showTip, hideTip, pinned, pinTip, unpin, hover, closest, sourceName, shares, tabs, table, onResize, hundred, roll, once };
})();

/* The opening: 100 samples as a sound wave, lit by a mirror ball. Each bar is one sample, and each beam
   from the ball lands on one bar in that bar's color. Bar heights are for show and carry no data. */
(() => {
  const { COPY, CATS, brief, num, fill, mk, ms, get, hundred, roll, css, fit, pen } = UI;
  const KIND = ['only', 'plus', 'missing'];
  const COLOR = {};
  // How each group reads in "sold as ...".
  const PHRASE = { 'MDMA / ecstasy': 'MDMA', Opioids: 'fentanyl or another opioid', Psychedelics: 'LSD or another psychedelic', 'Benzodiazepines / sedatives': 'Xanax or another sedative', 'Cocaine / crack': 'cocaine', Stimulants: 'meth or another stimulant', 'Ketamine / dissociatives': 'ketamine or a similar drug' };
  const TAU = Math.PI * 2;
  const top = document.getElementById('top');
  const $ = (s) => top.querySelector(s);
  const canvas = $('canvas'), ctx = pen(canvas);
  const tally = Object.fromEntries(KIND.map((k) => [k, $(`.tally[data-k="${k}"]`)]));
  const bars = d3.range(100).map((i) => ({ i, k: '', was: '', mix: 1 }));
  let pick = '', counts = null;
  let w = 0, small = false, under = false, wave = null, ball = null, area = null, bar = null;
  let dpr = 1, most = 2; // canvas pixels for each CSS pixel, and the most to use: see `tune`
  let hung = 0, began = 0; // when the ball dropped in, and when the music started

  // ------------------------------------------------------------ where everything goes
  // The ball hangs beside the words, or under them where there is no room beside. Either way, nothing sits between it
  // and the bars, so all of its light can be seen.
  const within = (low, v, high) => Math.max(low, Math.min(high, v));
  const snap = (v) => Math.round(v * dpr) / dpr; // to the nearest line between two pixels
  function place() {
    const base = top.getBoundingClientRect();
    if (!base.width) return;
    w = base.width;
    small = w <= 760;
    under = w < 1000;
    const room = $('.room').getBoundingClientRect(), left = room.left - base.left, W = room.width, y = room.top - base.top;
    const words = $('.lede').getBoundingClientRect().right - base.left;
    const air = under ? within(150, room.height * 0.42, 260) : within(70, room.height * 0.27, 170); // for the light to cross
    wave = { x: left, w: W, y: y + air, h: room.height - air };
    if (under) {
      const r = within(32, air * 0.22, 58);
      ball = { r, x: left + W * 0.5, y: y + 22 + r };
    } else {
      const r = Math.min(96, wave.y * 0.29, W * 0.075);
      ball = { r, x: Math.max(left + W * 0.77, words + r + 40), y: wave.y * 0.42 };
    }
    // The canvas covers only the part that moves, so there is less to paint on each frame.
    dpr = Math.min(ms(1) ? most : 3, window.devicePixelRatio || 1);
    const from = under ? snap(y - 10) : 0;
    area = { y: from, h: y + room.height + 12 - from };
    canvas.style.top = `${from}px`;
    fit(canvas, w, area.h, dpr);
    dress();
    if (!counts) return;
    const el = KIND.map((k) => tally[k]);
    el.forEach((e) => { e.style.left = ''; });
    if (small) return;
    // Each count sits under its own bars, or as near as it fits.
    const [a, b, c] = el.map((e) => e.offsetWidth);
    const at = [0, counts[0], counts[0] + counts[1]].map((n) => (n / 100) * W), gap = 28;
    at[1] = Math.max(at[1], a + gap);
    at[2] = Math.min(Math.max(at[2], at[1] + b + gap), W - c);
    at[1] = Math.min(at[1], at[2] - b - gap);
    el.forEach((e, i) => { e.style.left = `${at[i]}px`; });
  }

  // The bars. Their sides sit exactly between two pixels, so they stay sharp at every screen size. The glow around a bar
  // is painted once for each color, at a few heights, and the nearest one is stretched to fit the bar on every frame.
  function dress() {
    KIND.forEach((k) => { COLOR[k] = css(`--${k}`); });
    const pitch = wave.w / 100, key = [pitch, wave.x, wave.h, dpr, ...KIND.map((k) => COLOR[k])].join();
    if (bar && bar.key === key) return;
    const width = Math.max(2, Math.round(Math.max(1.7, pitch * 0.41) * dpr)), reach = Math.round(within(3.4, pitch * 0.78, 10) * dpr); // in pixels
    const core = Math.max(2 - (width % 2), Math.floor(width * 0.12) * 2 + (width % 2)); // as odd or even as the bar, so it stays centered
    const size = width + 2 * reach, end = reach + Math.ceil(width / 2), mid = size / 2, half = Math.floor(mid);
    const heights = d3.range(5).map((n) => Math.max(1, Math.round((wave.h * dpr) / 1.8 ** n)));
    const glow = {};
    KIND.forEach((k) => {
      glow[k] = heights.map((long) => {
        const c = mk('canvas'), tall = 2 * end + long;
        Object.assign(c, { width: size, height: tall });
        const g = pen(c), soft = (grad) => { d3.range(11).forEach((q) => grad.addColorStop(q / 10, `rgb(0 0 0 / ${(1 - q / 10) ** 1.8})`)); return grad; };
        [[0, end], [end + long, end + long]].forEach(([y, at]) => { g.fillStyle = soft(g.createRadialGradient(mid, at, width / 2, mid, at, mid)); g.fillRect(0, y, size, end); }); // the round ends
        g.fillStyle = soft(g.createLinearGradient(reach, 0, 0, 0)); g.fillRect(0, end, half, long);
        g.fillStyle = soft(g.createLinearGradient(size - reach, 0, size, 0)); g.fillRect(half, end, size - half, long);
        g.globalCompositeOperation = 'source-in'; g.fillStyle = COLOR[k]; g.fillRect(0, 0, size, tall);
        return { c, long };
      });
    });
    bar = { key, pitch, glow, wide: size / dpr, end: end / dpr, reach: reach / dpr, w: width / dpr, core: core / dpr, x: bars.map((d) => snap(wave.x + (d.i + 0.5) * pitch - width / dpr / 2)) };
  }

  // Loudness at one bar: a few slow waves added together, quieter at the two ends.
  const loud = (i, t) => {
    const v = 0.5 + 0.26 * Math.sin(i * 0.47 + t * 1.9) * Math.sin(i * 0.11 - t * 0.7) + 0.2 * Math.sin(i * 1.31 - t * 2.6) + 0.17 * Math.sin(i * 0.23 + t * 1.1) + 0.12 * Math.sin(i * 2.17 + t * 3.1);
    return Math.min(1, Math.max(0.07, v * (0.3 + 0.7 * Math.sin(Math.PI * (0.06 + 0.88 * (i / 99))) ** 0.8)));
  };

  // ------------------------------------------------------------ painting
  // Shapes of the same color and brightness are painted together, which keeps slow phones smooth.
  const group = (levels = 40) => {
    const all = new Map();
    const path = (color, alpha) => {
      const step = Math.ceil(alpha * levels), id = color + step;
      if (!all.has(id)) all.set(id, { color, alpha: step / levels, path: new Path2D() });
      return all.get(id).path;
    };
    const fillAll = () => all.forEach((g) => { ctx.globalAlpha = g.alpha; ctx.fillStyle = g.color; ctx.fill(g.path); });
    return { path, fillAll };
  };
  // A bar with round ends. y0 and y1 are the middles of the two ends.
  const pill = (path, x, y0, y1, wide) => {
    const r = wide / 2;
    path.moveTo(x, y0); path.arc(x + r, y0, r, Math.PI, 0); path.lineTo(x + wide, y1); path.arc(x + r, y1, r, 0, Math.PI); path.closePath();
  };

  function paintBall({ x, y, r }, turn, t, calm) {
    const thread = Math.max(1, Math.round(dpr)) / dpr, high = under ? y - r - 26 : 0;
    const rope = ctx.createLinearGradient(0, y - r - 26, 0, y - r); // under the words, it fades up into the dark
    rope.addColorStop(0, under ? 'transparent' : '#4a4a58'); rope.addColorStop(1, '#4a4a58');
    ctx.fillStyle = rope; ctx.fillRect(snap(x - thread / 2), high, thread, y - r - high);
    ctx.fillStyle = '#08080b'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    const rows = small ? 9 : 13, glass = group(24), glint = group(16);
    for (let i = 0; i < rows; i += 1) {
      const la0 = -Math.PI / 2 + (i / rows) * Math.PI, la1 = la0 + (Math.PI / rows) * 0.88, la = (la0 + la1) / 2;
      const y0 = y + r * Math.sin(la0), y1 = y + r * Math.sin(la1), r0 = r * Math.cos(la0), r1 = r * Math.cos(la1), slant = Math.cos(la + 0.5);
      const cols = Math.max(5, Math.round(rows * 2 * Math.cos(la)));
      for (let j = 0; j < cols; j += 1) {
        const lo0 = ((j / cols + turn + i * 0.013) % 1) * TAU - Math.PI, lo1 = lo0 + (TAU / cols) * 0.88;
        if (lo0 < -Math.PI / 2 || lo1 > Math.PI / 2) continue;
        const s0 = Math.sin(lo0), s1 = Math.sin(lo1), seed = Math.abs(Math.sin(j * 12.9 + i * 78.2) * 43758.5) % 1;
        const mirror = (path) => { path.moveTo(x + r0 * s0, y0); path.lineTo(x + r0 * s1, y0); path.lineTo(x + r1 * s1, y1); path.lineTo(x + r1 * s0, y1); path.closePath(); };
        // now and then a mirror catches the color of one sample, and shows only that
        const wink = calm ? (seed > 0.8 ? 0.8 : 0) : Math.max(0, Math.sin(t * 1.4 + seed * 40)) ** 10;
        const k = wink > 0.03 && bars[Math.floor((seed * 731) % 100)].k;
        if (k) mirror(glint.path(COLOR[k], wink));
        // the rest reflect the room: nearly white where they face the lamp, nearly black where they face away
        const face = Math.max(0, Math.cos((lo0 + lo1) / 2 + 0.55) * slant), flash = Math.max(0, (face - 0.86) / 0.14) ** 2 * (seed > 0.4 ? 0.45 : 0.1);
        mirror(glass.path('#f1f2fa', Math.min(1, 0.07 + 0.74 * face ** 2.4 * (0.35 + 0.65 * seed) + flash) * (k ? 1 - wink : 1)));
      }
    }
    glass.fillAll();
    glint.fillAll();
    ctx.globalAlpha = 1;
  }

  function paint(now, dt) {
    const calm = !ms(1), t = calm ? 0 : now / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, -area.y * dpr);
    ctx.clearRect(0, area.y, w, area.h + 1);
    // The ball drops in once the numbers are ready, so loading them never makes it stutter.
    if (!hung && (counts || now > 5000)) hung = now;
    if (!hung) return;
    const drop = calm ? 1 : d3.easeBackOut.overshoot(0.9)(Math.min(1, (now - hung) / 900));
    const b = { ...ball, y: ball.y - (1 - drop) * (under ? 20 : ball.y + ball.r + 4) };
    const turn = t * 0.03;
    const age = calm ? 99 : began ? (now - began) / 1000 : 0;

    if (counts) {
      const mid = wave.y + wave.h / 2, solid = group(), cores = group(16), shine = [];
      const add = (k, a, c, x, half, beam, sweep) => {
        const y0 = mid - half, y1 = mid + half;
        ctx.globalAlpha = a * beam; ctx.fillStyle = COLOR[k]; // its beam goes down now, under everything else
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(c - bar.pitch * 0.33, y0); ctx.lineTo(c + bar.pitch * 0.33, y0); ctx.fill();
        pill(solid.path(COLOR[k], a), x, y0, y1, bar.w);
        if (sweep > 0.12) {
          pill(cores.path('#fff', a * 0.5 * sweep ** 1.5), c - bar.core / 2, y0, y1, bar.core);
          shine.push([bar.glow[k], a * 0.55 * (sweep - 0.08), x - bar.reach, y0, y1]);
        }
      };
      bars.forEach((d) => {
        d.mix = calm ? 1 : Math.min(1, d.mix + dt * 2);
        const rise = calm ? 1 : d3.easeCubicOut(Math.max(0, Math.min(1, (age - 0.25 - d.i * 0.009) * 1.5)));
        const level = loud(d.i, t * 0.75) * rise, half = Math.max(1, (wave.h / 2 - 4) * level), x = bar.x[d.i], c = x + bar.w / 2;
        // A band of light sweeps over the bars as the ball turns, with a finer flicker inside it. Its beams brighten,
        // and the bars they land on glow.
        const sweep = calm ? 0.5 : (0.5 + 0.5 * Math.sin(d.i * 0.085 - t * 1.1)) ** 2 * (0.75 + 0.25 * Math.sin(d.i * 0.9 + t * 2.3));
        const beam = rise * (0.05 + (0.08 + 0.46 * sweep) * Math.sqrt(level));
        if (d.was && d.mix < 1) add(d.was, 1 - d.mix, c, x, half, beam, sweep);
        if (d.k && d.mix > 0) add(d.k, d.mix, c, x, half, beam, sweep);
      });
      ctx.imageSmoothingEnabled = false; // the glow is already one pixel to one across
      shine.forEach(([pics, a, x, y0, y1]) => {
        ctx.globalAlpha = a;
        let n = 0; // from tallest to shortest, the last one that is still tall enough
        while (n < pics.length - 1 && pics[n + 1].long >= (y1 - y0) * dpr) n += 1;
        ctx.drawImage(pics[n].c, x, y0 - bar.end, bar.wide, y1 - y0 + 2 * bar.end);
      });
      solid.fillAll();
      cores.fillAll();
      ctx.globalAlpha = 1;
    }
    paintBall(b, turn, t, calm);
  }

  // ------------------------------------------------------------ as sharp as the device can keep up with
  // It starts at 2 canvas pixels per CSS pixel, or fewer on a plainer screen. Once the entrance is over it uses all the
  // screen has, if frames come fast enough, and steps down whenever they come slowly.
  let gaps = [], slow = 0, raised = false, trial = null, roof = 3;
  function tune(gap) {
    if (!roof || !began || performance.now() - began < 2200 || gap > 300) return;
    gaps.push(gap);
    if (gaps.length < (raised ? 14 : 45)) return; // right after a step up, a quick look is enough to see a device struggle
    const pace = d3.mean(gaps.slice(6).sort(d3.ascending).slice(0, -3)); // without the odd hiccup
    const use = (to) => { most = to; place(); }, less = [2, 1.5, 1].find((s) => s < dpr - 0.01 && s >= (small ? 1.5 : 1));
    const helped = !trial || pace < trial.pace * 0.94;
    gaps = [];
    // If a step down made no difference, the pixels were not the problem (a phone saving power, for one): undo it, and stop.
    if (!helped) { roof = 0; use(trial.from); return; }
    trial = null;
    slow = pace > 20 ? slow + 1 : 0;
    // One slow stretch is enough, except in the first seconds: drawing the charts further down slows a couple of them,
    // so it then takes three in a row.
    const early = performance.now() - began < 7000 && !raised;
    if (less && slow > (early ? 2 : 0)) { trial = { from: most, pace }; roof = less; slow = 0; raised = false; use(less); return; }
    raised = pace < 18.2 && dpr < Math.min(roof, window.devicePixelRatio) - 0.01;
    if (raised) use(3);
  }

  // ------------------------------------------------------------ it plays only while it can be seen
  let raf = 0, last = 0, seen = false;
  const loop = (now) => {
    raf = 0;
    if (!seen || !ball) return;
    paint(now, Math.min(0.05, (now - last) / 1000));
    if (ms(1)) tune(now - last);
    last = now;
    if (ms(1)) raf = requestAnimationFrame(loop);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const settle = () => { place(); wake(); };
  new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen) settle(); }).observe(canvas);
  const sizes = new ResizeObserver(settle); // also catches the font arriving
  [top, $('.room'), $('.lede'), ...Object.values(tally)].forEach((e) => sizes.observe(e));

  // ------------------------------------------------------------ the numbers and the drug names
  // For the light on the rest of the page (light.js): where the ball hangs, how bright its light is by now, and the bars.
  // It comes on as the ball drops in, or is simply on if the reader starts further down and doesn't see that.
  UI.stage = () => (ball && (hung || !seen) ? { x: ball.x, y: top.offsetTop + ball.y, r: ball.r, lit: ms(1) && hung ? Math.min(1, (performance.now() - hung) / 1600) : 1, bars } : null);

  dash.draw('opening', () => {
    const d = (get('plates') || []).find((x) => x.category === pick);
    if (!d) return;
    counts = hundred([d.only, d.plus, d.missing]);
    const kinds = KIND.flatMap((k, i) => Array(counts[i]).fill(k));
    bars.forEach((x, i) => { if (x.k !== kinds[i]) Object.assign(x, { was: x.k, k: kinds[i], mix: x.k ? 0 : 1 }); });
    if (!began) began = performance.now();
    $('.cap').textContent = pick ? fill(COPY.hero.plate_drug, { drug: PHRASE[pick] }) : COPY.hero.plate_all;
    KIND.forEach((k, i) => roll(tally[k].querySelector('b'), counts[i], num, 900));
    const choose = $('.choose');
    if (!choose.firstChild) choose.append(...['', ...CATS.filter((c) => c !== 'Other' && c !== 'Not specified')].map((c) => {
      const b = mk('button', '', c ? brief(c) : 'All');
      b.type = 'button';
      b.dataset.category = c;
      b.addEventListener('click', () => { if (pick !== c) { pick = c; dash.draw('opening'); } });
      return b;
    }));
    [...choose.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.category === pick)));
    settle();
  });
})();

/* The mirror ball's light on the whole page. Every mirror throws one soft spot at the wall behind the ball. The spots run in
   rows that bend around it, all at one calm speed, and get larger, softer and dimmer the further they are from it. They are
   mostly white. Patches of them have the colors of the 100 bars in the opening, since that is what the ball reflects. */
(() => {
  const { mk, ms } = UI;
  const TAU = Math.PI * 2, SCALE = 3; // the spots are soft, so they are drawn at a third of the size and scaled up
  const DARK = '#08080b', WHITE = [230, 232, 250];
  const WALL = 760; // from the ball to the wall, which sets how much the rows bend
  const SPEED = 0.019; // radians a second: about 15 pixels at the ball and 40 at the edge of the page
  let unit = 1; // the whole pattern shrinks with the ball, on phones
  const strength = (far) => 0.42 + 0.08 / (1 + (far / unit / 600) ** 2); // of the brightest spot this far from the ball
  const BEHIND_WORDS = 0.084; // the most light there may be behind words, so they always stand out at least 7 to 1
  const EDGE = 24, ROUGH = 16; // spots start to dim this far from words, on a map with one square for every 16 pixels

  // The same "random" number for the same mirror every time.
  const chance = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // Mirrors next to each other catch the same lamp, so colors come in patches. Gives a bar's number, or -1 for white.
  const lampOf = (i, j) => {
    const v = Math.sin(i * 0.9 + 1.7 * Math.sin(j * 0.31)) + Math.sin(j * 0.47 + i * 0.6 + 2) + (chance(i, j) - 0.5) * 0.9;
    return Math.abs(v) > 1.05 ? Math.floor(chance(Math.round(i / 3) + (v > 0 ? 50 : 0), Math.round(j / 4)) * 100) : -1;
  };
  const rows = [];
  for (let y = -420, i = 0; y < 12000; i += 1) {
    const n = Math.round(TAU / (0.118 * (1 + Math.max(0, Math.abs(y) - 250) / 1500)));
    rows.push({ y, mirrors: d3.range(n).map((j) => ({
      turn: ((j + (i % 2) / 2 + (chance(i, j) - 0.5) * 0.24) / n) * TAU, off: (chance(j, i) - 0.5) * (12 + Math.abs(y) * 0.012),
      size: 0.72 + chance(i + 9, j) * 0.56, bright: 0.24 + 0.76 * chance(i, j + 40) ** 1.5, bar: lampOf(i, j),
    })).filter((m, j) => chance(i + 3, j + 7) < 0.88) });
    y += 54 + Math.abs(y) * 0.042;
  }

  // One spot, on black: clear edges near the ball, a blur far from it. Each color is painted once.
  const pictures = new Map();
  const spot = (rgb, soft) => {
    const key = `${rgb}|${soft}`;
    if (!pictures.has(key)) {
      const n = 26, c = mk('canvas'), g = c.getContext('2d'), im = g.createImageData(n, n);
      c.width = c.height = n;
      for (let i = 0; i < n * n; i += 1) {
        const far = Math.hypot(((i % n) + 0.5) / n * 2 - 1, (Math.floor(i / n) + 0.5) / n * 2 - 1), t = Math.max(0, Math.min(1, (1 - far) / soft)), v = t * t * (3 - 2 * t);
        im.data.set([rgb[0] * v, rgb[1] * v, rgb[2] * v, 255], i * 4);
      }
      g.putImageData(im, 0, 0);
      pictures.set(key, c);
    }
    return pictures.get(key);
  };
  const COLORS = { only: [198, 255, 26], plus: [47, 157, 255], missing: [255, 61, 134] }; // the result colors from site.css

  // ------------------------------------------------------------ the picture of the light
  // `wall` lies on the page itself and scrolls with it, so the spots stay where they fall. It reaches past the window above
  // and below, and moves along when the reader gets near its edge. The two bars that stay on screen show a copy of what is
  // behind them. Its frame keeps it from ever making the page longer.
  const frame = mk('div', 'light'), wall = mk('canvas'), ctx = wall.getContext('2d', { alpha: false });
  frame.append(wall);
  document.body.prepend(frame);
  const bars = [...document.querySelectorAll('.nav, .filters')].map((el) => { const c = mk('canvas', 'light-copy'); el.prepend(c); return { el, c, g: c.getContext('2d', { alpha: false }) }; });
  let W = 0, H = 0, from = 0;
  const size = (c, w, h) => { if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h }); };

  function measure() {
    W = document.documentElement.clientWidth;
    const tall = window.innerHeight, page = document.body.offsetHeight, past = Math.round(tall * 0.25);
    from = Math.max(0, Math.min(page - tall, window.scrollY) - past);
    H = Math.min(page - from, tall + 2 * past);
    Object.assign(wall.style, { top: `${from}px`, width: `${W}px`, height: `${H}px` });
    size(wall, Math.ceil(W / SCALE), Math.ceil(H / SCALE));
    bars.forEach(({ c, el }) => size(c, Math.ceil(W / SCALE), Math.ceil(el.offsetHeight / SCALE)));
  }

  // ------------------------------------------------------------ where the words are
  // A rough map of the page: how much of the light is let through at each place. It is 1 where there are no words. Charts
  // count as words, since their labels are everywhere.
  let map = null;
  function findWords(ball) {
    const across = Math.ceil(document.documentElement.clientWidth / ROUGH) + 1, down = Math.ceil(document.body.offsetHeight / ROUGH) + 1, top = window.scrollY;
    const at = new Float32Array(across * down).fill(1);
    const add = (r) => {
      if (r.width <= 1 || r.height <= 1) return;
      const aside = (low, high, v) => Math.max(low - v, 0, v - high);
      const left = BEHIND_WORDS / strength(Math.hypot(aside(r.left, r.right, ball.x), aside(r.top + top, r.bottom + top, ball.y)));
      const cell = (v, most) => Math.max(0, Math.min(most - 1, v));
      for (let y = cell(Math.floor((r.top + top - EDGE) / ROUGH), down); y <= cell(Math.ceil((r.bottom + top + EDGE) / ROUGH), down); y += 1) {
        for (let x = cell(Math.floor((r.left - EDGE) / ROUGH), across); x <= cell(Math.ceil((r.right + EDGE) / ROUGH), across); x += 1) at[y * across + x] = Math.min(at[y * across + x], left);
      }
    };
    const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => {
      if (n.nodeType === 3) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      if (n.hidden || n.matches('.filters')) return NodeFilter.FILTER_REJECT;
      if (n.matches('svg, .plate, .dots, .record')) { add(n.getBoundingClientRect()); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_SKIP;
    } });
    const range = document.createRange();
    while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); [...range.getClientRects()].forEach(add); }
    map = { across, down, at };
  }
  const through = (x, y) => { // read between the squares, so nothing ever changes with a jump
    const { across, down, at } = map, u = Math.max(0, Math.min(across - 1.001, x / ROUGH)), v = Math.max(0, Math.min(down - 1.001, y / ROUGH));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * across + i;
    return (at[o] * (1 - a) + at[o + 1] * a) * (1 - b) + (at[o + across] * (1 - a) + at[o + across + 1] * a) * b;
  };

  const fitTo = (ball) => { unit = Math.max(0.62, Math.min(1, ball.r / 88)); };
  let on = 0; // once it is on, it stays on
  function paint(turn, { x: bx, y: by, r, lit, bars: heard }) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = DARK; ctx.fillRect(0, 0, wall.width, wall.height);
    if (!map) { copy(); return; }
    on = Math.max(on, lit);
    ctx.globalCompositeOperation = 'lighten'; // two colors that meet stay two colors, instead of mixing into a third
    // The two bars hold words too, and they stay on screen, so the shade behind them goes along.
    const strips = bars.map(({ el }) => { const box = el.getBoundingClientRect(), y0 = box.top + window.scrollY, y1 = y0 + box.height; return { y0, y1, left: BEHIND_WORDS / strength(Math.max(0, y0 - by, by - y1)) }; });
    const bendOf = (high) => Math.sign(high) * Math.min(Math.abs(high), 440 + Math.abs(high) * 0.14); // how far a row bends away, for each unit
    rows.forEach((row) => {
      if (by + row.y * unit > from + H + 200 || by + (row.y + 3.2 * bendOf(row.y) + 200) * unit < from) return; // nowhere near the window
      row.mirrors.forEach((m) => {
        const at = (m.turn + turn) % TAU, a = at > Math.PI ? at - TAU : at;
        if (Math.abs(a) > 1.32) return; // facing away from the wall
        const high = row.y + m.off;
        const dx = WALL * Math.tan(a) * unit, dy = (high + bendOf(high) * (1 / Math.cos(a) - 1)) * unit, x = bx + dx, y = by + dy;
        if (x < -90 || x > W + 90 || y < from - 90 || y > from + H + 90) return;
        const far = Math.hypot(dx, dy), big = m.size * (3.8 + far * 0.0112), long = 1.3 + Math.min(0.7, far / unit / 1300);
        const cos = (dx / far) * big, sin = (dy / far) * big, near = Math.min(1, (far - r * 1.1) / 50);
        if (near <= 0) return; // behind the ball
        // It dims as a whole when any part of it comes near words.
        let left = Math.min(through(x, y), through(x + cos * long, y + sin * long), through(x - cos * long, y - sin * long), through(x - sin, y + cos), through(x + sin, y - cos)); // its middle, both ends and both sides
        const tall = Math.abs(sin) * long + Math.abs(cos);
        strips.forEach((s) => { const away = Math.max(s.y0 - y, y - s.y1, 0) - tall * 0.6; if (away < EDGE) left = Math.min(left, s.left + (1 - s.left) * Math.max(0, away / EDGE)); });
        const power = on * m.bright * strength(far) * near * left;
        if (power < 0.02) return;
        ctx.setTransform(cos * long / SCALE, sin * long / SCALE, -sin / SCALE, cos / SCALE, x / SCALE, (y - from) / SCALE); // pointing away from the ball
        const soft = far < 420 ? 0.6 : far < 1100 ? 0.85 : 1, bar = m.bar < 0 ? null : heard[m.bar];
        const show = (rgb, share) => { ctx.globalAlpha = power * share; ctx.drawImage(spot(rgb, soft), -1, -1, 2, 2); };
        if (!bar || !bar.k) { show(WHITE, 1); return; }
        if (bar.was && bar.mix < 1) show(COLORS[bar.was], 1 - bar.mix);
        show(COLORS[bar.k], bar.mix);
      });
    });
    copy();
  }
  // The bars show what is on the wall behind them.
  function copy() {
    bars.forEach(({ el, c, g }) => {
      const top = el.getBoundingClientRect().top;
      if (top < window.innerHeight) g.drawImage(wall, 0, (top + window.scrollY - from) / SCALE, c.width, c.height, 0, 0, c.width, c.height);
    });
  }

  // ------------------------------------------------------------ when it moves
  let raf = 0, last = 0, began = 0, spun = 0.4, before = 0, pace = 16;
  const step = (now) => {
    raf = 0;
    const stage = UI.stage && UI.stage(), moving = Boolean(ms(1)); // not with reduced motion, and not in a hidden tab
    pace += (Math.min(100, now - before) - pace) * 0.1; // how long frames take lately
    before = now;
    // 30 times a second is plenty for something this slow, and half of that where the device is struggling.
    if (stage && now - last > (pace > 24 ? 62 : 30)) {
      if (!W || window.scrollY < from || window.scrollY + window.innerHeight > from + H) measure();
      if (moving) {
        began = began || now;
        spun += Math.min(0.12, (now - last) / 1000) * SPEED * (1 + 7 * Math.exp(-(now - began) / 700)); // swings in with the ball, then settles down
      }
      last = now;
      paint(spun, stage);
    }
    if (moving || !stage) wake();
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(step); };
  const again = () => { last = 0; wake(); };
  // When the page changes shape, find the words again once it has settled.
  let wait = 0;
  const changed = () => { clearTimeout(wait); wait = setTimeout(() => { const ball = UI.stage && UI.stage(); if (!ball) { changed(); return; } fitTo(ball); findWords(ball); measure(); again(); }, 160); };
  new ResizeObserver(changed).observe(document.body);
  document.addEventListener('click', changed);
  dash.onData(changed);
  if (document.fonts) document.fonts.ready.then(changed);
  window.addEventListener('resize', () => { measure(); again(); });
  window.addEventListener('scroll', () => { if (!ms(1)) again(); }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  wake();
})();

/* The findings and the navigation. */
(() => {
  const { COPY, LABEL, brief, num, fill, rich, mk, swatch, ms, css, fit, pen, get, many, showTip, hideTip, pinTip, hover, hundred, once, tabs } = UI;

  // ------------------------------------------------------------ the year that isn't over yet
  // Wherever a line or a text ends in it, it is called "2026 so far", and the stretch of line that leads to it is dotted.
  // counts.json says which year it is, and names none once the data covers a whole year.
  const unfinished = () => (get('counts') || {}).unfinished_year;
  const yearName = (year) => (year && year === unfinished() ? fill(COPY.findings.so_far, { year }) : String(year));
  // A drawn line in two parts: up to its next to last point, and the stretch from there to the last one.
  const lastStretch = (d) => { const cut = Math.max(d.lastIndexOf('C'), d.lastIndexOf('L')); return [d.slice(0, cut), `M${d.slice(0, cut).match(/[^A-Z,]+,[^A-Z,]+$/)[0]}${d.slice(cut)}`]; };
  Object.assign(UI, { unfinished, yearName, lastStretch }); // explore.js marks its lines the same way

  // ------------------------------------------------------------ a plate of 100 wells
  // fills: 100 class names. Wells that change flip over in a wave from the top left: `wave` gives the delay of each.
  function plate(el, fills, wave = (i) => ((i % 10) + Math.floor(i / 10)) * 5) {
    if (!el.__wells) {
      el.__wells = d3.range(100).map(() => { const well = mk('span', 'well'); well.append(mk('i')); return well; });
      el.replaceChildren(...el.__wells);
    }
    el.__wells.forEach((well, i) => {
      if (well.dataset.k === fills[i]) return;
      const dot = well.firstChild;
      const delay = ms(1) ? wave(i) : 0;
      well.dataset.k = fills[i];
      dot.getAnimations().forEach((a) => a.cancel());
      if (!ms(1)) { dot.className = `b-${fills[i]}`; return; }
      const was = dot.className && dot.className !== 'b-empty'; // an empty well has nothing to flip away
      dot.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: was ? 140 : 0, delay, fill: 'both', easing: 'ease-in' }).onfinish = () => {
        dot.className = `b-${well.dataset.k}`;
        dot.getAnimations().forEach((a) => a.cancel());
        dot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
      };
    });
  }
  const inked = (n) => d3.range(100).map((i) => (i < n ? 'ink' : 'empty')); // the first n are filled
  // How many of 100 had each result, in this order. The one that is also given in words, `said`, keeps its rounded share and
  // the other two fill up the rest, so a picture and the text beside it always give the same number.
  const KINDS = ['only', 'plus', 'missing'];
  const outOf100 = (t, said) => {
    const [a, b] = KINDS.filter((k) => k !== said), both = t[a] + t[b];
    const n = Math.round((t[said] / (t[said] + both)) * 100), first = both ? Math.round((t[a] / both) * (100 - n)) : 0;
    const of = { [said]: n, [a]: first, [b]: 100 - n - first };
    return KINDS.map((k) => of[k]);
  };

  // ------------------------------------------------------------ findings: one at a time
  const SIZED = ['story_line', 'story_record', 'story_pads'];
  tabs('finding', 'opioids', (which) => {
    document.querySelectorAll('[data-finding]').forEach((panel) => {
      panel.hidden = panel.dataset.finding !== which;
      if (!panel.hidden && ms(1)) panel.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    });
    SIZED.forEach((name) => dash.draw(name)); // a hidden chart has no width, so it is drawn when first shown
  });

  dash.draw('story_stat', (el) => {
    const rows = get('site_story');
    if (!rows) return;
    const r0 = (v) => Math.round(v);
    const find = (test) => rows.filter(test).pop();
    const v = {
      opioids: () => { const h = find((r) => r.story === 'heroin'); return { west_pct: r0(h.west_fentanyl_pct), rest_pct: r0(h.rest_fentanyl_pct) }; },
      pills: () => ({ xanax: r0(find((r) => r.drug === 'Xanax').missing_pct), adderall: r0(find((r) => r.drug === 'Adderall').missing_pct) }),
      mdma: () => { const d = find((r) => r.story === 'mdma'); return { pct: r0(d.only_pct), year: yearName(d.year) }; },
      cocaine: () => ({ pct: r0(find((r) => r.story === 'cocaine_all').only_pct) }),
      ketamine: () => ({ pct: r0(find((r) => r.story === 'ketamine_all').only_pct) }),
      fentanyl: () => { const d = find((r) => r.story === 'fentanyl' && r.drug === 'Opioids'); return { opioid_pct: r0((d.fentanyl_n / d.n) * 100) }; },
      tusi: () => { const t = find((r) => r.story === 'tusi'); return { n: t.n, cocaine_n: t.found.find((f) => f.substance === 'Cocaine').n }; },
    }[el.dataset.story]();
    el.textContent = fill(COPY.findings.tabs[el.dataset.story].stat, v);
  });

  // ------------------------------------------------------------ findings: words
  const SHORT = { Methylsulfonylmethane: 'MSM' };
  dash.draw('story_text', (el) => {
    const rows = get('site_story');
    if (!rows) return;
    const which = el.dataset.story;
    const r0 = (v) => Math.round(v);
    // How a cut went from its worst year to the latest one, and if it has clearly come back since its lowest, that too.
    const course = (years, pct) => {
      const peak = d3.greatest(years, pct);
      const last = years[years.length - 1];
      const low = d3.least(years.filter((r) => r.year >= peak.year), pct);
      return fill(pct(last) - pct(low) >= 5 ? COPY.findings.fell_then_rose : COPY.findings.fell,
        { peak_pct: r0(pct(peak)), peak_year: peak.year, low_pct: r0(pct(low)), low_year: low.year, last_pct: r0(pct(last)), last_year: yearName(last.year) });
    };
    let v = {};
    if (which === 'opioids') {
      const h = rows.find((r) => r.story === 'heroin');
      v = { since_year: h.year, rest_n: num(h.rest_n), rest_fentanyl_pct: r0(h.rest_fentanyl_pct), rest_heroin_pct: r0(h.rest_heroin_pct), west_n: num(h.west_n), west_heroin_pct: r0(h.west_heroin_pct), west_fentanyl_pct: r0(h.west_fentanyl_pct) };
    } else if (which === 'all_opioids') {
      const x = rows.find((r) => r.story === 'xylazine');
      v = { from_year: x.from_year, from_pct: r0(x.from_pct), to_year: yearName(x.to_year), to_pct: r0(x.to_pct), medetomidine_from_pct: r0(x.medetomidine_from_pct), medetomidine_to_pct: r0(x.medetomidine_to_pct) };
    } else if (which === 'pills') {
      const [x, a] = ['Xanax', 'Adderall'].map((d) => rows.find((r) => r.drug === d));
      const benzo = /azolam|azepam/i.test(x.instead[0].substance) ? ', a similar drug that isn’t an approved medicine' : '';
      v = {
        xanax_year: x.year, xanax_place: x.top.place, xanax_place_pct: r0(x.top.missing_pct), xanax_others_pct: r0(x.others.missing_pct),
        xanax_missing_pct: r0(x.missing_pct), xanax_n: num(x.n), xanax_top: x.instead[0].substance.toLowerCase() + benzo,
        adderall_missing_pct: r0(a.missing_pct), adderall_n: num(a.n), adderall_top_n: num(a.instead[0].n), adderall_top: a.instead[0].substance.toLowerCase(),
      };
    } else if (which === 'cocaine') {
      const years = rows.filter((r) => r.story === 'cocaine');
      const all = rows.find((r) => r.story === 'cocaine_all');
      const top = all.cuts[0].substance;
      v = {
        since_year: all.year, n: num(all.n), contained_pct: r0(all.contained_pct), only_pct: r0(all.only_pct),
        cut_top: top.toLowerCase() + (top === 'Levamisole' ? ', a livestock dewormer' : ''), cut_course: course(years, (r) => r.cuts[top]),
        fentanyl_n: num(all.fentanyl_n), fentanyl_place: all.fentanyl_place, fentanyl_place_n: num(all.fentanyl_place_n),
      };
    } else if (which === 'ketamine') {
      const years = rows.filter((r) => r.story === 'ketamine');
      const all = rows.find((r) => r.story === 'ketamine_all');
      v = {
        since_year: all.year, contained_pct: r0(all.contained_pct), only_pct: r0(all.only_pct), cut: SHORT[all.cut] ? `${SHORT[all.cut]}, a joint supplement` : all.cut.toLowerCase(),
        cut_course: course(years, (r) => r.cut_pct),
      };
    } else if (which === 'fentanyl') {
      const of = (drug) => rows.find((r) => r.story === 'fentanyl' && r.drug === drug);
      const [op, co, md] = [of('Opioids'), of('Cocaine / crack'), of('MDMA / ecstasy')];
      v = {
        year: op.year, opioid_pct: r0((op.fentanyl_n / op.n) * 100), cocaine_n: num(co.fentanyl_n), cocaine_total: num(co.n),
        cocaine_place: co.place, cocaine_place_n: num(co.place_n), mdma_n: num(md.fentanyl_n), mdma_total: num(md.n),
      };
    } else if (which === 'tusi') {
      const t = rows.find((r) => r.story === 'tusi');
      const count = (s) => t.found.find((f) => f.substance === s).n;
      v = { n: num(t.n), ketamine_n: count('Ketamine'), mdma_n: count('MDMA'), named_n: count('2C-B'), cocaine_n: count('Cocaine') };
    } else {
      const md = rows.filter((r) => r.story === 'mdma');
      v = { first_pct: r0(md[0].only_pct), first_year: md[0].year, last_pct: r0(md[md.length - 1].only_pct), last_year: yearName(md[md.length - 1].year) };
    }
    rich(el, COPY.findings[which].body, v);
  });

  // ------------------------------------------------------------ findings: heroin in the West and in the rest of the US
  // Both plates fill at one pace, a dot at a time, so the West stops early while the other one goes on. The count under each
  // is the number of dots lit so far.
  let filled = 0; // when both are done. The line below them waits for that before it plays
  dash.draw('story_heroin', (el) => {
    const h = (get('site_story') || []).find((r) => r.story === 'heroin');
    if (!h || el.__drawn) return;
    el.__drawn = true;
    const halves = ['west', 'rest'].map((part) => {
      const box = el.querySelector(`[data-part="${part}"]`), n = Math.round(h[`${part}_fentanyl_pct`]);
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', `${n} ${COPY.findings.opioids[part]}`); // read aloud, it is never still counting
      return { n, dots: box.querySelector('.plate'), count: box.querySelector('b') };
    });
    const show = (most) => halves.forEach(({ n, dots, count }) => {
      const lit = Math.min(n, Math.floor(most));
      plate(dots, inked(lit), () => 0);
      count.textContent = lit;
    });
    if (!ms(1)) { show(100); return; }
    show(0);
    once(el, () => {
      const pace = ms(12);
      if (!pace) { show(100); return; }
      filled = performance.now() + 100 * pace;
      const clock = d3.timer((t) => { show(t / pace); if (t >= 100 * pace) clock.stop(); });
    }, 0.75);
  });

  // ------------------------------------------------------------ findings: a line you scrub, and its plate
  const byOutcome = (d) => outOf100({ only: d.only_pct, plus: d.plus_pct, missing: d.missing_pct }, 'only').flatMap((n, i) => Array(n).fill(KINDS[i]));
  const RESULTS = Object.fromEntries(KINDS.map((k) => [k, LABEL[k]])); // what is counted under a plate
  const LINES = {
    opioids: { title: COPY.findings.all_opioids.title, tall: 276, series: [{ key: 'fentanyl_pct', label: 'Fentanyl', cls: 'ink', area: true }, { key: 'xylazine_pct', label: 'Xylazine', cls: 'soft' }], cap: 'plate_opioids', fills: (d) => inked(Math.round(d.fentanyl_pct)), key: { ink: COPY.findings.had_fentanyl } },
    mdma: { series: [{ key: 'only_pct', label: LABEL.only, cls: 'only', area: true }], cap: 'plate_mdma', fills: byOutcome, key: RESULTS },
    // One line at a time: `shown` holds the picked substance's share, and glides when the pick changes.
    cocaine: { series: [{ key: 'shown', label: '', cls: 'plus', area: true }], cap: 'plate_cocaine', fills: byOutcome, key: RESULTS, top: 30, step: 10 },
    ketamine: { series: [{ key: 'only_pct', label: COPY.findings.ketamine_only, cls: 'only', area: true }, { key: 'cut_pct', label: '', cls: 'plus' }], cap: 'plate_ketamine', fills: byOutcome, key: RESULTS },
  };

  // Which substance the cocaine line shows. The buttons carry its share across all the years shown.
  let cut = '';
  dash.draw('story_cuts_label', (el) => {
    const all = (get('site_story') || []).find((r) => r.story === 'cocaine_all');
    if (all) el.textContent = fill(COPY.findings.cuts_label, { year: all.year });
  });
  dash.draw('story_cuts', (el) => {
    const all = (get('site_story') || []).find((r) => r.story === 'cocaine_all');
    if (!all || el.firstChild) return;
    cut = cut || all.cuts[0].substance;
    el.replaceChildren(...all.cuts.map(({ substance, pct }) => {
      const b = mk('button');
      b.type = 'button';
      b.append(mk('b', '', `${Math.round(pct)}%`), document.createTextNode(` ${substance}`));
      b.setAttribute('aria-pressed', String(substance === cut));
      b.addEventListener('click', () => {
        if (cut === substance) return;
        cut = substance;
        [...el.children].forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        const chart = document.querySelector('[data-draw="story_line"][data-story="cocaine"]');
        if (chart.__pick) chart.__pick(substance);
      });
      return b;
    }));
  });

  dash.draw('story_line', (el) => {
    const story = el.dataset.story;
    const rows = (get('site_story') || []).filter((r) => r.story === story);
    if (!rows.length) return;
    const width = el.clientWidth;
    if (!width || el.__w === width) return;
    el.__w = width;
    const { title = COPY.findings[story].title, series, cap, fills, key, top = 100, step = 50, tall = 330 } = LINES[story];
    if (story === 'cocaine') {
      cut = cut || Object.keys(rows[0].cuts)[0];
      series[0].label = cut;
      rows.forEach((d) => { d.shown = d.cuts[cut]; });
    }
    if (story === 'ketamine') {
      const all = get('site_story').find((r) => r.story === 'ketamine_all');
      series[1].label = fill(COPY.findings.ketamine_cut, { cut: SHORT[all.cut] || all.cut.toLowerCase() });
    }
    const last = rows[rows.length - 1], going = last.year === unfinished(); // is its last year still going?
    const m = { t: 26, r: 14, b: going ? 45 : 30, l: 40 };
    const height = (window.innerWidth > 640 ? tall : 250) + m.b;
    const x = d3.scaleLinear(d3.extent(rows, (d) => d.year), [m.l + 8, width - m.r]);
    const y = d3.scaleLinear([0, top], [height - m.b, m.t]);
    const svg = d3.create('svg').attr('width', width).attr('height', height).attr('class', 'svg');
    const clip = `clip-${story}`;
    const clipRect = svg.append('clipPath').attr('id', clip).append('rect').attr('width', 0).attr('height', height + 20).attr('y', -10);

    const grid = svg.append('g').attr('class', 'grid');
    d3.range(0, top + 1, step).forEach((v) => {
      grid.append('line').attr('x1', m.l).attr('x2', width).attr('y1', y(v)).attr('y2', y(v));
      grid.append('text').attr('x', m.l - 8).attr('y', y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(`${v}%`);
    });
    const every = Math.ceil(rows.length / Math.max(2, Math.floor((width - m.l) / 44)));
    const ticks = svg.append('g').attr('class', 'ticks').selectAll('text').data(rows.filter((d, i) => (rows.length - 1 - i) % every === 0)).join('text')
      .attr('x', (d) => x(d.year)).attr('y', height - m.b + 22).attr('text-anchor', (d) => (d === last ? 'end' : 'middle')).attr('dx', (d) => (d === last ? m.r : 0)).text((d) => d.year);
    if (going) ticks.filter((d) => d === last).append('tspan').attr('x', width).attr('dx', 0).attr('dy', 15).text(` ${COPY.findings.so_far_tick}`);

    const curve = d3.curveMonotoneX;
    const line = (value) => { const path = d3.line((d) => x(d.year), (d) => y(value(d))).curve(curve)(rows); return going ? lastStretch(path) : [path]; };
    const drawLine = (g, cls, key, value) => line(value).forEach((part, i) => g.append('path').attr('class', `line s-${cls}${i ? ' is-so-far' : ''}`).attr('data-key', key).attr('d', part));
    if (story === 'cocaine') { // the other substances, faint, for scale
      const g = svg.append('g').attr('class', 'rest');
      Object.keys(rows[0].cuts).forEach((c) => drawLine(g, 'soft', c, (d) => d.cuts[c]));
    }
    [false, true].forEach((lit) => { // a faint full line, and the lit part up to the playhead
      const g = svg.append('g').attr('class', lit ? 'lit' : 'dim').attr('clip-path', lit ? `url(#${clip})` : null);
      series.forEach((s) => {
        if (s.area && lit) g.append('path').attr('class', `area f-${s.cls}`).attr('data-key', s.key).attr('d', d3.area((d) => x(d.year), y(0), (d) => y(d[s.key])).curve(curve)(rows));
        drawLine(g, s.cls, s.key, (d) => d[s.key]);
      });
    });

    const head = svg.append('g').attr('class', 'playhead').attr('tabindex', 0).attr('role', 'slider')
      .attr('aria-label', title).attr('aria-valuemin', rows[0].year).attr('aria-valuemax', last.year);
    head.append('line').attr('y1', m.t - 8).attr('y2', height - m.b);
    head.append('rect').attr('class', 'grip').attr('x', -9).attr('y', height - m.b - 9).attr('width', 18).attr('height', 18).attr('rx', 9);
    const dots = series.map((s) => {
      const g = head.append('g').attr('class', 'mark');
      g.append('circle').attr('r', 5.5).attr('class', `f-${s.cls}`);
      return { s, g, text: g.append('text') };
    });

    const plateEl = document.querySelector(`[data-story-plate="${story}"]`);
    const capEl = document.querySelector(`[data-story-cap="${story}"]`);
    const keyEl = document.querySelector(`[data-story-key="${story}"]`);
    let at = -1;
    const ends = [x(rows[0].year), x(last.year)];
    // How high each line runs at every pixel, so the marks can sit on it and the labels can keep clear of it.
    const trace = (value) => {
      const high = new Float32Array(width + 2).fill(NaN);
      let px = 0, py = 0;
      const bend = (a, b, c, d, e, f) => { // one piece of the curve. It moves evenly from left to right
        for (let i = Math.ceil(px); i <= e; i += 1) { const t = (i - px) / (e - px), u = 1 - t; high[i] = u ** 3 * py + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f; }
        [px, py] = [e, f];
      };
      const pencil = { moveTo: (a, b) => { [px, py] = [a, b]; }, lineTo: (e, f) => bend(0, py + (f - py) / 3, 0, f - (f - py) / 3, e, f), bezierCurveTo: bend, closePath() {} };
      d3.line((d) => x(d.year), (d) => y(value(d))).curve(curve).context(pencil)(rows);
      return high;
    };
    const traceAll = () => series.map((s) => trace((d) => d[s.key]));
    let traces = traceAll();
    const faint = story === 'cocaine' ? Object.keys(rows[0].cuts).map((c) => trace((d) => d.cuts[c])) : [];
    const heightAt = (high, px) => { const i = Math.floor(px), rest = px - i; return rest && i < ends[1] ? high[i] * (1 - rest) + high[i + 1] * rest : high[i]; };
    // Where a label goes, as a distance from its mark: over the mark, or as close to that as it can be without a line
    // behind it. Faint lines count for less. `above` is where the label of the line above sits, since the labels keep the
    // order of the lines.
    const place = (px, yy, wide, right, above) => {
      const from = Math.ceil(Math.max(ends[0], right ? px - 13 - wide : px + 7)), to = Math.min(ends[1], right ? px - 7 : px + 13 + wide);
      let best = -10, least = Infinity;
      const behind = (high, v) => { let n = 0; for (let i = from; i <= to; i += 1) if (high[i] > v - 16 && high[i] < v + 8) n += 1; return n; };
      const tryAt = (dy, away) => {
        const v = yy + dy;
        if (v < Math.max(m.t + 2, above + 17) || v > height - m.b - 5) return;
        let cost = away * 0.35;
        traces.forEach((high) => { cost += behind(high, v); });
        faint.forEach((high) => { const n = behind(high, v); cost += n && 4 + n * 0.15; });
        if (cost < least) [best, least] = [dy, cost];
      };
      for (let k = 0; k <= 96; k += 2) { tryAt(-10 - k, k); tryAt(k + 18, k + 16); }
      return best;
    };
    const widths = new Map(); // of the labels, measured once each
    const widthOf = (text) => {
      const name = text.text();
      if (!widths.get(name)) widths.set(name, text.node().getComputedTextLength());
      return widths.get(name) || name.length * 7;
    };
    const moveTo = (px) => {
      px = Math.max(ends[0], Math.min(ends[1], px));
      el.__px = px;
      clipRect.attr('width', px);
      head.attr('transform', `translate(${px},0)`);
      const i = d3.leastIndex(rows, (d) => Math.abs(x(d.year) - px));
      const d = rows[i];
      const right = px > width - 40 - 7 * d3.max(series, (s) => s.label.length); // no room left for the labels
      let above = -Infinity; // where the label before this one sits
      dots.forEach(({ s, g, text }, k) => {
        const yy = Math.abs(x(d.year) - px) < 1 ? y(d[s.key]) : heightAt(traces[k], px);
        g.attr('transform', `translate(0,${yy})`);
        text.attr('text-anchor', right ? 'end' : 'start').attr('x', right ? -10 : 10).text(`${s.label} ${Math.round(d[s.key])}%`);
        const dy = place(px, yy, widthOf(text), right, above);
        text.style('transform', `translateY(${dy}px)`);
        above = yy + dy;
      });
      if (i !== at) {
        at = i;
        ticks.classed('is-on', (t) => t === d);
        head.attr('aria-valuenow', d.year).attr('aria-valuetext', `${yearName(d.year)}: ${series.map((s) => `${s.label} ${Math.round(d[s.key])}%`).join(', ')}, ${num(d.n)} samples`);
        capEl.textContent = fill(COPY.findings[cap], { year: yearName(d.year) });
        const dots100 = fills(d);
        plate(plateEl, dots100);
        keyEl.replaceChildren(...Object.keys(key).map((k) => {
          const li = mk('li');
          li.append(swatch(k), mk('b', '', dots100.filter((v) => v === k).length), document.createTextNode(` ${key[k]}`));
          return li;
        }));
      }
    };
    const glide = (i, time = 250, wait = 0) => {
      const from = el.__px;
      if (!ms(time)) { moveTo(x(rows[i].year)); return; }
      svg.transition('glide').delay(wait).duration(time).ease(time > 1000 ? d3.easeSinInOut : d3.easeCubicOut).tween('x', () => { const f = d3.interpolateNumber(from, x(rows[i].year)); return (t) => moveTo(f(t)); });
    };
    const stop = () => svg.interrupt('glide');
    const snap = () => glide(d3.leastIndex(rows, (d) => Math.abs(x(d.year) - el.__px)));

    svg.append('rect').attr('class', 'hit').attr('width', width).attr('height', height)
      .on('pointermove pointerdown', (ev) => { stop(); moveTo(d3.pointer(ev)[0]); })
      .on('pointerleave pointerup', snap);
    head.raise().on('keydown', (ev) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[ev.key];
      const to = ev.key === 'Home' ? 0 : ev.key === 'End' ? rows.length - 1 : step ? Math.max(0, Math.min(rows.length - 1, at + step)) : null;
      if (to == null) return;
      ev.preventDefault();
      stop();
      glide(to);
    });
    el.replaceChildren(svg.node());

    // Swap the line for another substance: the shape morphs and the playhead stays on its year.
    el.__pick = (name) => {
      const mix = rows.map((d) => d3.interpolateNumber(d.shown, d.cuts[name]));
      series[0].label = name;
      const area = d3.area((d) => x(d.year), y(0), (d) => y(d.shown)).curve(curve);
      const at01 = (t) => {
        rows.forEach((d, i) => { d.shown = mix[i](t); });
        traces = traceAll();
        svg.selectAll('.area[data-key="shown"]').attr('d', area(rows));
        const parts = line((d) => d.shown);
        svg.selectAll('.line[data-key="shown"]').attr('d', function () { return parts[Number(this.classList.contains('is-so-far'))]; });
        moveTo(el.__px);
      };
      svg.interrupt('pick');
      if (!ms(1)) { at01(1); return; }
      svg.transition('pick').duration(450).ease(d3.easeCubicInOut).tween('shape', () => at01);
    };

    if (el.__played || !ms(1)) moveTo(x(last.year));
    else {
      moveTo(x(rows[0].year));
      const play = () => glide(rows.length - 1, 3200, story === 'opioids' ? Math.max(0, filled - performance.now()) : 0);
      once(el, () => { el.__played = true; setTimeout(play, 40); }); // a moment later, so the heroin plates get to start first
    }
  });

  // ------------------------------------------------------------ findings: 100 pills
  const SHAPES = {
    // A scored "bar" and a round tablet, drawn around 0,0.
    Xanax: { w: 15, h: 40, gapX: 7, gapY: 10, body: (g) => { g.append('rect').attr('x', -7.5).attr('y', -20).attr('width', 15).attr('height', 40).attr('rx', 4.5); }, score: 'M-7.5 -10H7.5M-7.5 0H7.5M-7.5 10H7.5' },
    Adderall: { w: 22, h: 22, gapX: 5, gapY: 8, body: (g) => { g.append('circle').attr('r', 11); }, score: 'M-11 0H11' },
  };
  dash.draw('story_pills', (el) => {
    const pills = (get('site_story') || []).filter((r) => r.story === 'pills');
    if (!pills.length || el.firstChild) return;
    el.replaceChildren(...pills.map((p) => {
      const box = mk('figure', 'pillset');
      const counts = outOf100({ only: p.only_n, plus: p.plus_n, missing: p.missing_n }, 'missing');
      // Share the "not as sold" pills between the main stand-ins, the rest under "something else".
      const pool = [...p.standins, { substance: COPY.findings.pills_other, n: p.others_n }];
      const raw = hundred(pool.map((s) => s.n)).map((v) => (v * counts[2]) / 100);
      const got = raw.map(Math.floor);
      d3.range(raw.length).sort((a, b) => (raw[b] - got[b]) - (raw[a] - got[a])).slice(0, counts[2] - d3.sum(got)).forEach((i) => { got[i] += 1; });
      const data = [...Array(counts[0]).fill({ k: 'only' }), ...Array(counts[1]).fill({ k: 'plus' }), ...pool.flatMap((s, i) => Array(got[i]).fill({ k: 'missing', s: s.substance }))];

      const cols = 20;
      const sh = SHAPES[p.drug];
      const cw = sh.w + sh.gapX;
      const ch = sh.h + sh.gapY;
      const svg = d3.create('svg').attr('class', 'pills').attr('viewBox', `0 0 ${cols * cw - sh.gapX} ${5 * ch - sh.gapY}`).attr('role', 'img')
        .attr('aria-label', `${fill(COPY.findings.pills_caption, { drug: p.drug })}: ${['only', 'plus', 'missing'].map((k, i) => `${counts[i]} ${LABEL[k]}`).join(', ')}`);
      const nodes = svg.selectAll('g').data(data).join('g').attr('class', (d) => `pill f-${d.k}`)
        .attr('transform', (d, i) => `translate(${Math.floor(i / 5) * cw + sh.w / 2},${(i % 5) * ch + sh.h / 2})`);
      const inner = nodes.append('g').attr('class', 'pill-in');
      sh.body(inner);
      inner.append('path').attr('class', 'score').attr('d', sh.score);
      const light = (test) => nodes.classed('is-off', (d) => (test ? !test(d) : false));
      hover(nodes, (ev, d) => {
        showTip(ev, d.s || LABEL[d.k], [], `${data.filter((o) => o.k === d.k && o.s === d.s).length} in 100`);
        light((o) => o.k === d.k && o.s === d.s);
      }, () => { light(null); hideTip(); });

      const key = mk('ul', 'legend');
      ['only', 'plus', 'missing'].forEach((k, i) => {
        const li = mk('li');
        li.append(swatch(k), mk('b', '', counts[i]), document.createTextNode(` ${LABEL[k]}`));
        li.addEventListener('pointerenter', () => light((d) => d.k === k));
        li.addEventListener('pointerleave', () => light(null));
        key.append(li);
      });
      const chips = mk('ul', 'chips');
      pool.forEach((s, i) => {
        if (!got[i]) return;
        const li = mk('li');
        li.append(mk('b', '', got[i]), document.createTextNode(` ${s.substance}`));
        li.addEventListener('pointerenter', () => light((d) => d.s === s.substance));
        li.addEventListener('pointerleave', () => light(null));
        chips.append(li);
      });
      box.append(mk('figcaption', '', fill(COPY.findings.pills_caption, { drug: p.drug })), svg.node(), key, chips);
      if (ms(1)) {
        inner.style('transform', 'scale(0)');
        once(box, () => inner.transition().duration(420).delay((d, i) => i * 7).ease(d3.easeBackOut).styleTween('transform', () => (t) => `scale(${t})`).on('end', function done() { this.style.transform = ''; }));
      }
      return box;
    }));
  });

  // ------------------------------------------------------------ findings: dots you can point at
  const sheet = (w, h, label) => {
    const canvas = mk('canvas'), ratio = fit(canvas, w, h), ctx = pen(canvas);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    ctx.scale(ratio, ratio);
    return { canvas, ctx };
  };
  // Each row's name and a small note: stacked beside the row, or on one line above it on a phone.
  const rowNames = (svg, rows, narrow, name, note) => {
    const text = svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'row-name').attr('dy', narrow ? 0 : '-0.1em').text(name);
    text.append('tspan').attr('class', 'row-note').attr('x', narrow ? null : 0).attr('dx', narrow ? 7 : null).attr('dy', narrow ? 0 : '1.25em').text(note);
    return text;
  };

  // ------------------------------------------------------------ findings: one record with a dot for each sample
  // Each drug has a slice as wide as its number of samples. The dots lie along the grooves, and the ones with fentanyl are
  // white, scattered through their slice, so the rest of the record stays dark. Pointing at a slice lights it up, and the dark
  // dots near the pointer with it.
  dash.draw('story_record', (el) => {
    const drugs = (get('site_story') || []).filter((r) => r.story === 'fentanyl');
    const W = el.clientWidth;
    if (!drugs.length || !W || el.__w === W) return;
    el.__w = W;
    const narrow = W < 600; // names go below the record instead of around it
    const R = narrow ? W / 2 : Math.min(278, (W - 200) / 2), size = Math.ceil(R * 2);
    const all = d3.sum(drugs, (d) => d.n), hole = 5; // grooves left open in the middle
    const grooves = Math.ceil(Math.sqrt(all / Math.PI + hole * hole)) + 1, pitch = R / (grooves + 0.4);
    // The first slice, by far the largest, is on the left, and the others follow clockwise on the right.
    let turn = Math.PI * (1 - drugs[0].n / all);
    const rnd = d3.randomLcg(0.29);
    const slices = drugs.map((d, i) => {
      const from = turn, to = from + (d.n / all) * 2 * Math.PI;
      turn = to;
      // As many dots on each groove as fit between the gaps on both sides, with the last few on the outermost ones.
      const rings = d3.range(hole, grooves).map((r) => ({ r, room: Math.max(0, (to - from) * r - 1.7) }));
      const fit = d.n / d3.sum(rings, (g) => g.room);
      rings.forEach((g) => { g.n = Math.floor(g.room * fit); });
      for (let k = rings.length - 1, left = d.n - d3.sum(rings, (g) => g.n); left > 0; k = k ? k - 1 : rings.length - 1) if (rings[k].room) { rings[k].n += 1; left -= 1; }
      const dots = rings.flatMap(({ r, n }) => d3.range(n).map((j) => { const at = from + 0.85 / r + ((j + 0.5) / n) * (to - from - 1.7 / r); return { at, x: R + Math.cos(at) * r * pitch, y: R + Math.sin(at) * r * pitch }; }));
      d3.shuffler(rnd)(d3.range(d.n)).slice(0, d.fentanyl_n).forEach((k) => { dots[k].hot = true; });
      return { ...d, i, from, to, dots, share: d.fentanyl_n / d.n };
    });

    const { canvas, ctx } = sheet(size, size, drugs.map((d) => fill(COPY.findings.records_label, { drug: brief(d.drug), n: num(d.fentanyl_n), total: num(d.n) })).join('. '));
    const ratio = canvas.width / size, [white, dull] = [css('--ink'), css('--none')];
    // Two pictures: the record at rest, and its dark dots as they look in a light.
    const picture = (fn) => { const c = mk('canvas'), g = pen(c); Object.assign(c, { width: canvas.width, height: canvas.height }); g.scale(ratio, ratio); fn(g); return c; };
    const dot = (g, { x, y }, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); };
    const rest = picture((g) => {
      slices.forEach((s) => {
        // The shine across a record, in a few steps so each can be painted in one go.
        const steps = d3.group(s.dots.filter((d) => !d.hot), (d) => Math.round(Math.abs(Math.cos(d.at + 0.95)) ** 14 * 6));
        g.fillStyle = dull;
        steps.forEach((ds, k) => { g.globalAlpha = 0.42 + k * 0.075; g.beginPath(); ds.forEach((d) => dot(g, d, pitch * 0.32)); g.fill(); });
        g.globalAlpha = 1; g.fillStyle = white; g.beginPath();
        // Where white is rare, each one is a little larger, so none is missed.
        s.dots.filter((d) => d.hot).forEach((d) => dot(g, d, s.share > 0.5 ? pitch * 0.39 : Math.max(1.25, pitch * 0.55)));
        g.fill();
      });
    });
    const lit = picture((g) => { g.fillStyle = css('--soft'); g.beginPath(); slices.forEach((s) => s.dots.forEach((d) => { if (!d.hot) dot(g, d, pitch * 0.36); })); g.fill(); });
    const glow = mk('canvas'), gg = pen(glow), reach = 58; // the patch of light around the pointer
    Object.assign(glow, { width: Math.ceil(reach * 2 * ratio), height: Math.ceil(reach * 2 * ratio) });
    const paint = (on = null, at = null) => {
      ctx.clearRect(0, 0, size, size);
      ctx.globalAlpha = on ? 0.3 : 1;
      ctx.drawImage(rest, 0, 0, size, size);
      ctx.globalAlpha = 1;
      if (!on) return;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(R, R); ctx.arc(R, R, R, on.from, on.to); ctx.closePath(); ctx.clip();
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(rest, 0, 0, size, size);
      ctx.restore();
      if (!at) return;
      const n = glow.width, fade = gg.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      [[0, 0.85], [0.45, 0.6], [1, 0]].forEach(([p, a]) => fade.addColorStop(p, `rgb(0 0 0 / ${a})`));
      gg.globalCompositeOperation = 'source-over'; gg.clearRect(0, 0, n, n);
      gg.drawImage(lit, -(at[0] - reach) * ratio, -(at[1] - reach) * ratio);
      gg.globalCompositeOperation = 'destination-in'; gg.fillStyle = fade; gg.fillRect(0, 0, n, n);
      ctx.drawImage(glow, at[0] - reach, at[1] - reach, reach * 2, reach * 2);
    };
    paint();

    // The names, as buttons, so they can be reached with a keyboard and tapped.
    const names = slices.map((s) => {
      const b = mk('button', 'slice');
      b.type = 'button';
      b.append(mk('b', '', brief(s.drug)), mk('span', '', fill(COPY.findings.count_of, { n: num(s.fentanyl_n), total: num(s.n) })));
      return b;
    });
    const light = (s, at) => { paint(s, at); names.forEach((b, i) => { b.classList.toggle('is-on', slices[i] === s); b.classList.toggle('is-off', Boolean(s) && slices[i] !== s); }); };
    const details = (ev, s) => showTip(ev, brief(s.drug), [[COPY.trend.tab_fentanyl, `${s.share < 0.01 ? (s.share * 100).toFixed(1) : Math.round(s.share * 100)}%`]], many(s.n));
    const rest_again = () => { light(null); hideTip(); };
    hover(d3.select(canvas), (ev) => {
      const at = d3.pointer(ev, canvas), far = Math.hypot(at[0] - R, at[1] - R);
      if (far > R + 4 || far < hole * pitch * 0.6) { rest_again(); return false; }
      const a = Math.atan2(at[1] - R, at[0] - R), s = slices.find((v) => [a, a + 2 * Math.PI].some((q) => q >= v.from && q < v.to));
      if (!s) { rest_again(); return false; }
      details(ev, s);
      light(s, at);
      return true;
    }, rest_again);
    names.forEach((b, i) => {
      hover(d3.select(b), (ev) => { details(ev, slices[i]); light(slices[i]); return true; }, rest_again);
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) light(slices[i]); });
      b.addEventListener('blur', () => light(null));
    });

    const disc = mk('div', 'disc');
    Object.assign(disc.style, { width: `${size}px`, height: `${size}px` });
    disc.append(canvas);
    el.className = `record${narrow ? ' is-narrow' : ''}`;
    el.replaceChildren(disc, ...(narrow ? [mk('div', 'slices')] : names));
    if (narrow) el.lastChild.append(...names);
    else {
      // Beside the edge of the record, at the middle of the slice. The largest is named at the top left, where there is room.
      const left = Math.max(0, Math.min(W - size - 118, 74));
      disc.style.marginLeft = `${left}px`;
      const h = names[0].offsetHeight, mid = slices.map((s, i) => R + Math.sin(i ? (s.from + s.to) / 2 : Math.PI * 1.27) * R);
      // Two on the right that are too close share the push apart.
      d3.range(9).forEach(() => d3.range(2, mid.length).forEach((i) => { const push = Math.max(0, mid[i - 1] + h + 9 - mid[i]) / 2; mid[i - 1] -= push; mid[i] += push; }));
      names.forEach((b, i) => {
        const near = Math.min(Math.abs(mid[i] - h / 2 - R), Math.abs(mid[i] + h / 2 - R)), rim = Math.sqrt(Math.max(0, R * R - near * near));
        b.style.top = `${mid[i] - h / 2}px`;
        b.style.left = `${left + R + (i ? rim + 13 : -rim - 13 - b.offsetWidth)}px`;
      });
    }

    if (el.__played || !ms(1)) return;
    canvas.style.opacity = 0;
    once(el, () => {
      el.__played = true;
      const sharp = canvas.style.imageRendering;
      Object.assign(canvas.style, { opacity: '', imageRendering: '' }); // smooth while it spins, sharp once it stops
      canvas.animate([{ transform: 'rotate(-420deg)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 2200, fill: 'backwards', easing: 'cubic-bezier(0.12, 0.7, 0.2, 1)' })
        .onfinish = () => { canvas.style.imageRendering = sharp; };
    }, 0.2);
  });

  // ------------------------------------------------------------ findings: a drum machine, a column for each sample
  // Slide the playhead across to play it: the pads in a column flash as it passes, and every column with the same mix stays lit.
  dash.draw('story_pads', (el) => {
    const t = (get('site_story') || []).find((r) => r.story === 'tusi');
    const W = el.clientWidth;
    if (!t || !W || el.__w === W) return;
    el.__w = W;
    const narrow = W < 560; // names go above the rows
    const left = narrow ? 0 : 112;
    const step = (W - left) / t.n;
    // The samples come as the number that had each mix.
    const samples = t.mixes.flatMap((m) => d3.range(m.n).map(() => ({ ...m, has: [...m.mix].map((v) => v === '1') })));
    const nameOf = (d) => t.found.filter((f, i) => d.has[i]).map((f) => f.substance).join(', ') || COPY.findings.pads_none;
    const pad = { w: step * 0.72, h: narrow ? 26 : 46 };
    const top = (i) => i * (pad.h + (narrow ? 30 : 11)) + (narrow ? 22 : 0);
    const foot = top(t.found.length - 1) + pad.h, height = foot + 26;
    const promised = (s) => ['2C-B', 'Cocaine'].includes(s);
    const svg = d3.create('svg').attr('class', 'svg').attr('width', W).attr('height', height).attr('role', 'group')
      .attr('aria-label', `${COPY.findings.pads_label} ` + t.found.map((f) => `${f.substance}: ${fill(COPY.findings.count_of, { n: f.n, total: t.n })}`).join(', '));
    const names = rowNames(svg, t.found, narrow, (f) => f.substance, (f) => fill(COPY.findings.count_of, { n: f.n, total: t.n }))
      .attr('y', (f, i) => (narrow ? top(i) - 8 : top(i) + pad.h / 2));
    const cols = svg.append('g').selectAll('g').data(samples).join('g').attr('class', 'beat').attr('transform', (d, i) => `translate(${left + i * step},0)`);
    t.found.forEach((f, i) => {
      const box = (sel, cls) => sel.append('rect').attr('class', cls).attr('y', top(i)).attr('width', pad.w).attr('height', pad.h).attr('rx', Math.min(2, pad.w / 3));
      box(cols, 'pad');
      box(cols.filter((d) => d.has[i]), `pad-lit f-${promised(f.substance) ? 'only' : 'missing'}`);
    });
    const node = cols.nodes();

    // The playhead, the same one as on the lines.
    const head = svg.append('g').attr('class', 'playhead').attr('tabindex', 0).attr('role', 'slider')
      .attr('aria-label', COPY.findings.tusi.title).attr('aria-valuemin', 1).attr('aria-valuemax', t.n);
    head.append('line').attr('y1', narrow ? 6 : -6).attr('y2', foot + 12);
    head.append('rect').attr('class', 'grip').attr('x', -9).attr('y', foot + 5).attr('width', 18).attr('height', 18).attr('rx', 9);
    let at = -1;
    const flash = (i) => { if (ms(1)) node[i].querySelectorAll('.pad-lit').forEach((r) => r.animate([{ fill: '#fff' }, { fill: getComputedStyle(r).fill }], { duration: 480, easing: 'ease-out' })); };
    const moveTo = (px) => {
      const x = Math.max(left, Math.min(W - 1, px)), i = Math.min(t.n - 1, Math.floor((x - left) / step)), was = at;
      head.attr('transform', `translate(${x},0)`);
      el.__at = (x - left) / (W - left);
      if (i === was) return samples[i];
      at = i;
      // However fast it moves, no column in between is skipped.
      if (was >= 0) d3.range(Math.min(i, was), Math.max(i, was) + 1).filter((k) => k !== was).forEach(flash); else flash(i);
      head.attr('aria-valuenow', i + 1).attr('aria-valuetext', `${nameOf(samples[i])}, ${many(samples[i].n)}`);
      return samples[i];
    };
    const light = (d) => cols.classed('is-off', (o) => Boolean(d) && o.mix !== d.mix);
    const away = () => { light(null); hideTip(); };
    const play = (ev) => {
      svg.interrupt('intro');
      const d = moveTo(d3.pointer(ev, svg.node())[0]);
      showTip(ev, nameOf(d), [], many(d.n));
      light(d);
      return true;
    };
    names.raise(); // in front of the playhead
    const touch = (fn) => (ev) => { if (ev.pointerType === 'touch') fn(ev); };
    svg.append('rect').attr('class', 'hit').attr('width', W).attr('height', height).call(hover, play, away)
      .on('pointermove.touch', touch(play)).on('pointerup.touch', touch((ev) => pinTip(ev, away))); // a finger can play it too
    head.on('keydown', (ev) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[ev.key];
      const to = ev.key === 'Home' ? 0 : ev.key === 'End' ? t.n - 1 : by ? Math.max(0, Math.min(t.n - 1, at + by)) : null;
      if (to == null) return;
      ev.preventDefault();
      svg.interrupt('intro');
      const d = moveTo(left + (to + 0.36) * step), box = head.node().getBoundingClientRect();
      light(d);
      showTip({ clientX: box.left + box.width / 2, clientY: box.top + 30 }, nameOf(d), [], many(d.n));
    }).on('blur', away);
    el.replaceChildren(svg.node());

    if (el.__played || !ms(1)) { moveTo(left + (el.__at ?? 0) * (W - left)); return; }
    // The first time, it plays by itself, once.
    svg.selectAll('.pad-lit').style('opacity', 0);
    moveTo(left);
    once(el, () => {
      el.__played = true;
      const show = (i) => d3.selectAll(node.slice(0, i + 1)).selectAll('.pad-lit').style('opacity', null);
      svg.transition('intro').duration(3400).ease(d3.easeLinear)
        .tween('play', () => (p) => { moveTo(left + p * (W - left)); show(at); })
        .on('end interrupt', () => show(t.n));
    });
  });

  // ------------------------------------------------------------ navigation
  const links = new Map([...document.querySelectorAll('.nav-links a')].map((a) => [a.hash.slice(1), a]));
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    links.forEach((l, id) => { if (id === e.target.id) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['top', ...links.keys()].forEach((id) => spy.observe(document.getElementById(id)));
  UI.onResize(SIZED);
})();

/* How strong was it? The DEA's labs measure how pure the drugs are that its agents seize. That is a different source from
   the samples on the rest of the page, so it has its own section and its own color. Each drug gets a square of pads: a
   column for each year and a row for each ten points of purity. A pad is as bright as the share of that year's exhibits
   that were that pure, and the pad of the middle exhibit is outlined. */
(() => {
  const { COPY, num, fill, rich, mk, ms, get, showTip, hideTip, hover, once, table } = UI;
  const C = COPY.strength;
  const band = (i) => (i === 0 ? C.low : i === 9 ? C.high : fill(C.band, { from: i * 10, to: i * 10 + 10 }));
  const pct = (v) => (v > 0 && v < 0.005 ? C.under_one : `${Math.round(v * 100)}%`);
  const ends = (d) => [d.shown[0], d.shown[d.shown.length - 1]];

  dash.draw('strength_text', (el) => {
    const drugs = get('strength');
    if (!drugs) return;
    const of = (name) => drugs.find((d) => d.drug === name);
    const span = (name, key) => { const [a, b] = ends(of(name)); return { [`${key}_first`]: band(a.typical), [`${key}_first_year`]: a.year, [`${key}_last`]: band(b.typical), [`${key}_last_year`]: b.year }; };
    rich(el, C.body, { ...span('Cocaine', 'cocaine'), ...span('Heroin', 'heroin'), fentanyl_low_pct: Math.round(of('Fentanyl').low_pct), meth_high_pct: Math.round(of('Meth').high_pct) });
  });

  dash.draw('strength_meters', (el) => {
    const drugs = get('strength');
    const W = el.clientWidth;
    if (!drugs || !W || el.__w === W) return;
    el.__w = W;
    const span = d3.extent(drugs.flatMap((d) => d.shown), (y) => y.year), years = d3.range(span[0], span[1] + 1);
    const boxes = drugs.map((d) => {
      const box = mk('figure', 'meter'), cap = mk('figcaption'), [first, last] = ends(d);
      cap.append(mk('b', '', d.drug), mk('span', '', fill(C.typical, { band: band(last.typical), year: last.year })));
      box.append(cap);
      box.__label = fill(C.label, { drug: d.drug, first: band(first.typical), first_year: first.year, last: band(last.typical), last_year: last.year });
      return box;
    });
    el.replaceChildren(...boxes);

    const lit = [];
    drugs.forEach((d, at) => {
      const w = boxes[at].clientWidth, left = 36, step = (w - left) / years.length, gap = Math.max(2, Math.round(step * 0.14)), size = step - gap, tall = step * 10;
      const svg = d3.create('svg').attr('class', 'svg').attr('width', w).attr('height', tall + 22).attr('role', 'img').attr('aria-label', boxes[at].__label);
      const marks = svg.append('g').attr('class', 'grid');
      [0, 50, 100].forEach((v) => marks.append('text').attr('x', left - 9).attr('y', tall - (v / 10) * step - gap / 2).attr('dy', v === 100 ? '0.72em' : v ? '0.32em' : 0).attr('text-anchor', 'end').text(`${v}%`));
      [years[0], years[years.length - 1]].forEach((year, i) => marks.append('text').attr('x', i ? w - gap : left).attr('y', tall + 16).attr('text-anchor', i ? 'end' : 'start').text(year));
      const cells = years.flatMap((year, col) => {
        const y = d.years.find((o) => o.year === year && o.shown);
        return d3.range(10).map((row) => ({ d, year, y, col, row, share: y ? y.shares[row] : 0, typical: Boolean(y) && y.typical === row }));
      });
      const pad = (sel, cls) => sel.append('rect').attr('class', cls).attr('x', (c) => left + c.col * step).attr('y', (c) => (9 - c.row) * step).attr('width', size).attr('height', size).attr('rx', Math.min(3, size / 4));
      const g = svg.append('g').selectAll('g').data(cells).join('g').attr('class', (c) => `cell${c.y ? '' : ' is-empty'}${c.typical ? ' is-typical' : ''}`);
      pad(g, 'pad');
      // Brightness follows the square root of the share, so a few percent still show.
      g.filter((c) => c.share >= 0.005).each((c) => { c.glow = 0.1 + 0.9 * Math.sqrt(c.share); });
      lit.push(...pad(g.filter((c) => c.glow), 'pad-seized').nodes());
      pad(g.filter((c) => c.typical), 'pad-typical');
      // A larger square to point at, since the pads are small on a phone.
      const hits = svg.append('g').selectAll('rect').data(cells).join('rect').attr('class', 'hit').attr('x', (c) => left + c.col * step - gap / 2).attr('y', (c) => (9 - c.row) * step - gap / 2).attr('width', step).attr('height', step);
      const clear = () => { g.classed('is-at', false); hideTip(); };
      hover(hits, (ev, c) => {
        g.classed('is-at', (o) => o === c);
        if (!c.y) showTip(ev, `${d.drug}, ${c.year}`, [], C.too_few);
        else showTip(ev, `${d.drug}, ${c.year}`, [[fill(C.tip_share, { band: band(c.row) }), pct(c.share)], [C.tip_typical, band(c.y.typical)]], fill(C.exhibits, { n: num(c.y.n) }));
        return true;
      }, clear);
      boxes[at].append(svg.node());
    });

    const shine = d3.selectAll(lit);
    if (el.__played || !ms(1)) shine.style('opacity', (c) => c.glow);
    else { // the first time, the years light up from left to right
      shine.style('opacity', 0);
      once(el, () => { el.__played = true; shine.transition().delay((c) => c.col * 55 + c.row * 6).duration(320).style('opacity', (c) => c.glow); }, 0.3);
    }

    table('strength', [
      { h: C.cols.drug, v: (r) => r.drug }, { h: C.cols.year, v: (r) => String(r.year) }, { h: C.cols.n, v: (r) => num(r.n), r: true },
      { h: C.cols.typical, v: (r) => band(r.typical), r: true }, { h: C.cols.low, v: (r) => pct(r.shares[0]), r: true }, { h: C.cols.high, v: (r) => pct(r.shares[9]), r: true },
    ], drugs.flatMap((d) => d.shown.map((y) => ({ drug: d.drug, ...y }))));
  });

  UI.onResize(['strength_meters']);
})();

/* The explorer: the menus, and the two charts they work on. */
(() => {
  const { COPY, CATS, KEYS, LABEL, brief, full, num, pct, pct1, many, inText, fill, mk, swatch, ms, css, fit, pen, params, toggle, get, ready, message, showTip, hideTip, hover, closest, sourceName, shares, tabs, table, roll } = UI;
  const CLAIMED = ['only', 'plus', 'missing'];
  const EMPTY = COPY.messages.empty;
  // A substance is counted by drug and nothing else (see counts.js), so while one is picked the other choices are off.
  const alone = () => params().substance;

  // ------------------------------------------------------------ filters
  const setOptions = (sel, items, value) => {
    sel.replaceChildren(...items.map((it) => {
      if (!it.items) return new Option(it.text, it.value);
      const g = document.createElement('optgroup');
      g.label = it.group;
      g.append(...it.items.map((o) => new Option(o.text, o.value)));
      return g;
    }));
    sel.value = String(value || '');
    sel.classList.toggle('is-set', Boolean(value));
    sel.disabled = Boolean(alone()) && sel.dataset.draw !== 'f_substance';
  };
  dash.draw('f_category', (sel) => {
    setOptions(sel, [{ text: COPY.filters.drug_any, value: '' }, ...CATS.map((c) => ({ text: full(c), value: c }))], params().category);
    sel.onchange = () => dash.setParams({ category: sel.value });
  });
  dash.draw('f_substance', (sel) => {
    const names = (get('substance_list') || []).map((d) => d.substance).sort((a, b) => a.localeCompare(b));
    setOptions(sel, [{ text: COPY.filters.substance_any, value: '' }, ...names.map((s) => ({ text: s, value: s }))], params().substance);
    sel.onchange = () => dash.setParams({ substance: sel.value });
  });
  dash.draw('f_region', (sel) => {
    setOptions(sel, [{ text: COPY.filters.region_any, value: '' }, ...(get('regions') || []).map((r) => ({ text: r, value: r }))], params().region);
    sel.onchange = () => dash.setParams({ region: sel.value, place: '' });
  });
  dash.draw('f_place', (sel) => {
    const rows = (get('place_list') || []).slice().sort((a, b) => a.place_name.localeCompare(b.place_name));
    const groups = (get('regions') || []).map((r) => ({ group: r, items: rows.filter((d) => d.region === r).map((d) => ({ text: d.place_name, value: d.place })) }));
    setOptions(sel, [{ text: COPY.filters.place_any, value: '' }, ...groups], params().place);
    sel.onchange = () => dash.setParams({ place: sel.value, region: '' });
  });
  dash.draw('f_year', (sel) => {
    const from = sel.dataset.which === 'from';
    const p = params();
    const years = (get('years') || []).map((d) => ({ text: String(d.year), value: String(d.year) }));
    setOptions(sel, [{ text: from ? COPY.filters.year_from_label : COPY.filters.year_to_label, value: '' }, ...years], from ? p.year_from : p.year_to);
    sel.onchange = () => {
      const v = sel.value ? Number(sel.value) : '';
      const other = Number(from ? p.year_to : p.year_from);
      if (v && other && (from ? v > other : v < other)) dash.setParams({ year_from: v, year_to: v });
      else dash.setParams(from ? { year_from: v } : { year_to: v });
    };
  });
  dash.draw('f_source', (sel) => {
    setOptions(sel, [{ text: COPY.filters.source_any, value: '' }, ...(get('sources') || []).map((d) => ({ text: sourceName(d.source), value: d.source }))], params().source);
    sel.onchange = () => dash.setParams({ source: sel.value });
  });
  dash.draw('f_clear', (b) => {
    b.hidden = !Object.values(params()).some(Boolean);
    b.onclick = () => dash.resetParams();
  });
  dash.draw('f_status', (el) => {
    const h = get('headline');
    if (!h) return;
    const [all, now] = h;
    el.textContent = all.total === now.total ? fill(COPY.filters.status_all, { total: num(all.total) }) : fill(COPY.filters.status, { shown: num(now.total), total: num(all.total) });
  });

  // ------------------------------------------------------------ the dot field: one dot per result
  const dotsTab = tabs('dots', 'drug', () => dash.draw('dots'));
  let lit = null; // outcome picked out by the figures above the dots

  dash.draw('dots_note', (el) => { el.textContent = alone() ? fill(COPY.dots.note_contains, { substance: inText(alone()) }) : COPY.dots.note; });

  dash.draw('stats', (el) => {
    const h = get('headline');
    if (!h) return;
    const d = h[1];
    if (!el.__cells) {
      const cell = (key, label) => {
        const box = mk(key === 'fentanyl' ? 'div' : 'button', 'stat');
        const v = mk('b');
        const n = mk('small');
        const l = mk('span', '', label);
        if (key !== 'fentanyl') {
          box.type = 'button';
          l.prepend(swatch(key));
          const light = (k) => { lit = k; dash.draw('dots'); };
          box.addEventListener('pointerenter', () => { if (el.__held !== key) light(key); });
          box.addEventListener('pointerleave', () => light(el.__held || null));
          box.addEventListener('click', () => {
            el.__held = el.__held === key ? null : key;
            el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === box && el.__held === key)));
            light(el.__held);
          });
          box.setAttribute('aria-pressed', 'false');
        }
        box.append(l, v, n);
        el.append(box);
        return { v, n };
      };
      el.replaceChildren();
      el.__cells = Object.fromEntries(CLAIMED.map((k) => [k, cell(k, LABEL[k])]));
      // The gray dots: nothing to compare them with, so a count and no share.
      const box = mk('div', 'stat stat-none');
      const l = mk('span', '', COPY.dots.no_match);
      l.prepend(swatch('none'));
      el.__none = mk('b');
      box.append(l, el.__none);
      el.append(box);
      el.__cells.fentanyl = cell('fentanyl', COPY.trend.tab_fentanyl);
    }
    roll(el.__none, d.total - d.claimed, num);
    Object.entries(el.__cells).forEach(([k, c]) => {
      roll(c.v, d[`${k}_pct`], (v) => (v == null ? '—' : `${v.toFixed(1)}%`));
      roll(c.n, d[`${k}_n`], num);
    });
  });

  // Where each visible dot goes. Groups are blocks of equal height whose width shows their size;
  // inside a block dots stack from the bottom by outcome, so the bands compare across blocks. Every dot fills the same
  // whole pixels of the screen (`ratio` per CSS pixel), so all of them look equally sharp.
  const roomFor = (name) => d3.sum(name, (c) => (/[A-Z]/.test(c) ? 10 : 7)); // about how wide a name is
  const groupName = (mode, key) => (mode === 'drug' ? brief(key) : String(key));
  function layoutDots(rows, mode, W, H, ratio) {
    const narrow = W < 640;
    const all = mode === 'drug' ? CATS : mode === 'year' ? d3.range(...(([a, b]) => [a, b + 1])(d3.extent(get('years'), (d) => d.year))) : get('regions');
    const by = d3.group(rows, (d) => d.key);
    const groups = all.map((key) => ({ key, rows: (by.get(key) || []).sort((a, b) => a.k - b.k || a.i - b.i) })).filter((g) => mode === 'year' || g.rows.length);
    const N = rows.length;
    const across = mode === 'year' || !narrow; // on a phone, blocks lie on their side
    const labelW = across ? 0 : 122;
    const w = across ? W : H; // the direction groups run in
    const h = across ? H : W - labelW;
    const top = 30;
    const snap = (v) => Math.round(v * ratio) / ratio;
    // The room for one dot is a whole number of pixels each way, and as large as a square of side p would be. It may be
    // up to `more` pixels taller than it is wide.
    const cell = (p, more = 1) => { const a = Math.max(1, Math.floor(p * ratio)); return [a / ratio, Math.min(a + more, Math.floor((p * ratio) ** 2 / a)) / ratio]; };
    let p, wide, tall, per;
    if (mode === 'year') {
      const band = w / groups.length;
      const max = d3.max(groups, (g) => g.rows.length);
      let cols;
      for (p = Math.min(16, band * 0.9); p > 0.6; p *= 0.985) {
        [wide, tall] = cell(p, 2);
        cols = Math.max(1, Math.floor((band * 0.88) / wide));
        if (Math.ceil(max / cols) * tall <= h) break;
      }
      groups.forEach((g, i) => { g.x = snap(i * band + (band - cols * wide) / 2); g.w = cols * wide; g.band = band; g.cols = cols; });
    } else {
      const gap = groups.length > 1 ? (across ? 14 : 16) : 0;
      const room = w - gap * (groups.length - 1);
      const even = Math.sqrt((room * h) / N); // dots of this size would fill the room exactly
      const high = h * Math.min(1, top / even);
      for (p = Math.min(top, even); p > 0.6; p *= 0.99) { // smaller until the names fit too, but the blocks stay as high
        [wide, tall] = cell(p);
        per = Math.max(1, Math.min(Math.floor(h / tall), Math.ceil(high / tall)));
        groups.forEach((g) => { g.cols = Math.ceil(g.rows.length / per); });
        groups.forEach((g) => { g.slot = Math.max(g.cols * wide, across ? roomFor(groupName(mode, g.key)) : 14); });
        if (d3.sum(groups, (g) => g.slot) <= room) break;
      }
      const spare = (room - d3.sum(groups, (g) => g.slot)) / groups.length;
      let x = 0;
      groups.forEach((g) => {
        g.x = snap(x); g.w = g.cols * wide; g.band = g.slot + spare; x += g.band + gap;
        // Blocks end level, so a band's height is its share of the group: if the last column cannot be filled, only the
        // lowest rows reach it. A group too small for one column is spread out a little instead.
        g.full = g.cols > 1 ? g.rows.length - per * (g.cols - 1) : Infinity;
        g.step = g.cols > 1 ? tall : Math.max(tall, Math.floor(tall * ratio * Math.min(1.5, per / g.rows.length)) / ratio);
      });
    }
    // A dot fills most of its room each way, in whole pixels unless the room is too small for that.
    const part = (v) => { const n = v * ratio; return (n < 3.5 ? n * 0.8 : Math.round(n * (p > 6 ? 0.84 : 0.8))) / ratio; };
    const [da, db] = [part(wide), part(tall)];
    const base = snap(across ? h : labelW);
    groups.forEach((g) => g.rows.forEach((d, j) => {
      const rest = g.full == null ? -1 : j - g.full * g.cols, short = rest >= 0; // past the rows that reach the last column
      const row = short ? g.full + Math.floor(rest / (g.cols - 1)) : Math.floor(j / g.cols);
      const a = g.x + (short ? rest % (g.cols - 1) : j % g.cols) * wide + da / 2;
      const b = row * (g.step || tall) + db / 2;
      d.x = across ? a : base + b;
      d.y = across ? base - b : a;
    }));
    return { groups, p, size: across ? da : db, shape: across ? db / da : da / db, across };
  }

  // The dots are made from the counts, one for each sample. They stay in the order of the groups, so dots of the same drug,
  // place and year (a "spot") are next to each other. Pointing at one lights up its spot.
  const makeDots = (groups) => {
    const size = (g) => d3.sum(KEYS, (key) => g[key]);
    const n = d3.sum(groups, size);
    const k = new Uint8Array(n), spot = new Uint16Array(n), spots = [], start = new Map();
    let i = 0;
    groups.forEach((g) => {
      const last = spots[spots.length - 1];
      if (!last || last.category !== g.category || last.place !== g.place || last.year !== g.year) spots.push(g);
      start.set(g, i);
      KEYS.forEach((key, at) => { for (let j = 0; j < g[key]; j += 1, i += 1) { k[i] = at; spot[i] = spots.length - 1; } });
    });
    return { n, k, spot, spots, of: (g) => d3.range(start.get(g), start.get(g) + size(g)) };
  };
  // Which dots show, and the block each belongs in.
  const pickDots = (st, filtered, mode) => {
    const block = { drug: 'category', year: 'year', region: 'region' }[mode];
    if (!alone()) return filtered.flatMap((g) => st.of(g).map((i) => ({ i, k: st.k[i], key: g[block] })));
    // With a substance picked, as many dots of each drug and result as there are samples with it.
    const left = new Map(filtered.map((g) => [g.category, KEYS.map((key) => g[key])]));
    return d3.range(st.n).filter((i) => { const n = left.get(st.spots[st.spot[i]].category); if (!n || !n[st.k[i]]) return false; n[st.k[i]] -= 1; return true; })
      .map((i) => ({ i, k: st.k[i], key: st.spots[st.spot[i]].category }));
  };

  dash.draw('dots', (el) => {
    const all = ready(el, 'groups');
    const filtered = ready(el, 'filtered');
    if (!all || !filtered) return;
    dotsTab.limit(alone() ? ['drug'] : null);
    const W = el.clientWidth;
    if (!W) return;
    const mode = dotsTab();
    const H = W < 640 ? 520 : 480;

    let st = el.__state;
    if (!st) {
      const canvas = mk('canvas');
      const axis = mk('div', 'dots-axis');
      const empty = mk('p', 'empty', EMPTY);
      el.replaceChildren(canvas, axis, empty);
      const dots = makeDots(all), { n } = dots;
      st = el.__state = { ...dots, canvas, axis, empty, ctx: pen(canvas), cur: new Float32Array(n * 3), from: new Float32Array(n * 3), to: new Float32Array(n * 3), hover: -1, first: true };
      const near = (ev) => {
        const at = d3.pointer(ev, canvas);
        const dot = (i) => (i == null || i < 0 ? null : { i, x: st.to[i * 3], y: st.to[i * 3 + 1] });
        const d = st.tree && closest(dot(st.tree.find(...at, Math.max(9, st.p))), dot(st.hover), at);
        return d ? d.i : null;
      };
      const mark = (i) => { if (i !== st.hover) { st.hover = i; st.paint(); } };
      const clear = () => { mark(-1); hideTip(); };
      hover(d3.select(canvas), (ev) => {
        const i = near(ev);
        if (i == null) { clear(); return false; }
        const s = st.spots[st.spot[i]], substance = alone();
        const t = tally(get('filtered').filter((g) => g.category === s.category && (substance || (g.place === s.place && g.year === s.year))));
        const title = substance ? fill(COPY.dots.spot_contains, { drug: brief(s.category), substance: inText(substance) }) : fill(COPY.dots.spot, { drug: brief(s.category), year: UI.yearName(s.year), place: s.place_name });
        showTip(ev, title, shares(t), many(t.total));
        mark(i);
        return true;
      }, clear);
    }

    // Full sharpness at rest. While the dots move, a phone uses fewer pixels, which nobody can see and keeps it quick.
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    if (st.W !== W || st.ratio !== ratio) Object.assign(st, { W, H, ratio, sig: '' });
    const colors = KEYS.map((k) => css(`--${k}`, el));
    const ringColor = css('--ink', el);

    st.paint = () => {
      const { ctx, cur, n, k, spot, shape } = st, scale = fit(st.canvas, W, H, st.moving ? 2 : 3);
      const square = st.moving ? 2.4 : 2.6 / ratio; // under this size a dot is too small, or too quick, to look round
      const litK = lit ? KEYS.indexOf(lit) : -1;
      const paintDots = (test) => {
        for (let c = 0; c < 4; c += 1) {
          ctx.fillStyle = colors[c];
          ctx.globalAlpha = litK >= 0 && litK !== c ? 0.16 : 1;
          ctx.beginPath();
          for (let i = 0; i < n; i += 1) {
            if (k[i] !== c || (test && !test(i))) continue;
            const s = cur[i * 3 + 2];
            if (s < 0.15) continue;
            const x = cur[i * 3];
            const y = cur[i * 3 + 1];
            const t = s * shape;
            if (s < square) ctx.rect(x - s / 2, y - t / 2, s, t);
            else { ctx.moveTo(x + s / 2, y); ctx.ellipse(x, y, s / 2, t / 2, 0, 0, 6.2832); }
          }
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      };
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (st.hover < 0 || !cur[st.hover * 3 + 2]) { st.still = null; paintDots(); return; }
      // While one spot is lit, the rest dim. The picture of them is kept, so moving along the dots stays quick.
      if (!st.still) {
        paintDots();
        st.still = mk('canvas');
        Object.assign(st.still, { width: st.canvas.width, height: st.canvas.height });
        pen(st.still).drawImage(st.canvas, 0, 0);
        ctx.clearRect(0, 0, W, H);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.34;
      ctx.drawImage(st.still, 0, 0);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const { category } = st.spots[spot[st.hover]];
      paintDots(alone() ? (i) => st.spots[spot[i]].category === category : (i) => spot[i] === spot[st.hover]);
      const i = st.hover * 3;
      ctx.beginPath();
      ctx.arc(cur[i], cur[i + 1], Math.max(6, cur[i + 2] / 2 + 3), 0, 6.2832);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    const sig = JSON.stringify([params(), mode, W, ratio]);
    if (st.sig === sig) { st.still = null; st.paint(); return; }
    st.sig = sig;
    const rows = pickDots(st, filtered, mode);
    st.empty.hidden = rows.length > 0;
    const { groups, p, size, shape, across } = rows.length ? layoutDots(rows, mode, W, H, ratio) : { groups: [], p: 1, size: 1, shape: 1, across: true };
    Object.assign(st, { p, shape, hover: -1, still: null });

    // Dots that no longer match shrink away where they are; new ones grow in place.
    st.from.set(st.cur);
    for (let i = 0; i < st.n; i += 1) { st.to[i * 3] = st.cur[i * 3]; st.to[i * 3 + 1] = st.cur[i * 3 + 1]; st.to[i * 3 + 2] = 0; }
    rows.forEach((d) => {
      const o = d.i * 3;
      st.to[o] = d.x; st.to[o + 1] = d.y; st.to[o + 2] = size;
      if (st.from[o + 2] === 0) { st.from[o] = d.x; st.from[o + 1] = st.first ? -20 - Math.random() * H : d.y; st.from[o + 2] = st.first ? size : 0; }
    });
    st.tree = null;
    if (st.timer) st.timer.stop();
    const total = st.first ? 1500 : 1000;
    const finish = () => {
      if (st.sig !== sig) return;
      if (st.timer) st.timer.stop();
      st.moving = false;
      st.cur.set(st.to);
      st.tree = d3.quadtree(rows.map((d) => d.i), (i) => st.to[i * 3], (i) => st.to[i * 3 + 1]);
      st.paint();
    };
    const run = () => {
      if (st.sig !== sig) return;
      if (!ms(1)) { finish(); return; }
      const ease = d3.easeCubicInOut;
      st.moving = true;
      st.timer = d3.timer((t) => {
        for (let i = 0; i < st.n; i += 1) {
          const o = i * 3;
          const u = ease(Math.max(0, Math.min(1, (t - (st.to[o] / W) * 350) / (total - 350))));
          st.cur[o] = st.from[o] + (st.to[o] - st.from[o]) * u;
          st.cur[o + 1] = st.from[o + 1] + (st.to[o + 1] - st.from[o + 1]) * u;
          st.cur[o + 2] = st.from[o + 2] + (st.to[o + 2] - st.from[o + 2]) * u;
        }
        st.paint();
        if (t >= total) finish();
      });
      setTimeout(finish, total + 400);
    };
    if (st.first) UI.once(el, () => { st.first = false; run(); }, 0.15); else run();

    // Group names double as filters.
    const p0 = params();
    const labelOf = (g) => groupName(mode, g.key);
    const nameOf = (g) => (mode === 'year' ? UI.yearName(g.key) : full(g.key)); // where there is room for all of it
    const every = mode === 'year' ? Math.ceil(34 / (W / Math.max(1, groups.length))) : 1; // years to name, back from the last
    st.axis.className = `dots-axis ${across ? 'is-across' : 'is-side'} is-${mode}`;
    st.axis.replaceChildren(...groups.map((g) => {
      const t = d3.rollup(g.rows, (v) => v.length, (d) => KEYS[d.k]);
      const sum = { only: 0, plus: 0, missing: 0, ...Object.fromEntries(t) };
      sum.claimed = sum.only + sum.plus + sum.missing;
      const b = mk('button');
      b.type = 'button';
      const show = mode !== 'year' || (groups[groups.length - 1].key - g.key) % every === 0;
      b.append(mk('span', '', show ? labelOf(g) : ''));
      if (mode !== 'year') b.append(mk('small', '', num(g.rows.length)));
      b.setAttribute('aria-label', `${nameOf(g)}: ${num(g.rows.length)}`);
      if (mode === 'year') Object.assign(b.style, { left: `${g.x + (g.w - g.band) / 2}px`, width: `${g.band}px` }); // right under its dots
      else if (across) Object.assign(b.style, { left: `${g.x}px`, width: `${Math.max(g.band, 38)}px` });
      else Object.assign(b.style, { top: `${g.x + g.w / 2}px` });
      const key = { drug: 'category', year: 'year_from', region: 'region' }[mode];
      const isOn = String(p0[key]) === String(g.key) && (mode !== 'year' || String(p0.year_to) === String(g.key));
      if (alone()) Object.assign(b, { tabIndex: -1, className: 'is-plain' });
      else b.setAttribute('aria-pressed', String(isOn));
      b.addEventListener('click', () => {
        hideTip();
        if (alone()) return;
        if (mode === 'year') dash.setParams(isOn ? { year_from: '', year_to: '' } : { year_from: g.key, year_to: g.key });
        else toggle(key, g.key, mode === 'region' ? { place: '' } : {});
      });
      b.addEventListener('pointermove', (ev) => showTip(ev, nameOf(g), shares(sum), many(g.rows.length)));
      b.addEventListener('pointerleave', hideTip);
      return b;
    }));

    table('dots', [
      { h: { drug: COPY.dots.group_drug, year: COPY.dots.group_year, region: COPY.dots.group_region }[mode], v: nameOf },
      { h: COPY.dots.samples, v: (g) => num(g.rows.length), r: true },
      ...CLAIMED.map((k) => ({ h: LABEL[k], v: (g) => { const c = d3.sum(g.rows, (d) => d.k < 3); return pct(d3.sum(g.rows, (d) => KEYS[d.k] === k), c); }, r: true })),
    ], groups.filter((g) => g.rows.length));
  });

  // The note over the lines. A picked substance has none, and a picked drug can have too few samples for one.
  dash.draw('trend_note', (el) => {
    const { category, region, place, source } = params(), rows = get('drug_years') || [];
    el.closest('section').querySelectorAll('.tabs, .chart, .table').forEach((part) => { part.hidden = Boolean(alone()); });
    const { note, note_states, note_places, note_contains, no_line } = COPY.trend;
    const text = [note];
    if (!place) text.push(region || source ? note_places : note_states);
    if (category && rows.length && !rows.some((d) => d.category === category)) text.push(fill(no_line, { drug: brief(category) }));
    el.textContent = alone() ? note_contains : text.join(' ');
  });

  // ------------------------------------------------------------ trend: one line per drug
  const trendTab = tabs('trend', 'only', () => dash.draw('trend'));
  dash.draw('trend', (el) => {
    const rows = ready(el, 'drug_years');
    if (!rows) return;
    const W = el.clientWidth;
    if (!W) return;
    const tab = trendTab();
    const lines = CATS.map((c) => ({ c, pts: rows.filter((d) => d.category === c) })).filter((l) => l.pts.length);
    if (!lines.length) { message(el, COPY.messages.too_few); return; }
    const H = 440;
    const m = { t: 14, r: 128, b: 30, l: 40 };
    const years = d3.extent(rows, (d) => d.year);
    if (years[0] === years[1]) years[0] -= 1;
    const x = d3.scaleLinear(years, [m.l + 6, W - m.r]);
    const y = d3.scaleLinear([0, 100], [H - m.b, m.t]);
    const p = params();
    let st = el.__state;
    const frame = `${W}|${years}`;
    if (!st || st.frame !== frame) {
      const svg = d3.create('svg').attr('width', W).attr('height', H + (years[1] === UI.unfinished() ? 15 : 0)).attr('class', 'svg trend');
      const grid = svg.append('g').attr('class', 'grid');
      [0, 25, 50, 75, 100].forEach((v) => {
        grid.append('line').attr('x1', m.l).attr('x2', W - m.r + 6).attr('y1', y(v)).attr('y2', y(v));
        grid.append('text').attr('x', m.l - 8).attr('y', y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(`${v}%`);
      });
      const every = Math.ceil((years[1] - years[0]) / Math.max(1, Math.floor((W - m.l - m.r) / 42)));
      svg.append('g').attr('class', 'ticks').selectAll('text').data(d3.range(years[1], years[0] - 1, -every)).join('text').attr('x', (d) => x(d)).attr('y', H - 8).attr('text-anchor', 'middle').text((d) => d)
        .filter((d) => d === UI.unfinished()).append('tspan').attr('x', (d) => x(d)).attr('dy', 15).text(` ${COPY.findings.so_far_tick}`);
      st = el.__state = { frame, svg, hit: svg.append('rect').attr('class', 'hit').attr('width', W).attr('height', H), g: svg.append('g') };
      el.replaceChildren(svg.node());
    }
    const col = { only: 'only', missing: 'missing', fentanyl: 'ink' }[tab];
    st.svg.attr('class', `svg trend t-${col}`);
    // Each line is two paths, so the stretch that leads into the unfinished year can be dotted (see story.js).
    const paths = (l) => {
      const d = d3.line((o) => x(o.year), (o) => y(o[tab]))(l.pts), end = l.pts[l.pts.length - 1];
      return l.pts.length > 1 && end.year === UI.unfinished() ? UI.lastStretch(d) : [d, `M${x(end.year)},${y(end[tab])}`];
    };
    const time = ms(700);
    // Names sit at the line ends, nudged apart, with a thin leader back to the line.
    const ends = lines.map((l) => ({ l, y: y(l.pts[l.pts.length - 1][tab]) })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { e.to = i ? Math.max(e.y, ends[i - 1].to + 17) : Math.max(m.t, e.y); });
    const over = ends[ends.length - 1].to - (H - m.b);
    if (over > 0) for (let i = ends.length - 1, cap = H - m.b; i >= 0; i -= 1, cap -= 17) ends[i].to = Math.min(ends[i].to, cap);
    const endOf = new Map(ends.map((e) => [e.l.c, e]));

    const g = st.g.selectAll('g.series').data(lines, (l) => l.c).join((e) => {
      const s = e.append('g').attr('class', 'series');
      ['line', 'line is-so-far'].forEach((cls, i) => s.append('path').attr('class', cls).attr('d', (l) => paths(l)[i]));
      s.append('path').attr('class', 'leader');
      s.append('text').attr('class', 'name').attr('dy', '0.34em').attr('y', (l) => endOf.get(l.c).to);
      return s;
    });
    g.classed('is-point', (l) => l.pts.length === 1); // one year makes no line, so its dot always shows
    ['.line', '.is-so-far'].forEach((sel, i) => g.select(sel).transition().duration(time).attr('d', (l) => paths(l)[i]));
    g.select('.leader').transition().duration(time).attr('d', (l) => { const e = endOf.get(l.c); const x0 = x(l.pts[l.pts.length - 1].year) + 6; return `M${x0},${e.y}L${W - m.r + 10},${e.to}H${W - m.r + 14}`; });
    g.select('.name').attr('x', W - m.r + 18).text((l) => `${brief(l.c)} ${Math.round(l.pts[l.pts.length - 1][tab])}%`).transition().duration(time).attr('y', (l) => endOf.get(l.c).to);
    g.selectAll('circle').data((l) => l.pts, (d) => d.year).join((e) => e.append('circle').attr('r', 4).attr('cx', (d) => x(d.year)).attr('cy', (d) => y(d[tab]))).transition().duration(time).attr('cx', (d) => x(d.year)).attr('cy', (d) => y(d[tab]));

    const picked = p.category && lines.some((l) => l.c === p.category) ? p.category : null;
    // At rest, the drug that moved most is picked out and the others stay readable.
    const lead = d3.greatest(lines.filter((l) => l.pts.length > 1), (l) => Math.abs(l.pts[l.pts.length - 1][tab] - l.pts[0][tab]));
    const light = (c) => { const on = c || picked; const up = on || (lead && lead.c); g.classed('is-on', (l) => l.c === up).classed('is-off', (l) => Boolean(on) && l.c !== on); g.filter((l) => l.c === up).raise(); };
    light(null);
    // Over the chart, the nearest point counts. Over the names beside it, the nearest name does, and gives its last point.
    const nearest = (ev) => {
      const [mx, my] = d3.pointer(ev, st.svg.node());
      if (mx > W - m.r + 14) { const { pts } = d3.least(ends, (e) => Math.abs(e.to - my)).l; return pts[pts.length - 1]; }
      return d3.least(rows, (d) => Math.hypot((x(d.year) - mx) * 0.8, y(d[tab]) - my));
    };
    const label = { only: LABEL.only, missing: LABEL.missing, fentanyl: COPY.trend.tab_fentanyl };
    st.svg.on('pointermove', (ev) => {
      const d = nearest(ev);
      light(d.category);
      g.selectAll('circle').classed('is-at', (o) => o === d);
      showTip(ev, `${brief(d.category)}, ${UI.yearName(d.year)}`, [[label[tab], pct1(d[tab])], [COPY.dots.samples, num(d.n)]]);
    }).on('pointerleave', () => { light(null); g.selectAll('circle').classed('is-at', false); hideTip(); })
      .on('click', (ev) => { hideTip(); toggle('category', nearest(ev).category); });
    table('trend', [
      { h: COPY.filters.drug_label, v: (d) => d.category }, { h: COPY.dots.group_year, v: (d) => UI.yearName(d.year) },
      { h: COPY.dots.samples, v: (d) => num(d.n), r: true }, ...['only', 'missing', 'fentanyl'].map((k) => ({ h: label[k], v: (d) => pct1(d[k]), r: true })),
    ], rows);
  });

  UI.onResize(['dots', 'trend']);
})();
