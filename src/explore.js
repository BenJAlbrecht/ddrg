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
