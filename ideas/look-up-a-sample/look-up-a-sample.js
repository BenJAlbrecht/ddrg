/* Look up a sample: a search box and a table with every sample that matches the filters. Click a heading to sort.
   It needs `samples` (every row of the full data) and `classified`, which the page no longer gets. */
(() => {
  const { COPY, LABEL, num, fill, mk, swatch, params, get } = UI;
  const EMPTY = COPY.messages.empty;

  // Each source keeps the full result on its own site. `short` is its name where space is tight.
  const SITES = {
    'DrugsData.org': { short: 'DrugsData.org', page: (s) => `https://www.drugsdata.org/view.php?id=${encodeURIComponent(s.id)}` },
    // Its reports cover a month or two and give no days, so only the month is shown.
    'What The Cut': { short: 'What The Cut', page: () => 'https://whatthecut.org/', monthly: true },
    // Its table gives the month and no day. Numbers under 10,000 often lead to its "not found" page, so those open the table.
    StreetCheck: { short: 'StreetCheck', page: (s) => (s.id.length > 7 ? `https://streetcheck.org/r/${s.id.slice(3)}` : 'https://streetcheck.org/Public/Results'), monthly: true },
    'UNC Street Drug Analysis Lab': { short: 'UNC lab', page: (s) => `https://results.streetsafe.supply/sample/${encodeURIComponent(s.code)}` },
  };
  const when = (s) => (SITES[s.source].monthly ? s.date.replace(/ \d+,/, '') : s.date);
  const fullResult = (s, text) => Object.assign(mk('a', '', text), { href: SITES[s.source].page(s), target: '_blank', rel: 'noopener noreferrer' });
  const several = () => (get('sources') || []).length > 1; // no need to name the source when there is only one
  const nothing = (s) => (s === 'None Detected' ? COPY.samples.nothing : s);

  const sort = { key: 'date', up: false };
  const sorted = (rows) => {
    const { key, up } = sort;
    const number = (d) => Number(String(d.id).replace(/\D/g, '')) || 0; // ids from some sources have letters in them
    const val = (d) => (key === 'id' ? number(d) : key === 'date' ? Date.parse(d.date) || null : (d[key] || '').trim().toLowerCase() || null);
    return rows.map((d) => [val(d), number(d), d])
      .sort((a, b) => (a[0] === b[0] ? b[1] - a[1] : a[0] == null ? 1 : b[0] == null ? -1 : (a[0] < b[0] ? -1 : 1) * (up ? 1 : -1))).map((d) => d[2]);
  };
  // cols: [{key, h, sort, cell(d) -> text or node}]
  const drawTable = (el, cols, rows) => {
    if (!el.tHead) {
      const tr = mk('tr');
      cols.forEach((c) => {
        const th = mk('th');
        if (!c.sort) th.textContent = c.h;
        else {
          const b = mk('button', '', c.h);
          b.type = 'button';
          b.addEventListener('click', () => {
            Object.assign(sort, { key: c.key, up: sort.key === c.key ? !sort.up : c.sort === 'text' });
            dash.draw('samples');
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
      cols.forEach((c) => { const td = mk('td', c.cls); const v = c.cell(d); if (v instanceof Node) td.append(v); else td.textContent = v ?? ''; tr.append(td); });
      return tr;
    }));
  };

  const list = { q: '', limit: 200, sig: '' };
  dash.draw('samples', (el) => {
    const samples = get('samples');
    const filtered = get('filtered');
    if (!samples || !filtered) return;
    const sig = JSON.stringify([params(), list.q, sort]);
    if (sig !== list.sig) { list.sig = sig; list.limit = 200; }
    const keep = new Map(filtered.map((r) => [r.id, r.outcome]));
    const q = list.q.toLowerCase();
    const rows = sorted(samples.filter((r) => keep.has(r.id) && (!q || String(r.id).toLowerCase() === q || [r.sample_name, r.other_names, r.code, r.sold_as, r.substances, r.location, r.data_source, r.source].join(' ').toLowerCase().includes(q))));
    const link = (url, text) => {
      if (!/^https?:\/\//.test(url || '')) return '—';
      const a = mk('a', '', text);
      Object.assign(a, { href: url, target: '_blank', rel: 'noopener noreferrer' });
      return a;
    };
    const NAME = { 'Only what it was sold as': 'only', 'It plus other substances': 'plus', 'Not what it was sold as': 'missing' };
    const C = COPY.samples.cols;
    drawTable(el, [
      { key: 'id', h: C.id, sort: 'num', cls: 'nowrap', cell: (d) => fullResult(d, d.id) },
      { h: C.photo, cls: 'nowrap', cell: (d) => link(d.photo_large_url, COPY.samples.view_photo) },
      { key: 'sample_name', h: C.name, sort: 'text', cell: (d) => [d.sample_name, d.other_names].filter(Boolean).join(', ') },
      { key: 'sold_as', h: C.sold_as, sort: 'text', cell: (d) => d.sold_as || '—' },
      { h: C.result, cls: 'nowrap', cell: (d) => { const k = NAME[keep.get(d.id)]; const s = mk('span', k ? '' : 'muted', k ? LABEL[k] : keep.get(d.id) === 'Claim not checked' ? LABEL.not_checked : LABEL.no_claim); if (k) s.prepend(swatch(k)); return s; } },
      { h: C.found, cls: 'found', cell: (d) => { const a = (d.amounts || '').split(';').map((x) => x.trim()); return (d.substances || '').split(';').map((x) => x.trim()).map((x, i) => (x ? (a[i] ? `${nothing(x)}: ${a[i]}` : nothing(x)) : '')).filter(Boolean).join('; '); } },
      { key: 'date', h: C.date, sort: 'num', cls: 'nowrap', cell: when },
      { key: 'location', h: C.location, sort: 'text', cell: (d) => d.location },
      { h: C.lab, cell: (d) => d.data_source },
      ...(several() ? [{ key: 'source', h: C.source, sort: 'text', cls: 'nowrap', cell: (d) => SITES[d.source].short }] : []),
    ], rows.slice(0, list.limit));
    document.querySelector('[data-draw="sample_count"]').textContent = rows.length ? fill(COPY.samples.count, { shown: num(Math.min(rows.length, list.limit)), matching: num(rows.length) }) : '';
    document.getElementById('more').hidden = rows.length <= list.limit;
  });
  let typing = 0;
  document.getElementById('q').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => { list.q = e.target.value.trim(); dash.draw('samples'); }, 150); });
  document.getElementById('more').addEventListener('click', () => { list.limit += 200; dash.draw('samples'); });
})();
