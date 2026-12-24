/* What the menus ask for, worked out from data/counts.json. That file has no samples in it, only groups of them: the ones sold
   as the same kind of drug, from one state, one year and one source, with how many had each result. */
const RESULTS = ['only', 'plus', 'missing', 'none'];
const share = (a, b) => (b ? (a / b) * 100 : null); // rounded once, where it is shown
// Adds groups up.
const tally = (groups) => {
  const t = { only: 0, plus: 0, missing: 0, none: 0, fentanyl: 0 };
  groups.forEach((g) => Object.keys(t).forEach((k) => { t[k] += g[k] || 0; }));
  t.claimed = t.only + t.plus + t.missing;
  t.total = t.claimed + t.none;
  return t;
};
// One filter test; `skip` names the filters a chart sets itself and so should not apply to it.
const passes = (p, skip = []) => {
  const on = (k) => p[k] && !skip.includes(k);
  const from = on('year_from') ? Number(p.year_from) : -Infinity;
  const to = on('year_to') ? Number(p.year_to) : Infinity;
  return (g) => ['source', 'region', 'place', 'category'].every((k) => !on(k) || g[k] === p[k]) && g.year >= from && g.year <= to;
};

// An old link may ask for something the menus don't have, such as a place the site doesn't count. It opens without that.
// "Contains" works by itself. What was in a sample is only counted by what it was sold as, never by place, source or year, so
// it can't be told what was in any one of them.
dash.rule((p) => {
  const { status, data: c } = dash.data('counts');
  if (status !== 'ok') return p;
  const offered = {
    category: c.drugs, substance: c.substances.map((s) => s.name), region: c.regions, place: c.places.map(([place]) => place), source: c.sources,
    year_from: c.groups.year, year_to: c.groups.year,
  };
  const known = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k in offered && offered[k].includes(v) ? v : '']));
  return known.substance ? { substance: known.substance } : known;
});

dash.calc('groups', {
  inputs: ['counts'],
  title: 'Samples by drug, place, year and source',
  description: 'How many samples had each result, and how many contained fentanyl.',
  fn: ({ drugs, places, sources, groups: c }) => c.year.map((year, i) => {
    const [place, place_name, region] = places[c.place[i]];
    const g = { category: drugs[c.drug[i]], place, place_name, region, source: sources[c.source[i]], year, fentanyl: c.fentanyl[i] };
    RESULTS.forEach((k) => { g[k] = c[k][i]; });
    return g;
  }),
});

// The substance picked under "Contains", if there is one.
const picked = (counts) => { const { substance } = dash.params(); return substance ? counts.substances.find((s) => s.name === substance) : null; };

dash.calc('filtered', {
  inputs: ['counts', 'groups'],
  title: 'Groups matching the menus',
  description: 'The groups left after every menu. With a substance picked: how many samples with it were sold as each kind of drug, and their results.',
  fn: (counts, groups) => {
    const s = picked(counts);
    if (!s) return groups.filter(passes(dash.params()));
    return s.drugs.map(([drug, ...n]) => ({ category: counts.drugs[drug], ...Object.fromEntries(RESULTS.map((k, i) => [k, n[i]])) }));
  },
});

dash.calc('headline', {
  inputs: ['counts', 'groups', 'filtered'],
  title: 'Headline figures',
  description: 'Counts and shares for every sample (scope all) and for the samples that match the menus (scope filtered).',
  fn: (counts, groups, filtered) => {
    const summarize = (scope, t) => ({
      scope, total: t.total, claimed: t.claimed, fentanyl_n: t.fentanyl, fentanyl_pct: share(t.fentanyl, t.total),
      ...Object.fromEntries(['only', 'plus', 'missing'].flatMap((k) => [[`${k}_n`, t[k]], [`${k}_pct`, share(t[k], t.claimed)]])),
    });
    const s = picked(counts);
    return [summarize('all', tally(groups)), summarize('filtered', { ...tally(filtered), ...(s ? { fentanyl: s.fentanyl } : {}) })];
  },
});

