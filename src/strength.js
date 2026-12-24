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
