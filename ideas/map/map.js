/* Where the samples came from: a globe with a circle for each place, split by result. Needs topojson-client and map.json. */
(() => {
  const { COPY, LABEL, brief, num, pct1, mk, swatch, ms, css, fit, pen, params, toggle, get, ready, message, showTip, hideTip, shares, tabs } = UI;
  const CLAIMED = ['only', 'plus', 'missing'];

  // Makes a mark clickable by mouse and keyboard.
  const pressable = (sel, onPress) => sel.attr('tabindex', 0).attr('role', 'button')
    .on('click', (ev, d) => onPress(d))
    .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onPress(d); } });

  // A circle split into the three results.
  const arc = d3.arc().innerRadius(0);
  const pie = d3.pie().sort(null).value((d) => d.v);
  const drawPie = (g, t, r) => {
    const parts = CLAIMED.map((k) => ({ k, v: t[k] })).filter((d) => d.v);
    g.selectAll('path.slice').data(parts.length ? pie(parts) : [{ data: { k: 'none' }, startAngle: 0, endAngle: 2 * Math.PI }]).join('path').attr('class', (d) => `slice f-${d.data.k}`).attr('d', (d) => arc({ ...d, outerRadius: r }));
  };

  dash.calc('by_place', {
    inputs: ['classified'],
    title: 'Samples by state or country',
    description: 'For each US state, country, Online and Unknown: samples, the category most often claimed, and the shares only as sold, not as sold and with fentanyl. All filters apply except region and place.',
    fn: (classified) => {
      const p = dash.params();
      const from = Number(p.year_from) || -Infinity;
      const to = Number(p.year_to) || Infinity;
      const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
      const by = new Map();
      classified.forEach((r) => {
        if (!by.has(r.place)) by.set(r.place, { place: r.place, place_name: r.place_name, region: r.region, rows: [] });
        if ((!p.source || r.source === p.source) && (!p.category || r.category === p.category) && (!p.substance || `; ${r.substances}; `.includes(`; ${p.substance}; `)) && r.year >= from && r.year <= to) by.get(r.place).rows.push(r);
      });
      return [...by.values()].map(({ rows, ...row }) => {
        const only = rows.filter((r) => r.outcome === 'Only what it was sold as').length;
        const missing = rows.filter((r) => r.outcome === 'Not what it was sold as').length;
        const claimed = rows.filter((r) => ['Only what it was sold as', 'It plus other substances', 'Not what it was sold as'].includes(r.outcome)).length;
        const cats = new Map();
        rows.filter((r) => r.category !== 'Not specified').forEach((r) => cats.set(r.category, (cats.get(r.category) || 0) + 1));
        const top = [...cats].sort((a, b) => b[1] - a[1])[0];
        return {
          ...row,
          samples: rows.length,
          top_category: top ? top[0] : '—',
          claimed,
          only_n: only,
          plus_n: claimed - only - missing,
          missing_n: missing,
          only_pct: pct(only, claimed),
          plus_pct: pct(claimed - only - missing, claimed),
          missing_pct: pct(missing, claimed),
          fentanyl_pct: pct(rows.filter((r) => r.has_fentanyl).length, rows.length),
        };
      }).sort((a, b) => b.samples - a.samples || a.place_name.localeCompare(b.place_name));
    },
  });

  const POINT = { // places with no outline on the small world map, or whose middle is a poor spot
    Scotland: [-4.2, 56.8], 'United Kingdom': [-1.6, 52.6], 'Hong Kong': [114.2, 22.3], Singapore: [103.8, 1.35], 'Cayman Islands': [-81.2, 19.3], France: [2.5, 46.6], Norway: [9, 61], Malaysia: [101.9, 4], 'Puerto Rico': [-66.4, 18.2], 'Czech Republic': [15.3, 49.8], Canada: [-100, 55], MI: [-84.7, 43.4], FL: [-81.6, 28.3], LA: [-92.4, 31], HI: [-156.5, 20.2], AK: [-152, 64.5], MD: [-76.8, 39.3], DC: [-77, 38.9], Russia: [60, 58], England: [-1.6, 52.6], Wales: [-3.8, 52.3],
  };
  const VIEWS = { us: { rotate: [96, -38.5], zoom: 2.7 }, europe: { rotate: [-9, -50], zoom: 4 }, world: { rotate: [55, -28], zoom: 1 } };
  const mapTab = tabs('map', 'us', (v) => { const el = document.querySelector('[data-draw="globe"]'); if (el.__fly) el.__fly(v); });
  let geo = null;
  const loadMap = (el) => {
    if (geo) return true;
    if (!loadMap.started) {
      loadMap.started = true;
      d3.json('assets/vendor/map.json').then((t) => {
        const countries = topojson.feature(t, t.objects.countries).features;
        const states = topojson.feature(t, t.objects.states).features;
        const spot = new Map([...countries, ...states].map((f) => [f.properties.name, d3.geoCentroid(f)]));
        geo = { countries: { type: 'FeatureCollection', features: countries }, borders: topojson.mesh(t, t.objects.states, (a, b) => a !== b), spot };
        dash.draw('globe');
      }).catch(() => message(el, COPY.messages.chart_error));
    }
    return false;
  };

  dash.draw('globe', (el) => {
    const rows = ready(el, 'by_place');
    if (!rows || !loadMap(el)) return;
    const W = el.clientWidth;
    if (!W) return;
    const H = Math.min(640, Math.max(380, W * 0.78));
    let st = el.__state;
    if (!st || st.W !== W) {
      const canvas = mk('canvas');
      const svg = d3.create('svg').attr('width', W).attr('height', H).attr('class', 'svg');
      const v = VIEWS[mapTab()];
      st = { W, canvas, svg, ctx: pen(canvas), rotate: st ? st.rotate : v.rotate, zoom: st ? st.zoom : v.zoom, g: svg.append('g') };
      el.__state = st;
      el.replaceChildren(canvas, svg.node());
      st.projection = d3.geoOrthographic().translate([W / 2, H / 2]).clipAngle(90).precision(0.4);
      svg.call(d3.drag().on('start', () => { hideTip(); svg.interrupt('fly'); }).on('drag', (ev) => {
        const k = 58 / (st.zoom * Math.min(W, H) * 0.47) * 1.0;
        st.rotate = [st.rotate[0] + ev.dx * k, Math.max(-85, Math.min(85, st.rotate[1] - ev.dy * k))];
        st.render(true);
      }).on('end', () => st.render()));
      el.__fly = (name) => {
        const to = VIEWS[name];
        const spin = d3.geoInterpolate([-st.rotate[0], -st.rotate[1]], [-to.rotate[0], -to.rotate[1]]);
        const zoom = d3.interpolateNumber(st.zoom, to.zoom);
        const far = d3.geoDistance([-st.rotate[0], -st.rotate[1]], [-to.rotate[0], -to.rotate[1]]);
        const set = (t) => { const c = spin(t); st.rotate = [-c[0], -c[1]]; st.zoom = zoom(t) * (1 - Math.min(0.55, far * 0.5) * Math.sin(Math.PI * t)); st.render(t < 1); };
        if (!ms(1)) { set(1); return; }
        svg.transition('fly').duration(1300).ease(d3.easeCubicInOut).tween('fly', () => set);
      };
    }
    const c = { sea: css('--paper', el), land: css('--land', el), edge: css('--land-edge', el), line: css('--line', el) };
    const p = params();
    const spots = rows.map((d) => ({ ...d, only: d.only_n, plus: d.plus_n, missing: d.missing_n, at: POINT[d.place] || POINT[d.place_name] || geo.spot.get(d.place_name) })).filter((d) => d.at && d.samples).sort((a, b) => b.samples - a.samples);
    const r = d3.scaleSqrt([0, d3.max(rows, (d) => d.samples) || 1], [2.5, W < 560 ? 30 : 46]);

    const mark = st.g.selectAll('g.spot').data(spots, (d) => d.place).join((e) => {
      const g = e.append('g').attr('class', 'spot');
      g.append('circle').attr('class', 'ring');
      g.append('g').attr('class', 'pie');
      g.append('text').attr('text-anchor', 'middle');
      return g;
    }).classed('is-picked', (d) => d.place === p.place).classed('is-off', (d) => (p.place && d.place !== p.place) || (p.region && d.region !== p.region)).order();
    mark.on('pointermove', (ev, d) => showTip(ev, d.place_name, [[COPY.dots.samples, num(d.samples)], ...shares(d), [COPY.map.top, brief(d.top_category)], [COPY.trend.tab_fentanyl, pct1(d.fentanyl_pct)]]))
      .on('pointerleave', hideTip);
    pressable(mark, (d) => { hideTip(); toggle('place', d.place, { region: '' }); }).attr('aria-label', (d) => `${d.place_name}: ${num(d.samples)}`).attr('aria-pressed', (d) => String(d.place === p.place));

    let drawnAt = 0;
    st.render = (moving) => { // sharpest once it stops
      const { ctx, projection } = st, ratio = fit(st.canvas, W, H, moving ? 2 : 3);
      projection.scale(Math.min(W, H) * 0.47 * st.zoom).rotate(st.rotate);
      const path = d3.geoPath(projection, ctx);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const shape = (g, fill, stroke, width) => { ctx.beginPath(); path(g); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); } };
      shape({ type: 'Sphere' }, c.sea, c.line, 1);
      shape(geo.countries, c.land, c.edge, 0.8);
      if (st.zoom > 0.9) shape(geo.borders, null, c.edge, 0.8);
      const center = [-st.rotate[0], -st.rotate[1]];
      const k = Math.max(0.45, Math.min(1, 0.32 + st.zoom * 0.29));
      const resize = Math.abs(k - drawnAt) > 0.004;
      drawnAt = k;
      const names = []; // a name shows only where it would not cover another name or circle
      mark.each(function each(d) {
        const g = d3.select(this);
        d.__on = null;
        const seen = d3.geoDistance(d.at, center) < 1.5;
        const [x, y] = projection(d.at) || [0, 0];
        const inside = seen && x > -40 && x < W + 40 && y > -40 && y < H + 40;
        g.attr('display', inside ? null : 'none');
        if (!inside) return;
        g.attr('transform', `translate(${x},${y})`);
        const size = r(d.samples) * k;
        d.__on = { x, y, size };
        if (!resize && g.select('.slice').size()) return;
        g.select('.ring').attr('r', size + 1.5);
        drawPie(g.select('.pie'), d, size);
        g.select('text').attr('y', size + 13).text(d.place_name);
      });
      mark.select('text').attr('display', (d) => {
        if (!d.__on || d.__on.size < 5) return 'none';
        const { x, y, size } = d.__on;
        const box = { l: x - d.place_name.length * 3.4 - 2, r: x + d.place_name.length * 3.4 + 2, t: y + size + 2, b: y + size + 17 };
        const hit = names.some((n) => box.l < n.r && box.r > n.l && box.t < n.b && box.b > n.t)
          || spots.some((o) => o !== d && o.__on && o.__on.x + o.__on.size > box.l && o.__on.x - o.__on.size < box.r && o.__on.y + o.__on.size > box.t && o.__on.y - o.__on.size < box.b);
        if (hit) return 'none';
        names.push(box);
        return null;
      });
    };
    st.render();
  });

  dash.draw('offmap', (el) => {
    const rows = get('by_place');
    if (!rows) return;
    const off = rows.filter((d) => ['Online', 'Unknown'].includes(d.place) && d.samples);
    el.replaceChildren(...(off.length ? [mk('p', 'note', COPY.map.offmap)] : []), ...off.map((d) => {
      const b = mk('button', 'chip');
      b.type = 'button';
      b.append(document.createTextNode(d.place_name), mk('b', '', num(d.samples)));
      b.setAttribute('aria-pressed', String(params().place === d.place));
      b.addEventListener('click', () => toggle('place', d.place, { region: '' }));
      return b;
    }));
  });

  document.querySelectorAll('[data-legend="outcomes"]').forEach((ul) => CLAIMED.forEach((k) => { const li = mk('li'); li.append(swatch(k), document.createTextNode(LABEL[k])); ul.append(li); }));
  UI.onResize(['globe']);
})();
