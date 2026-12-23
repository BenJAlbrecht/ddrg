/* Turns the full data into the counts the page gets. build_site.py runs this: node src/make-counts.js <data file>

   calcs.js does the counting. This keeps only what the page needs and prints it as JSON. The most it says about one sample
   is its drug group, result, state, year, source and whether it had fentanyl in it. What else was in a sample can't be
   worked out from it. A substance is only counted by drug group and result, because counts by state, source or year would
   give away what was in some single samples. The menu also leaves out a substance that could be guessed: see `tells`. The
   findings have a few more numbers, each about at least 100 samples, and the mixes found in pink cocaine, which don't say
   where or when. */
const fs = require('fs');
const path = require('path');
const d3 = require('../assets/vendor/d3.min.js');

// Stands in for the page's `dash`, so calcs.js can run here.
const NO_FILTERS = { region: '', place: '', category: '', substance: '', year_from: '', year_to: '', source: '' };
const calcs = {};
let params = NO_FILTERS;
const dash = { calc: (id, spec) => { calcs[id] = spec; }, params: () => params };
const { COPIED, MIN_YEAR, US_REGIONS, ONLINE, isReposted } = new Function('dash', 'd3', `${fs.readFileSync(path.join(__dirname, 'calcs.js'), 'utf8')}\nreturn { COPIED, MIN_YEAR, US_REGIONS, ONLINE, isReposted };`)(dash, d3);

const cells = (row) => { Object.keys(row).forEach((k) => { if (row[k] === '') row[k] = null; }); return row; };
const done = { samples: d3.csvParse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''), cells) };
const get = (id) => done[id] || (done[id] = calcs[id].fn(...calcs[id].inputs.map(get)));
// The same calculations with one filter set.
const FILTERED = ['filtered', 'headline'];
const withFilter = (filter, fn) => {
  params = { ...NO_FILTERS, ...filter };
  FILTERED.forEach((id) => { delete done[id]; });
  const out = fn();
  params = NO_FILTERS;
  FILTERED.forEach((id) => { delete done[id]; });
  return out;
};

// Numbers and dates for the words on the page ({total}, {unc_from} and so on), from the samples the site counts.
const facts = () => {
  const raw = new Map(done.samples.map((s) => [s.id, s])), day = d3.timeParse('%b %d, %Y'), month = d3.timeFormat('%B %Y'), num = d3.format(',');
  const rows = get('classified').map((r) => ({ ...r, day: day(raw.get(r.id).date), name: raw.get(r.id).sample_name }));
  const out = { total: num(rows.length), first_year: String(d3.min(rows, (r) => r.year)), last_year: String(d3.max(rows, (r) => r.year)) };
  [['drugsdata', 'DrugsData.org'], ['unc', 'UNC Street Drug Analysis Lab'], ['reno', 'What The Cut'], ['streetcheck', 'StreetCheck']].forEach(([key, source]) => {
    const own = rows.filter((r) => r.source === source), [first, last] = d3.extent(own, (r) => r.day);
    Object.assign(out, { [key]: num(own.length), [`${key}_from`]: month(first), [`${key}_to`]: month(last) });
  });
  // Reno's samples are dated by the last month of their report, but a report can start the month before: "Nov/Dec 2025 report".
  const [months, year] = d3.least(rows.filter((r) => r.source === 'What The Cut'), (r) => r.day).name.split(' ');
  out.reno_from = month(day(`${months.slice(0, 3)} 1, ${year}`));
  // Sold as something the site has no rule for, and the samples left out by the rules at the top of calcs.js, by reason.
  const counted = new Set(rows.map((r) => r.id)), gone = done.samples.filter((s) => !counted.has(s.id)), sent = gone.filter((s) => !isReposted(s)), online = sent.filter((s) => ONLINE.test(s.location));
  Object.assign(out, { unchecked: num(rows.filter((r) => r.outcome === 'Claim not checked').length), reposted: num(gone.length - sent.length), online: num(online.length), elsewhere: num(sent.length - online.length) });
  return out;
};

const RESULTS = ['only', 'plus', 'missing', 'none'];
const drugs = d3.rollups(get('classified'), (v) => v.length, (r) => r.category).sort((a, b) => b[1] - a[1]).map(([drug]) => drug);
const places = get('place_list').sort((a, b) => d3.ascending(a.place, b.place));
const regions = [...new Set([...Object.keys(US_REGIONS), ...places.map((d) => d.region)])].filter((region) => places.some((d) => d.region === region));
const sources = get('sources').map((d) => d.source);
const placeAt = new Map(places.map((d, i) => [d.place, i]));
// The trend's shares go out as numbers of samples.
const trend = (rows, keys) => rows.map((d) => [drugs.indexOf(d.category), d.year, d.n, ...keys.map((k) => Math.round((d[k] / 100) * d.n))]);

// Columns instead of rows, with a number for each name, which makes a much smaller file.
const groups = get('groups');
const columns = {
  year: groups.map((g) => g.year), drug: groups.map((g) => drugs.indexOf(g.category)), place: groups.map((g) => placeAt.get(g.place)), source: groups.map((g) => sources.indexOf(g.source)),
  ...Object.fromEntries([...RESULTS, 'fentanyl'].map((k) => [k, groups.map((g) => g[k])])),
};

// Few samples share some drugs and results. If more than half of those had a substance, anyone who knows of one such sample
// could guess it was in there.
const FEW = 100, size = d3.rollup(get('classified'), tallyOf, (r) => r.category);
const tells = ([drug, ...n]) => n.some((had, i) => size.get(drugs[drug])[i] < FEW && had > size.get(drugs[drug])[i] / 2);
const substances = get('substance_list').map(({ substance }) => withFilter({ substance }, () => ({
  name: substance,
  fentanyl: get('headline')[1].fentanyl_n,
  // Drug group: how many had each result.
  drugs: d3.rollups(get('filtered'), tallyOf, (r) => r.category).map(([drug, n]) => [drugs.indexOf(drug), ...n]).sort((a, b) => a[0] - b[0]),
}))).filter((s) => !s.drugs.some(tells));
function tallyOf(rows) {
  const KEY = { 'Only what it was sold as': 'only', 'It plus other substances': 'plus', 'Not what it was sold as': 'missing' };
  return RESULTS.map((k) => rows.filter((r) => (KEY[r.outcome] || 'none') === k).length);
}

process.stdout.write(JSON.stringify({
  facts: facts(),
  min_year: MIN_YEAR,
  unfinished_year: COPIED.endsWith('12-31') ? null : Number(COPIED.slice(0, 4)),
  drugs,
  regions,
  places: places.map((d) => [d.place, d.place_name, d.region]),
  sources,
  groups: columns,
  trend: trend(get('drug_years'), ['only', 'missing', 'fentanyl']),
  substances,
  opening: get('plates').map(({ category, only, plus, missing }) => ({ category, only, plus, missing })),
  findings: get('site_story'),
}));
