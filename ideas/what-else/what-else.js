/* What else was in the samples? Bands run from what samples were sold as to what else was in them. Needs d3-sankey. */
(() => {
  const { COPY, CATS, brief, num, ms, params, toggle, ready, message, showTip, hideTip, tabs, table } = UI;
  const nothing = (s) => (s === 'None Detected' ? COPY.samples.nothing : s);
  const EMPTY = COPY.messages.empty;

  // Makes a mark clickable by mouse and keyboard.
  const pressable = (sel, onPress) => sel.attr('tabindex', 0).attr('role', 'button')
    .on('click', (ev, d) => onPress(d))
    .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onPress(d); } });

  dash.calc('flows', {
    inputs: ['filtered'],
    title: 'From what it was sold as to what was found',
    description: 'For matching samples without the claimed drug (instead) and with it plus others (added): how often each substance other than the claimed drug turned up, by drug group. A sample with several substances counts once for each.',
    fn: (filtered) => {
      const out = [];
      [['missing', 'instead'], ['plus', 'added']].forEach(([key, tab]) => {
        const counts = new d3.InternMap([], JSON.stringify);
        filtered.filter((r) => outcomeKey(r.outcome) === key).forEach((r) => r.extras.forEach((s) => {
          const k = [r.category, s];
          counts.set(k, (counts.get(k) || 0) + 1);
        }));
        counts.forEach((n, [category, substance]) => out.push({ tab, category, substance, n }));
      });
      return out;
    },
  });

  const flowTab = tabs('flow', 'instead', () => dash.draw('flow'));
  dash.draw('flow', (el) => {
    const data = ready(el, 'flows');
    if (!data) return;
    const W = el.clientWidth;
    if (!W) return;
    const tab = flowTab();
    const rows = data.filter((d) => d.tab === tab);
    if (!rows.length) { message(el, EMPTY); return; }
    const narrow = W < 560;
    const H = narrow ? 560 : 600;
    const top = d3.rollups(rows, (v) => d3.sum(v, (d) => d.n), (d) => d.substance).sort((a, b) => b[1] - a[1] || d3.ascending(a[0], b[0])).slice(0, narrow ? 12 : 14).map((d) => d[0]);
    const REST = COPY.flow.node_other;
    const merged = d3.rollups(rows, (v) => d3.sum(v, (d) => d.n), (d) => d.category, (d) => (top.includes(d.substance) ? d.substance : REST));
    const cats = CATS.filter((c) => merged.some(([k]) => k === c));
    const subs = [...top, ...(rows.some((d) => !top.includes(d.substance)) ? [REST] : [])];
    const pad = { l: narrow ? 82 : 116, r: narrow ? 138 : 178 };
    const graph = d3.sankey().nodeId((d) => d.id).nodeWidth(12).nodePadding(narrow ? 9 : 12).nodeSort((a, b) => a.order - b.order).extent([[pad.l, 8], [W - pad.r, H - 8]])({
      nodes: [...cats.map((c, i) => ({ id: `c:${c}`, name: c, side: 0, order: i })), ...subs.map((s, i) => ({ id: `s:${s}`, name: s, side: 1, order: i }))],
      links: merged.flatMap(([c, m]) => m.map(([s, n]) => ({ source: `c:${c}`, target: `s:${s}`, value: n }))),
    });
    let st = el.__state;
    if (!st || st.W !== W) {
      const svg = d3.create('svg').attr('width', W).attr('height', H).attr('class', 'svg flow');
      st = el.__state = { W, svg, links: svg.append('g'), nodes: svg.append('g') };
      el.replaceChildren(svg.node());
    }
    const p = params();
    const time = ms(700);
    const key = tab === 'instead' ? 'missing' : 'plus';
    const link = st.links.selectAll('path').data(graph.links, (d) => `${d.source.id}|${d.target.id}`).join(
      (e) => e.append('path').attr('d', d3.sankeyLinkHorizontal()).attr('stroke-width', 0),
      (u) => u,
      (e) => e.transition().duration(time / 2).attr('stroke-width', 0).remove(),
    ).attr('class', `flow-link s-${key}`);
    link.transition().duration(time).attr('d', d3.sankeyLinkHorizontal()).attr('stroke-width', (d) => Math.max(1, d.width));
    const light = (test) => { link.classed('is-on', (l) => (test ? test(l) : false)).classed('is-off', (l) => (test ? !test(l) : false)); };
    link.on('pointermove', (ev, d) => { light((l) => l === d); showTip(ev, `${COPY.samples.cols.sold_as}: ${d.source.name}`, [[nothing(d.target.name), num(d.value)]]); })
      .on('pointerleave', () => { light(null); hideTip(); });

    const node = st.nodes.selectAll('g').data(graph.nodes, (d) => d.id).join((e) => {
      const g = e.append('g');
      g.append('rect').attr('class', 'flow-pad');
      g.append('rect').attr('class', 'flow-node').attr('width', 12).attr('y', (d) => d.y0).attr('height', (d) => d.y1 - d.y0);
      const t = g.append('text');
      t.append('tspan').attr('class', 'flow-name');
      t.append('tspan').attr('class', 'flow-n').attr('dx', 6);
      return g;
    });
    const isOn = (d) => (d.side ? p.substance === d.name : p.category === d.name);
    node.classed('is-picked', isOn).attr('transform', (d) => `translate(${d.x0},0)`);
    node.select('.flow-node').transition().duration(time).attr('y', (d) => d.y0).attr('height', (d) => Math.max(1.5, d.y1 - d.y0));
    node.select('.flow-pad').attr('x', (d) => (d.side ? 0 : -pad.l)).attr('width', (d) => (d.side ? pad.r : pad.l + 12)).attr('y', (d) => (d.y0 + d.y1) / 2 - Math.max(11, (d.y1 - d.y0) / 2)).attr('height', (d) => Math.max(22, d.y1 - d.y0));
    node.select('text').attr('x', (d) => (d.side ? 20 : -8)).attr('text-anchor', (d) => (d.side ? 'start' : 'end')).attr('dy', '0.34em').transition().duration(time).attr('y', (d) => (d.y0 + d.y1) / 2);
    const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);
    node.select('.flow-name').text((d) => (d.side ? clip(nothing(d.name), narrow ? 15 : 24) : brief(d.name)));
    node.select('.flow-n').text((d) => (narrow && !d.side ? '' : num(d.value)));
    node.on('pointermove', (ev, d) => {
      light((l) => l.source === d || l.target === d);
      const ls = (d.side ? d.targetLinks.map((l) => [brief(l.source.name), l.value]) : d.sourceLinks.map((l) => [nothing(l.target.name), l.value])).sort((a, b) => b[1] - a[1]).slice(0, 6);
      showTip(ev, d.side ? nothing(d.name) : `${COPY.samples.cols.sold_as}: ${d.name}`, ls.map(([a, b]) => [a, num(b)]));
    }).on('pointerleave', () => { light(null); hideTip(); });
    const can = node.filter((d) => d.name !== REST);
    pressable(can, (d) => { hideTip(); toggle(d.side ? 'substance' : 'category', d.name); }).attr('aria-label', (d) => `${nothing(d.name)}: ${num(d.value)}`).attr('aria-pressed', (d) => String(isOn(d)));
    can.on('focus', (ev, d) => light((l) => l.source === d || l.target === d)).on('blur', () => light(null));

    table('flow', [
      { h: COPY.samples.cols.sold_as, v: (d) => d.category }, { h: COPY.samples.cols.found, v: (d) => nothing(d.substance) }, { h: COPY.dots.samples, v: (d) => num(d.n), r: true },
    ], rows.slice().sort((a, b) => b.n - a.n).slice(0, 100));
  });

  UI.onResize(['flow']);
})();
