/* Samples per year: a bar for each year, stacked by result. Drag across the bars to pick a range of years. */
(() => {
  const { KEYS, num, ms, params, ready, showTip, hideTip, shares } = UI;

  dash.calc('timeline', {
    inputs: ['classified'],
    title: 'Outcomes by year',
    description: 'Samples published in each year by outcome. All filters apply except the years.',
    fn: (classified) => {
      const [min, max] = d3.extent(classified, (r) => r.year);
      const by = d3.group(classified.filter(passes(dash.params(), ['year_from', 'year_to'])), (r) => r.year);
      return d3.range(min, max + 1).map((year) => ({ year, ...tally(by.get(year) || []) }));
    },
  });

  dash.draw('timeline', (el) => {
    const rows = ready(el, 'timeline');
    if (!rows) return;
    const W = el.clientWidth;
    if (!W) return;
    const H = 96;
    const base = H - 20;
    const x = d3.scaleBand(rows.map((d) => d.year), [0, W]).padding(0.16);
    const y = d3.scaleLinear([0, d3.max(rows, (d) => d.total) || 1], [base, 6]);
    if (el.__w !== W) {
      el.__w = W;
      const svg = d3.create('svg').attr('width', W).attr('height', H).attr('class', 'svg');
      svg.append('g').attr('class', 'cols');
      const every = Math.ceil(36 / x.step());
      svg.append('g').attr('class', 'ticks').selectAll('text').data(rows.filter((d) => (d.year - rows[0].year) % every === 0)).join('text').attr('x', (d) => x(d.year) + x.bandwidth() / 2).attr('y', H - 5).attr('text-anchor', 'middle').text((d) => (every > 1 || x.step() > 34 ? d.year : `${d.year}`));
      const yearAt = (px) => rows[Math.max(0, Math.min(rows.length - 1, Math.floor(px / x.step())))].year;
      const brush = d3.brushX().extent([[0, 0], [W, base + 2]]).handleSize(10)
        .on('brush', (ev) => { if (ev.sourceEvent && ev.selection) svg.selectAll('.cols g').classed('is-off', (d) => x(d.year) + x.bandwidth() / 2 < ev.selection[0] || x(d.year) + x.bandwidth() / 2 > ev.selection[1]); })
        .on('end', (ev) => {
          if (!ev.sourceEvent) return;
          if (!ev.selection) { // a click without a drag picks one year, or clears
            const yr = yearAt(d3.pointer(ev.sourceEvent, svg.node())[0]);
            const p = params();
            const on = p.year_from || p.year_to;
            dash.setParams(on ? { year_from: '', year_to: '' } : { year_from: yr, year_to: yr });
            return;
          }
          const a = yearAt(ev.selection[0] + x.step() / 2 - 1);
          const b = Math.max(a, yearAt(ev.selection[1] - x.step() / 2));
          const whole = a === rows[0].year && b === rows[rows.length - 1].year;
          dash.setParams({ year_from: whole ? '' : a, year_to: whole ? '' : b });
          if (el.__sync) el.__sync();
        });
      const g = svg.append('g').attr('class', 'brush').call(brush);
      g.on('pointermove', (ev) => {
        if (ev.buttons) { hideTip(); return; }
        const d = el.__rows.find((r) => r.year === yearAt(d3.pointer(ev, svg.node())[0]));
        showTip(ev, String(d.year), shares(d), num(d.total));
      }).on('pointerleave', hideTip);
      el.__sync = () => {
        const p = params();
        const sel = p.year_from || p.year_to ? [x(Number(p.year_from) || rows[0].year) - 2, x(Number(p.year_to) || rows[rows.length - 1].year) + x.bandwidth() + 2] : null;
        g.call(brush.move, sel);
      };
      el.replaceChildren(svg.node());
    }
    el.__rows = rows;
    const p = params();
    const from = Number(p.year_from) || -Infinity;
    const to = Number(p.year_to) || Infinity;
    const cols = d3.select(el).select('.cols').selectAll('g').data(rows, (d) => d.year).join('g').attr('transform', (d) => `translate(${x(d.year)},0)`).classed('is-off', (d) => d.year < from || d.year > to);
    cols.selectAll('rect').data((d) => { let at = 0; return KEYS.map((k) => { const v = { k, y0: at, y1: at + d[k] }; at += d[k]; return v; }); }).join((e) => e.append('rect').attr('y', base).attr('height', 0))
      .attr('class', (d) => `f-${d.k}`).attr('width', x.bandwidth())
      .transition().duration(ms(600)).attr('y', (d) => y(d.y1)).attr('height', (d) => y(d.y0) - y(d.y1));
    el.__sync();
  });

  UI.onResize(['timeline']);
})();
