/* The `dash` runtime: loads the counts, runs calcs, redraws charts, keeps filters in the URL. */
(function () {
  'use strict';
  const CONFIG = __CONFIG__;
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
