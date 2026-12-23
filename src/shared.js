/* Helpers used by every chart. */
window.UI = (() => {
  const COPY = window.COPY;
  const CATS = ['MDMA / ecstasy', 'Opioids', 'Psychedelics', 'Benzodiazepines / sedatives', 'Cocaine / crack', 'Stimulants', 'Ketamine / dissociatives', 'Other', 'Not specified'];
  const BRIEF = { 'Not specified': COPY.outcomes.no_claim, 'MDMA / ecstasy': 'MDMA', 'Benzodiazepines / sedatives': 'Sedatives', 'Cocaine / crack': 'Cocaine', 'Ketamine / dissociatives': 'Ketamine' };
  const brief = (c) => BRIEF[c] || c; // short name for charts
  const full = (c) => (c === 'Not specified' ? COPY.outcomes.no_claim : c);
  const REGIONS = ['Northeast', 'Midwest', 'South', 'West', 'Canada', 'Europe', 'Rest of world', 'Online', 'Unknown'];
  const regionName = (r) => (['Northeast', 'Midwest', 'South', 'West'].includes(r) ? `US ${r}` : r);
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

  return { COPY, CATS, REGIONS, KEYS, LABEL, brief, full, regionName, num, pct, pct1, many, inText, fill, rich, mk, swatch, ms, css, fit, pen, params, toggle, get, ready, message, showTip, hideTip, pinned, pinTip, unpin, hover, closest, sourceName, shares, tabs, table, onResize, hundred, roll, once };
})();