dash.calc('drug_years', {
  inputs: ['counts', 'groups'],
  title: 'Outcomes by drug and year',
  description: 'For each drug group and year with at least 100 samples sold as a specific drug: the shares only as sold, not as sold and with fentanyl. Every menu applies except drug and years. There are none for a substance, which is never counted by year.',
  fn: (counts, groups) => {
    const p = dash.params();
    if (p.substance) return [];
    const line = (category, year, n, only, missing, fentanyl) => ({ category, year, n, only: share(only, n), missing: share(missing, n), fentanyl: share(fentanyl, n) });
    // Counted when the site was built: [drug, year, samples, exactly as sold, not as sold, with fentanyl].
    if (!(p.source || p.region || p.place)) return counts.trend.map(([drug, ...rest]) => line(counts.drugs[drug], ...rest));
    // "Other" is a handful of unrelated drugs, so a line for it would say nothing.
    const mine = groups.filter((g) => !['Other', 'Not specified'].includes(g.category)).filter(passes(p, ['category', 'year_from', 'year_to']));
    return d3.rollups(mine, tally, (g) => g.category, (g) => g.year)
      .flatMap(([category, years]) => years.filter(([, t]) => t.claimed >= counts.min_year).map(([year, t]) => line(category, year, t.claimed, t.only, t.missing, t.fentanyl)))
      .sort((a, b) => d3.ascending(a.category, b.category) || a.year - b.year);
  },
});

// What each menu offers.
dash.calc('substance_list', { inputs: ['counts'], title: 'Substances to filter by', description: 'The substances found in the most samples.', fn: (counts) => counts.substances.map((s) => ({ substance: s.name })) });
dash.calc('years', { inputs: ['groups'], title: 'Years with results', description: 'For the year menus.', fn: (groups) => [...new Set(groups.map((g) => g.year))].sort((a, b) => a - b).map((year) => ({ year })) });
dash.calc('sources', { inputs: ['counts'], title: 'Where the samples come from', description: 'For the source menu, the largest first.', fn: (counts) => counts.sources.map((source) => ({ source })) });
dash.calc('regions', { inputs: ['counts'], title: 'Regions', description: 'For the region menu, the lists of places and the dots.', fn: (counts) => counts.regions });
dash.calc('place_list', { inputs: ['counts'], title: 'Places to filter by', description: 'Every state with a result, and its region.', fn: (counts) => counts.places.map(([place, place_name, region]) => ({ place, place_name, region })) });

// Worked out when the site was built (see calcs.js): the 100 bars in the opening, and the findings.
dash.calc('plates', { inputs: ['counts'], title: 'Outcomes for the 100 bars in the opening', description: 'For all drugs and for each one. Ignores the menus.', fn: (counts) => counts.opening });
dash.calc('site_story', { inputs: ['counts'], title: 'Figures for the findings', description: 'Ignores the menus.', fn: (counts) => counts.findings });

// How pure the DEA's exhibits were. These are seizures, a different source from the samples, and are never added to them.
// For each drug and year: how many exhibits the labs measured, the share at each ten points of purity, weakest first, and the
// step the middle exhibit falls in. A year needs as many exhibits as a line over time does.
dash.calc('strength', {
  inputs: ['counts'],
  title: 'How pure the DEA\u2019s exhibits were',
  description: 'For cocaine, heroin, fentanyl and meth: the share of measured exhibits at each ten points of purity, by year.',
  fn: (counts) => counts.strength.drugs.map((drug, at) => {
    const years = counts.strength.rows.filter((r) => r[0] === at).map(([, year, ...steps]) => {
      const n = d3.sum(steps);
      let seen = 0;
      const typical = steps.findIndex((v) => { seen += v; return seen >= n / 2; });
      return { year, n, steps, shares: steps.map((v) => v / n), typical, shown: n >= counts.min_year };
    });
    const shown = years.filter((y) => y.shown), n = d3.sum(shown, (y) => y.n);
    return { drug, years, shown, n, low_pct: share(d3.sum(shown, (y) => y.steps[0]), n), high_pct: share(d3.sum(shown, (y) => y.steps[9]), n) };
  }),
});
