/* Results by state and country: a table with a row for each place. Click a heading to sort, or a place to filter the page. */
(() => {
  const { COPY, brief, num, pct1, mk, params, toggle, get } = UI;
  const CLAIMED = ['only', 'plus', 'missing'];
  const EMPTY = COPY.messages.empty;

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

  const sort = { key: 'samples', up: false };
  const sorted = (rows) => {
    const { key, up } = sort;
    const val = (d) => (typeof d[key] === 'string' ? d[key].trim().toLowerCase() || null : d[key]);
    return rows.map((d) => [val(d), d])
      .sort((a, b) => (a[0] === b[0] ? 0 : a[0] == null ? 1 : b[0] == null ? -1 : (a[0] < b[0] ? -1 : 1) * (up ? 1 : -1))).map((d) => d[1]);
  };
  // cols: [{key, h, r, sort, cell(d) -> text or node}]
  const drawTable = (el, cols, rows, onRow) => {
    if (!el.tHead) {
      const tr = mk('tr');
      cols.forEach((c) => {
        const th = mk('th', c.r ? 'r' : '');
        if (!c.sort) th.textContent = c.h;
        else {
          const b = mk('button', '', c.h);
          b.type = 'button';
          b.addEventListener('click', () => {
            Object.assign(sort, { key: c.key, up: sort.key === c.key ? !sort.up : c.sort === 'text' });
            dash.draw('places');
          });
          th.append(b);
        }
        tr.append(th);
      });
      const thead = mk('thead'); thead.append(tr);
      el.append(thead, mk('tbody'));
    }
    [...el.tHead.rows[0].cells].forEach((th, i) => { if (cols[i].sort) th.setAttribute('aria-sort', sort.key !== cols[i].key ? 'none' : sort.up ? 'ascending' : 'descending'); });
    const body = el.tBodies[0];
    if (!rows.length) { const tr = mk('tr'); const td = mk('td', 'empty', EMPTY); td.colSpan = cols.length; tr.append(td); body.replaceChildren(tr); return; }
    body.replaceChildren(...rows.map((d) => {
      const tr = mk('tr');
      cols.forEach((c) => { const td = mk('td', `${c.r ? 'r' : ''}${c.cls ? ` ${c.cls}` : ''}`); const v = c.cell(d); if (v instanceof Node) td.append(v); else td.textContent = v ?? ''; tr.append(td); });
      onRow(tr, d);
      return tr;
    }));
  };

  dash.draw('places', (el) => {
    const rows = get('by_place');
    if (!rows) return;
    const p = params();
    const C = COPY.places.cols;
    const pick = (d) => toggle('place', d.place, { region: '' });
    const bar = (d) => {
      const b = mk('span', 'mini');
      CLAIMED.forEach((k) => { if (d[`${k}_n`]) { const i = mk('i', `b-${k}`); i.style.flexGrow = d[`${k}_n`]; b.append(i); } });
      return b;
    };
    drawTable(el, [
      { key: 'place_name', h: C.place, sort: 'text', cell: (d) => { const b = mk('button', 'pick', d.place_name); b.type = 'button'; b.setAttribute('aria-pressed', String(p.place === d.place)); return b; } },
      { key: 'samples', h: C.samples, r: true, sort: 'num', cell: (d) => num(d.samples) },
      { key: 'top_category', h: C.top, sort: 'text', cell: (d) => brief(d.top_category) },
      { h: COPY.samples.cols.result, cls: 'bar', cell: bar },
      { key: 'only_pct', h: C.only, r: true, sort: 'num', cell: (d) => pct1(d.only_pct) },
      { key: 'missing_pct', h: C.missing, r: true, sort: 'num', cell: (d) => pct1(d.missing_pct) },
      { key: 'fentanyl_pct', h: C.fentanyl, r: true, sort: 'num', cell: (d) => pct1(d.fentanyl_pct) },
    ], sorted(rows.filter((d) => d.samples && (!p.region || d.region === p.region))), (tr, d) => {
      tr.className = `is-pick${p.place === d.place ? ' is-on' : ''}`;
      tr.addEventListener('click', () => pick(d));
    });
  });
})();
