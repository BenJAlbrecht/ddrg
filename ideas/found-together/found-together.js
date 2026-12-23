/* Which substances turn up together? A bubble for each substance, with lines between those found in the same sample. */
(() => {
  const { COPY, num, pct, mk, swatch, ms, params, toggle, ready, message, showTip, hideTip, table } = UI;
  const CLAIMED = ['only', 'plus', 'missing'];
  const EMPTY = COPY.messages.empty;

  // Makes a mark clickable by mouse and keyboard.
  const pressable = (sel, onPress) => sel.attr('tabindex', 0).attr('role', 'button')
    .on('click', (ev, d) => onPress(d))
    .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onPress(d); } });

  // Waits until the chart is within a screen of view, since finding a place for every bubble takes a moment.
  const near = (el, name) => {
    if (!el.__near && !el.__waits) {
      el.__waits = new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); el.__near = true; dash.draw(name); } }, { rootMargin: '100% 0px' });
      el.__waits.observe(el);
    }
    return Boolean(el.__near);
  };

  // A circle split into the three results.
  const arc = d3.arc().innerRadius(0);
  const pie = d3.pie().sort(null).value((d) => d.v);
  const drawPie = (g, t, r) => {
    const parts = CLAIMED.map((k) => ({ k, v: t[k] })).filter((d) => d.v);
    g.selectAll('path.slice').data(parts.length ? pie(parts) : [{ data: { k: 'none' }, startAngle: 0, endAngle: 2 * Math.PI }]).join('path').attr('class', (d) => `slice f-${d.data.k}`).attr('d', (d) => arc({ ...d, outerRadius: r }));
  };

  dash.calc('pairs', {
    inputs: ['filtered'],
    title: 'Substances found together',
    description: 'The 40 substances in the most matching samples, how each related to the claim, and how many samples held each pair.',
    fn: (filtered) => {
      const nodes = new Map();
      const sets = filtered.map((r) => [r, [...new Set(r.substances.split('; ').filter((s) => s && !NOT_NAMED.test(s)))]]);
      sets.forEach(([r, subs]) => {
        const key = outcomeKey(r.outcome);
        subs.forEach((s) => {
          if (!nodes.has(s)) nodes.set(s, { substance: s, n: 0, only: 0, plus: 0, missing: 0 });
          const d = nodes.get(s);
          d.n += 1;
          // Was it the drug claimed, an extra beside it, or there in its place?
          if (key !== 'none') d[r.extras.includes(s) ? key : 'only'] += 1;
        });
      });
      const top = [...nodes.values()].sort((a, b) => b.n - a.n || d3.ascending(a.substance, b.substance)).slice(0, 40);
      const keep = new Set(top.map((d) => d.substance));
      const links = new d3.InternMap([], JSON.stringify);
      sets.forEach(([, subs]) => {
        const s = subs.filter((x) => keep.has(x)).sort();
        for (let i = 0; i < s.length; i += 1) for (let j = i + 1; j < s.length; j += 1) links.set([s[i], s[j]], (links.get([s[i], s[j]]) || 0) + 1);
      });
      return [{ total: filtered.length, nodes: top, links: [...links].map(([[a, b], n]) => ({ a, b, n })).sort((x, y) => y.n - x.n) }];
    },
  });

  dash.draw('network', (el) => {
    const data = ready(el, 'pairs');
    if (!data) return;
    const W = el.clientWidth;
    if (!W) return;
    const { nodes: all, links: every, total } = data[0];
    if (all.length < 2) { message(el, EMPTY); return; }
    if (!near(el, 'network')) return;
    const narrow = W < 560;
    const H = narrow ? 520 : 600;
    const count = narrow ? 15 : 32;
    const max = all[0].n;
    const r = d3.scaleSqrt([0, max], [3, narrow ? 34 : 50]);
    let st = el.__state;
    if (!st || st.W !== W) {
      const svg = d3.create('svg').attr('width', W).attr('height', H).attr('class', 'svg network');
      st = el.__state = { W, svg, links: svg.append('g'), nodes: svg.append('g'), at: new Map() };
      el.replaceChildren(svg.node());
    }
    if (st.sim) st.sim.stop();
    const nodes = all.slice(0, count).map((d) => ({ ...d, r: r(d.n), ...(st.at.get(d.substance) || {}) }));
    const by = new Map(nodes.map((d) => [d.substance, d]));
    // Keep each substance's strongest few ties, so the picture shows company rather than a hairball.
    const kept = new Set();
    const ties = every.filter((l) => by.has(l.a) && by.has(l.b));
    nodes.forEach((d) => ties.filter((l) => l.a === d.substance || l.b === d.substance).slice(0, 3).forEach((l) => { if (l.n >= Math.max(2, d.n * 0.04)) kept.add(l); }));
    const links = [...kept].map((l) => ({ source: l.a, target: l.b, n: l.n, tie: l.n / Math.min(by.get(l.a).n, by.get(l.b).n) }));
    const wide = d3.scaleSqrt([0, d3.max(links, (l) => l.n) || 1], [0.75, 12]);

    st.sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id((d) => d.substance).distance((l) => l.source.r + l.target.r + 24).strength((l) => 0.12 + 0.5 * l.tie))
      .force('charge', d3.forceManyBody().strength((d) => -60 - d.r * 7))
      .force('x', d3.forceX(W / 2).strength(narrow ? 0.08 : 0.035)).force('y', d3.forceY(H / 2).strength(narrow ? 0.05 : 0.11))
      .force('collide', d3.forceCollide((d) => Math.max(d.r + 12, Math.min(narrow ? 48 : 56, d.substance.length * 3.5 + 6))).iterations(4))
      .stop();
    const hold = () => nodes.forEach((d) => { const s = Math.max(d.r, d.substance.length * 3.4) + 2; d.x = Math.max(s, Math.min(W - s, d.x)); d.y = Math.max(d.r + 4, Math.min(H - d.r - 20, d.y)); });
    for (let i = 0; i < 320; i += 1) { st.sim.tick(); hold(); }
    nodes.forEach((d) => st.at.set(d.substance, { x: d.x, y: d.y }));

    const p = params();
    const time = ms(800);
    const ends = (s) => s.attr('x1', (l) => l.source.x).attr('y1', (l) => l.source.y).attr('x2', (l) => l.target.x).attr('y2', (l) => l.target.y);
    const link = st.links.selectAll('line').data(links, (l) => `${l.source.substance}|${l.target.substance}`).join((e) => ends(e.append('line').attr('opacity', 0)), (u) => u, (e) => e.remove()).attr('class', 'tie').attr('stroke-width', (l) => wide(l.n));
    const node = st.nodes.selectAll('g.sub').data(nodes, (d) => d.substance).join(
      (e) => {
        const g = e.append('g').attr('class', 'sub').attr('transform', (d) => `translate(${d.x},${d.y}) scale(${time ? 0.01 : 1})`);
        g.append('circle').attr('class', 'ring');
        g.append('g').attr('class', 'pie');
        g.append('text').attr('text-anchor', 'middle');
        return g;
      },
      (u) => u,
      (e) => e.transition().duration(time / 2).attr('transform', (d) => `translate(${d.x},${d.y}) scale(0.01)`).remove(),
    );
    node.classed('is-picked', (d) => d.substance === p.substance);
    node.select('.ring').attr('r', (d) => d.r + 3);
    node.each(function each(d) { drawPie(d3.select(this).select('.pie'), d, d.r); });
    node.select('text').attr('y', (d) => d.r + 14).text((d) => d.substance);
    const settle = (sel, t) => sel.transition().duration(t);
    settle(node, time).attr('transform', (d) => `translate(${d.x},${d.y}) scale(1)`);
    ends(settle(link, time)).attr('opacity', 1);

    const touching = (d) => new Map(ties.filter((l) => l.a === d.substance || l.b === d.substance).map((l) => [l.a === d.substance ? l.b : l.a, l.n]));
    const light = (d) => {
      const near = d ? touching(d) : null;
      node.classed('is-off', (o) => Boolean(d) && o !== d && !near.has(o.substance));
      link.classed('is-on', (l) => Boolean(d) && (l.source === d || l.target === d)).classed('is-off', (l) => Boolean(d) && l.source !== d && l.target !== d);
    };
    node.on('pointermove', (ev, d) => {
      if (st.dragging) return;
      light(d);
      const best = [...touching(d)].sort((a, b) => b[1] - a[1]).slice(0, 4);
      showTip(ev, d.substance, [[COPY.dots.samples, `${num(d.n)} (${pct(d.n, total)})`], ...best.map(([s, n]) => [`+ ${s}`, num(n)])]);
    }).on('pointerleave', () => { if (!st.dragging) { light(null); hideTip(); } }).on('focus', (ev, d) => light(d)).on('blur', () => light(null));
    pressable(node, (d) => { hideTip(); toggle('substance', d.substance); }).attr('aria-label', (d) => `${d.substance}: ${num(d.n)}`).attr('aria-pressed', (d) => String(d.substance === p.substance));
    st.sim.on('tick', () => { hold(); node.attr('transform', (d) => `translate(${d.x},${d.y})`); ends(link); });
    node.call(d3.drag().clickDistance(5)
      .on('start', () => { st.dragging = true; hideTip(); })
      .on('drag', (ev, d) => { node.interrupt(); link.interrupt().attr('opacity', 1); if (!d.fx) st.sim.alphaTarget(0.25).restart(); d.fx = ev.x; d.fy = ev.y; })
      .on('end', (ev, d) => { st.dragging = false; st.sim.alphaTarget(0); d.fx = null; d.fy = null; light(null); }));

    table('network', [
      { h: COPY.samples.cols.found, v: (d) => d.substance }, { h: COPY.dots.samples, v: (d) => num(d.n), r: true },
      ...CLAIMED.map((k) => ({ h: COPY.network[`key_${k}`], v: (d) => pct(d[k], d.only + d.plus + d.missing), r: true })),
    ], all);
  });

  document.querySelectorAll('[data-legend="network"]').forEach((ul) => CLAIMED.forEach((k) => { const li = mk('li'); li.append(swatch(k), document.createTextNode(COPY.network[`key_${k}`])); ul.append(li); }));
  UI.onResize(['network']);
})();
