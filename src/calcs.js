/* Calculations: worked out from the full data when the site is built. make-counts.js runs them and keeps only the counts,
   so nothing here reaches the page by itself. Filters come from dash.params(). */
const DRUGSDATA = 'DrugsData.org';
// Which samples the site counts, everywhere. This is the only place that decides it:
// 1. Samples people sent in themselves or gave to a local program. DrugsData.org also reposted results from other services,
//    and those mostly post warnings, such as extra-strong pills, so counting them would bend every share and trend.
// 2. Samples from the 50 states and DC. People elsewhere sent in too few to say anything about where they live, and the ones
//    bought online don't say where they are from. Set ONLY_US to false to count those too.
const ONLY_US = true;
const US_REGIONS = { Northeast: 'CT ME MA NH RI VT NJ NY PA', Midwest: 'IL IN MI OH WI IA KS MN MO NE ND SD', South: 'DE FL GA MD NC SC VA DC WV AL KY MS TN AR LA OK TX', West: 'AZ CO ID MT NV NM UT WY AK CA HI OR WA' };
const isReposted = (r) => r.source === DRUGSDATA && r.data_source !== 'DrugsData';
const isCounted = (r) => !isReposted(r) && (!ONLY_US || r.region in US_REGIONS);
const ONLINE = /\bonline\b/i; // in place of a town and state
// The fewest samples of a drug a year needs to be shown. At 100, chance alone can move a share by about 10 points.
// copy.json has this 100 in its words too.
const MIN_YEAR = 100;
// The day the newest data was copied: change it whenever you add data. The year it falls in isn't over, so the page marks it
// as unfinished.
const COPIED = '2026-12-23';
// Lab notes and pill fillers. They never count as something else in the sample.
const NEUTRAL = new Set(['Synthesis Byproduct(s)', 'Not Tested', 'Palmitic Acid', 'Stearic Acid']);

// Misspellings and brand names of drugs compared here, so "Herion" counts as heroin and "Farmapram" as alprazolam.
const ALSO_WRITTEN = [
  ['fentanyl', /\b(feentanyl|fet)\b/i], ['heroin', /\bherion\b/i], ['cocaine', /\bcocoaine\b/i], ['MDMA', /\b(mollly|estasy|ecs)\b/i], ['ketamine', /\bketamin\b/i],
  ['oxycodone', /\b(oxyxodone|oyxcodone|oyxocodone|oxyocodone|oxynorm|oxycalmans|endocodil|oc)\b/i], ['hydrocodone', /\b(lortab|lorcet|narco)\b/i], ['O-DSMT', /\bodsmt\b/i],
  ['alprazolam', /\b(zanax|alpralam|alp|farmapram)\b/i], ['diazepam', /\bvailum\b/i], ['clonazepam', /\bclonzepam\b/i], ['temazepam', /\btamezpam\b/i],
  ['flunitrazepam', /\brohypnol\b/i], ['etizolam', /\betiz\b/i], ['zopiclone', /\blunesta\b/i], ['pregabalin', /\blyrica\b/i], ['methaqualone', /\b(qualu+des|ludes?)\b/i],
  ['lisdexamphetamine', /\blisdexamfetamine\b/i], ['modafinil', /\b(modvigil|modalert|waklert|artvigil)\b/i], ['isopropylphenidate', /\blsopropylphenidate\b/i],
  ['PCP', /\bangel dust\b/i], ['methoxetamine', /\bmethoxmetamine\b/i], ['2C-B', /\b2-cb\b/i], ['tusi', /\btuci\b/i], ['DMT', /\bdimethyltryptamine\b/i], ['4-HO-MET', /\b4 ho met\b/i], ['5-MeO-MiPT', /\bmeomipt\b/i],
];
const saidToBe = (r) => ALSO_WRITTEN.reduce((text, [name, also]) => text.replace(also, name), r.sold_as || '');

dash.calc('classified', {
  inputs: ['samples'],
  title: 'Samples sorted by drug, place and year',
  description: 'Each sample with its sold-as category, the drug it was claimed to be, whether that drug was found, its state or country and region, and its year.',
  fn: (samples) => {
    // A sample sold under one of these names must contain that drug itself; a close relative does not count.
    const BENZOS = ['flualprazolam', 'bromazolam', 'flubromazolam', 'clonazolam', 'etizolam', 'deschloroetizolam', 'metizolam', 'pyrazolam', 'nitrazolam', 'flunitrazolam', 'phenazolam', 'adinazolam', 'estazolam', 'triazolam', 'midazolam', 'diclazepam', 'flubromazepam', 'bromazepam', 'phenazepam', 'meclonazepam', 'nimetazepam', 'flunitrazepam', 'temazepam', 'nifoxipam'];
    // What a sample was sold as: [category, pattern on the "sold as" text, substances that count as that drug,
    // what else belongs in it (leftovers from making it, a pill's second ingredient): neither the drug nor something else].
    const CLAIMS = [
      ['Opioids', /fent|fetty|\bpurp\b|carfent|nitazene/i, /fentanyl|anpp|anbocp|phenylprop(?:an|ion)amide|propionyl.*piperidine|nitazene/i],
      ['Opioids', /heroin|\bboy\b|^h$|china white|\btar\b/i, /^(heroin|6-acetylmorphine|6-acetylcodeine|acetylcodeine|morphine|codeine|noscapine|papaverine)$/i],
      ['Opioids', /dope|\bdown\b/i, /^(heroin|6-acetylmorphine|6-acetylcodeine|acetylcodeine|morphine|codeine|noscapine|papaverine)$|fentanyl|anpp|anbocp|phenylprop(?:an|ion)amide|propionyl.*piperidine|nitazene/i],
      ['Opioids', /oxy(codone|contin)?\b|percocet|\bperc|m30|roxi/i, /^oxycodone$/i, /^acetaminophen$/i], // Percocet has both, and fakes often have only the acetaminophen
      ['Opioids', /hydrocodone|vicodin|norco/i, /^hydrocodone$/i, /^acetaminophen$/i],
      ['Opioids', /tramadol|o-dsmt|desmethyltramadol/i, /^(tramadol|o-desmethyltramadol)$/i],
      ['Opioids', /morphine|codeine|methadone|bupren|suboxone|subutex|hydromorphone|dilaudid|opium|tapentadol|u-47700|kratom/i, /morphine|codeine|methadone|buprenorphine|naloxone|hydromorphone|opium|noscapine|papaverine|tapentadol|u-47700|mitragynine/i],
      ['Cocaine / crack', /^(?!.*(tusibi|pink cocaine)).*(cocaine|\bcoke\b|crack|^rock$|^freebase$|^hard$|\bblow\b)/i, /^(cocaine|methylecgonidine|tropacocaine|benzoylecgonine|methylecgonine|norcocaine|ecgonidine|ecgonine methyl ester|cinnamoylcocaine|benzoic acid|methyl benzoate)$/i],
      ['MDMA / ecstasy', /mdma|ecstasy|molly|mandy|\bxtc\b|^e$|^x$|\bmd\b/i, /^(mdma)$/i],
      ['MDMA / ecstasy', /\bmda\b|sass/i, /^(mda)$/i],
      ['Ketamine / dissociatives', /fdck|fluorodeschloroketamine/i, /fluorodeschloroketamine/i],
      ['Ketamine / dissociatives', /deschloroketamine|\bdck\b/i, /^deschloroketamine$/i],
      ['Ketamine / dissociatives', /ketamine|\bket\b|special k|^k$/i, /^(ketamine|s-ketamine|ketamine precursor a|norketamine)$/i],
      ['Ketamine / dissociatives', /mxe|methoxetamine/i, /methoxetamine/i],
      ['Ketamine / dissociatives', /pcp|dxm|dextromethorphan|o-pce|2-oxo-pce/i, /pcp|dxm|dextromethorphan|pce/i],
      ['Psychedelics', /1p-lsd|1cp-lsd|1v-lsd|1d-lsd|al-lad|eth-lad|1b-lsd/i, /lsd|lad/i],
      ['Psychedelics', /lsd|\bacid\b|blotter/i, /^(lsd|iso-lsd)$/i],
      ['Psychedelics', /2c-[a-z]|2cb|nexus|tusi|tucibi/i, /^2c-|^25[a-z]-nbome/i],
      ['Psychedelics', /nbome|25[a-z]-/i, /nbome/i],
      ['Psychedelics', /dmt|ayahuasca|changa/i, /dmt/i],
      ['Psychedelics', /mescaline|peyote|san pedro/i, /mescaline/i],
      ['Psychedelics', /psilocybin|psilocin|mushroom|shroom|4-aco|4-ho-|4-acetoxy/i, /psilocybin|psilocin|4-acetoxy|4-ho-/i],
      ['Psychedelics', /\bdo[bcim]\b|5-meo-dipt|5-meo-mipt|5-meo-dalt|dipt|ibogaine/i, /^do[bcim]$|5-meo|ibogaine/i],
      ['MDMA / ecstasy', /6-apb|5-apb|5-mapb|6-mapb|methylone|ethylone|mde\b|mbdb/i, /apb|mapb|methylone|ethylone|^mde$|mbdb/i],
      ['Stimulants', /\bmeth\b|methamphetamine|crystal|\bice\b|\btina\b|shard/i, /^methamphetamine$/i, /^n,n-dimethylamphetamine$/i],
      ['Stimulants', /amphetamine|speed|adderall|dexedrine|vyvanse|\bamph/i, /^(amphetamine|lisdexamfetamine)$/i],
      ['Stimulants', /ritalin|methylphenidate|concerta|4f-mph|fluoromethylphenidate|ethylphenidate|isopropylphenidate|3-fpm|phenmetrazine|modafinil|armodafinil|4-fa\b|fluoroamphetamine|2-fma|fluoromethamphetamine|phentermine/i, /phenidate|phenmetrazine|modafinil|fluoroamphetamine|fluoromethamphetamine|phentermine/i],
      // Labs sometimes report "Methylmethcathinone" without saying which one; that is accepted for 3-MMC and 4-MMC alike.
      ['Stimulants', /\b3-?mmc|\b3-methylmethcathinone/i, /^(3-methylmethcathinone|3-mmc|methylmethcathinone|2- or 3-methylmethcathinone)$/i],
      ['Stimulants', /\b4-?mmc|\b4-methylmethcathinone|mephedrone/i, /^(4-methylmethcathinone|4-mmc|mephedrone|methylmethcathinone)$/i],
      ['Stimulants', /\b3-?cmc|\b3-chloromethcathinone/i, /^(3-cmc|chloromethcathinone)$/i],
      ['Stimulants', /\b4-?cmc|\b4-chloromethcathinone/i, /^(4-cmc|chloromethcathinone)$/i],
      ['Stimulants', /^(?!.*(\b[34]-?[mc]mc|\b[34]-(methyl|chloro)methcathinone|mephedrone)).*(mmc|methylmethcathinone|cmc\b|chloromethcathinone|mec\b|cec\b|pvp|pihp|php\b|hex-?en|flakka|pentylone|eutylone|pentedrone|hexedrone|cathinone|bath salt|mdpv|mdmc|bk-|nep\b)/i, /mmc|mephedrone|methylmethcathinone|cmc|mec$|cec$|pvp|pihp|php$|pentylone|eutylone|pentedrone|hexedrone|heptedrone|cathinone|mdpv|mdmc|bk-/i],
      ['Benzodiazepines / sedatives', /xanax|\balprazolam|\bbars?\b|xanny/i, /^alprazolam$/i],
      ['Benzodiazepines / sedatives', /valium|\bdiazepam/i, /^diazepam$/i],
      ['Benzodiazepines / sedatives', /klonopin|\bclonazepam/i, /^clonazepam$/i],
      ['Benzodiazepines / sedatives', /ativan|\blorazepam/i, /^lorazepam$/i],
      ['Benzodiazepines / sedatives', /\b(desalkyl)?gidazepam/i, /gidazepam$/i], // the body turns gidazepam into desalkylgidazepam
      ...BENZOS.map((name) => ['Benzodiazepines / sedatives', new RegExp(`\\b${name}`, 'i'), new RegExp(`^${name}$`, 'i')]),
      // Sold only as "benzo", or under a name not listed here: any benzodiazepine counts.
      ['Benzodiazepines / sedatives', new RegExp(`^(?!.*(xanax|valium|klonopin|ativan|gidazepam|\\b(alprazolam|diazepam|clonazepam|lorazepam|${BENZOS.join('|')}))).*(benzo|azolam|azepam|etizolam)`, 'i'), /azolam|azepam|etizolam|nifoxipam|benzodiazepine/i],
      ['Benzodiazepines / sedatives', /ghb|gbl|1,4-b|zolpidem|ambien|zopiclone|methaqualone|quaalude|phenibut|gabapentin|pregabalin/i, /ghb|gbl|butanediol|zolpidem|zopiclone|methaqualone|phenibut|gabapentin|pregabalin/i],
      ['Benzodiazepines / sedatives', /tranq|xylazine|medetomidine/i, /xylazine|medetomidine/i],
      ['Other', /synthetic (weed|marijuana|cannabis)|\bspice\b|\bk2\b|synthetic cannabinoid|smoking blend/i, /inaca|pinaca|binaca|pica$|cumyl|jwh|am-2201|mdmb|5f-|4f-|cannabinoid/i],
      ['Other', /cannabis|\bthc\b|\bcbd\b|hash|weed|marijuana|haschisch|kush|delta-8/i, /thc|cbd|cannabin|^cbn$/i],
      ['Other', /oxandrolone|anavar|steroid|testosterone|trenbolone|dianabol|methandrostenolone|winstrol|stanozolol/i, /oxandrolone|testosterone|trenbolone|methandrostenolone|stanozolol|nandrolone/i],
      ['Other', /viagra|sildenafil|cialis|tadalafil/i, /sildenafil|tadalafil/i],
    ];
    // Dropped first, wherever they are: words that only say nobody knew, what a test showed and what it was not sold as.
    // So "Unknown, fentanyl" and "Fentanyl, unknown" both count as fentanyl.
    const UNSURE = /\b(unknown|unbekannt|unclear|unsure|unspecified|not (sure|specified)|don.?t know|mystery)\b|\b((tested )?positive|not sold as)\b[^)]*/gi;
    // If only words like these are left, no drug was named.
    const UNCLAIMED = /^(\W|none|n\/a|other|research chemical|nps|found|ground ?(score|find)|but|fun|was|see note|(drug|sample|substance|compound|powder|pill|tablet|capsule|liquid)s?|white|brown|black|gr[ae]y|blue|green|pink|purple|red|orange|yellow|tan|clear)*$/i;
    const isFentanyl = (s) => /fentanyl/i.test(s) && !/norfentanyl|despropionyl/i.test(s);

    const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
    const COUNTRIES = {
      Europe: 'Switzerland|Austria|Spain|United Kingdom|Netherlands|Ireland|Germany|Sweden|Scotland|Norway|Greece|Finland|Italy|France|Poland|Belgium|Russia|Estonia|Ukraine|Czech Republic|Slovenia|Portugal|Denmark|England|Wales|Hungary|Croatia|Serbia|Romania|Bulgaria|Lithuania|Latvia|Iceland|Luxembourg|Slovakia',
      Canada: 'Canada',
      'Rest of world': 'Mexico|Australia|China|Philippines|India|Brazil|New Zealand|South Africa|Malaysia|Colombia|Costa Rica|Cayman Islands|Thailand|Puerto Rico|Myanmar|Afghanistan|Hong Kong|Singapore|Ecuador|Argentina|Pakistan|Japan|Belize|Peru|Chile|Israel|Turkey|Indonesia|Vietnam|Cambodia|Laos|Nepal|Egypt|Morocco|Kenya|Nigeria|Dominican Republic|Jamaica|Guatemala|Honduras|Panama|Bolivia|Venezuela|Uruguay|Taiwan|South Korea|Korea',
    };
    const ALIASES = { Phillipines: 'Philippines', PR: 'Puerto Rico', 'Washington D.C.': 'DC', 'Washington DC': 'DC', ON: 'Canada', BC: 'Canada', QC: 'Canada', AB: 'Canada', Ontario: 'Canada', Thessalonika: 'Greece', Memphis: 'TN' };
    const regionOfState = (code) => Object.keys(US_REGIONS).find((r) => US_REGIONS[r].split(' ').includes(code));
    const regionOfCountry = (name) => Object.keys(COUNTRIES).find((r) => COUNTRIES[r].split('|').includes(name));
    const placeOf = (location) => {
      const loc = (location || '').trim();
      if (ONLINE.test(loc)) return { place: 'Online', place_name: 'Online', region: 'Online' };
      const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        let token = ALIASES[parts[i]] || parts[i];
        if (/^[a-z]{2}$/i.test(token) && STATES[token.toUpperCase()]) token = token.toUpperCase();
        if (STATES[token]) return { place: token, place_name: STATES[token], region: regionOfState(token) };
        const region = regionOfCountry(token);
        if (region) return { place: token, place_name: token, region };
      }
      return { place: 'Unknown', place_name: 'Unknown or unclear', region: 'Unknown' };
    };

    return samples.map((r) => {
      const subs = (r.substances || '').split(';').map((x) => x.trim()).filter(Boolean);
      const soldAs = saidToBe(r).replace(UNSURE, '').replace(/^\W+|\W+$/g, '');
      const matched = soldAs ? CLAIMS.filter(([, pattern]) => pattern.test(soldAs)) : [];
      const category = matched[0] ? matched[0][0] : (UNCLAIMED.test(soldAs) ? 'Not specified' : 'Other');
      let outcome = 'No specific drug claimed';
      let extras = [];
      if (matched.length) {
        const fits = (s) => NEUTRAL.has(s) || matched.some(([, , drug, leftover]) => drug.test(s) || (leftover && leftover.test(s)));
        const found = subs.some((s) => !NEUTRAL.has(s) && matched.some(([, , drug]) => drug.test(s)));
        outcome = !found ? 'Not what it was sold as' : (subs.every(fits) ? 'Only what it was sold as' : 'It plus other substances');
        extras = [...new Set(subs.filter((x) => !fits(x)))];
      } else if (category === 'Other') {
        outcome = 'Claim not checked';
      }
      const year = Number((r.date || '').slice(-4)) || null;
      return {
        id: r.id,
        source: r.source,
        data_source: r.data_source,
        category,
        outcome,
        ...placeOf(r.location),
        location: (r.location || '').trim() || 'Unknown',
        year,
        has_fentanyl: subs.some(isFentanyl),
        substances: subs.join('; '),
        extras,
      };
    }).filter(isCounted);
  },
});

// Filters: one test used by several calculations. Each leaves out the filters its own chart sets.
dash.calc('filtered', {
  inputs: ['classified'],
  title: 'Samples matching the filters',
  description: 'The samples left after every filter at the top of the page.',
  fn: (classified) => {
    const p = dash.params();
    const from = Number(p.year_from) || -Infinity;
    const to = Number(p.year_to) || Infinity;
    return classified.filter((r) => (!p.source || r.source === p.source) && (!p.region || r.region === p.region) && (!p.place || r.place === p.place)
      && (!p.category || r.category === p.category) && (!p.substance || `; ${r.substances}; `.includes(`; ${p.substance}; `))
      && r.year >= from && r.year <= to);
  },
});

dash.calc('headline', {
  inputs: ['classified', 'filtered'],
  title: 'Headline figures',
  description: 'Counts and shares for every sample (scope all) and for the samples that match the filters (scope filtered).',
  fn: (classified, filtered) => {
    const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
    const summarize = (scope, rows) => {
      const only = rows.filter((r) => r.outcome === 'Only what it was sold as').length;
      const plus = rows.filter((r) => r.outcome === 'It plus other substances').length;
      const missing = rows.filter((r) => r.outcome === 'Not what it was sold as').length;
      const claimed = only + plus + missing;
      const fentanyl = rows.filter((r) => r.has_fentanyl).length;
      return {
        scope,
        total: rows.length,
        claimed,
        only_n: only,
        only_pct: pct(only, claimed),
        plus_n: plus,
        plus_pct: pct(plus, claimed),
        missing_n: missing,
        missing_pct: pct(missing, claimed),
        fentanyl_n: fentanyl,
        fentanyl_pct: pct(fentanyl, rows.length),
      };
    };
    return [summarize('all', classified), summarize('filtered', filtered)];
  },
});

dash.calc('substance_list', {
  inputs: ['classified'],
  title: 'Substances to filter by',
  description: 'The 120 substances found in the most samples overall, for the Contains filter.',
  fn: (classified) => {
    const counts = new Map();
    classified.forEach((r) => new Set(r.substances.split('; ').filter((s) => s && !NOT_NAMED.test(s))).forEach((s) => counts.set(s, (counts.get(s) || 0) + 1)));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 120).map(([substance, samples]) => ({ substance, samples }));
  },
});

dash.calc('years', {
  inputs: ['classified'],
  title: 'Years with results',
  description: 'Every year with a result, for the year filters.',
  fn: (classified) => [...new Set(classified.map((r) => r.year).filter(Boolean))].sort((a, b) => a - b).map((year) => ({ year })),
});

dash.calc('sources', {
  inputs: ['classified'],
  title: 'Where the samples come from',
  description: 'Each public dataset and how many samples it has, for the source filter.',
  fn: (classified) => d3.rollups(classified, (v) => v.length, (r) => r.source).map(([source, samples]) => ({ source, samples })).sort((a, b) => b.samples - a.samples),
});

dash.calc('place_list', {
  inputs: ['classified'],
  title: 'Places to filter by',
  description: 'Every US state and country with a result, plus Online and Unknown, with their regions, for the place filter.',
  fn: (classified) => [...new Map(classified.map((r) => [r.place, { place: r.place, place_name: r.place_name, region: r.region }])).values()],
});

// ---- Counting results, used by everything below and by the charts ----
const CLAIM_KEYS = { 'Only what it was sold as': 'only', 'It plus other substances': 'plus', 'Not what it was sold as': 'missing' };
const outcomeKey = (outcome) => CLAIM_KEYS[outcome] || 'none';
// One filter test; `skip` names the filters a chart sets itself and so should not apply to it.
const passes = (p, skip = []) => {
  const on = (k) => p[k] && !skip.includes(k);
  const from = on('year_from') ? Number(p.year_from) : -Infinity;
  const to = on('year_to') ? Number(p.year_to) : Infinity;
  const has = `; ${p.substance}; `;
  return (r) => (!on('source') || r.source === p.source) && (!on('region') || r.region === p.region) && (!on('place') || r.place === p.place) && (!on('category') || r.category === p.category)
    && (!on('substance') || `; ${r.substances}; `.includes(has)) && r.year >= from && r.year <= to;
};
const share = (a, b) => (b ? (a / b) * 100 : null); // rounded once, where it is shown
const tally = (rows) => {
  const t = { only: 0, plus: 0, missing: 0, none: 0, fentanyl: 0 };
  rows.forEach((r) => { t[outcomeKey(r.outcome)] += 1; if (r.has_fentanyl) t.fentanyl += 1; });
  t.total = rows.length;
  t.claimed = t.only + t.plus + t.missing;
  return t;
};
// Labels the labs use for a result that names no substance.
const NOT_NAMED = /^(None Detected|Unidentified|Not Tested|Synthesis Byproduct\(s\))$/i;

dash.calc('groups', {
  inputs: ['classified'],
  title: 'Samples counted by drug, place, year and source',
  description: 'For each drug group, state or country, year and source: how many samples had each result, and how many contained fentanyl. Sorted by those names, so the order says nothing about the samples.',
  fn: (classified) => {
    const size = d3.rollup(classified, (v) => v.length, (r) => r.category);
    return d3.groups(classified, (r) => [r.year, r.category, r.place, r.source].join('|')).map(([, rs]) => {
      const { category, place, source, year } = rs[0];
      return { category, place, source, year, ...tally(rs) };
    }).sort((a, b) => a.year - b.year || size.get(b.category) - size.get(a.category) || d3.ascending(a.place, b.place) || d3.ascending(a.source, b.source));
  },
});

dash.calc('plates', {
  inputs: ['classified'],
  title: 'Outcomes for the 100 bars in the opening',
  description: 'Every sample that was sold as a specific drug, and each drug group on its own, split into the three outcomes. Ignores the filters.',
  fn: (classified) => {
    return [{ category: '', ...tally(classified) }, ...d3.groups(classified, (r) => r.category).map(([category, rs]) => ({ category, ...tally(rs) }))];
  },
});

dash.calc('drug_years', {
  inputs: ['classified'],
  title: 'Outcomes by drug and year',
  description: 'For each drug group and year with at least 100 samples sold as a specific drug: the shares only as sold, not as sold and with fentanyl. All filters apply except drug and years.',
  fn: (classified) => {
    // "Other" is a handful of unrelated drugs, so a line for it would say nothing.
    const rows = classified.filter((r) => outcomeKey(r.outcome) !== 'none' && r.category !== 'Other').filter(passes(dash.params(), ['category', 'year_from', 'year_to']));
    const out = [];
    d3.group(rows, (r) => r.category, (r) => r.year).forEach((years, category) => years.forEach((ys, year) => {
      const t = tally(ys);
      if (t.claimed >= MIN_YEAR) out.push({ category, year, n: t.claimed, only: share(t.only, t.claimed), missing: share(t.missing, t.claimed), fentanyl: share(t.fentanyl, t.claimed) });
    }));
    return out.sort((a, b) => d3.ascending(a.category, b.category) || a.year - b.year);
  },
});

dash.calc('site_story', {
  inputs: ['samples', 'classified'],
  title: 'Figures for the findings',
  description: 'Yearly shares for opioids, MDMA, cocaine and ketamine (years with at least 100 samples), outcomes for samples sold as Xanax and as Adderall, and how many samples of each drug contained fentanyl. What was in samples called tusi or pink cocaine.',
  fn: (samples, classified) => {
    const raw = new Map(samples.map((s) => [s.id, s]));
    const soldAs = (r) => saidToBe(raw.get(r.id));
    const subsOf = (r) => r.substances.split('; ').filter(Boolean);
    const having = (rs, substance) => rs.filter((r) => subsOf(r).includes(substance));
    const laced = (rs) => rs.filter((r) => r.has_fentanyl);
    const named = classified.filter((r) => outcomeKey(r.outcome) !== 'none'); // sold as a drug this site compares
    const years = (rs) => d3.groups(rs, (r) => r.year).filter(([, ys]) => ys.length >= MIN_YEAR).sort((a, b) => a[0] - b[0]);
    const split = (rs) => { const t = tally(rs); return { n: t.claimed, only_pct: share(t.only, t.claimed), plus_pct: share(t.plus, t.claimed), missing_pct: share(t.missing, t.claimed) }; };
    const topPlace = (rs) => d3.rollups(rs, (v) => v.length, (r) => r.place_name).sort((a, b) => b[1] - a[1])[0] || ['', 0];
    const rows = [];

    const opioids = classified.filter((r) => r.category === 'Opioids');
    years(opioids).forEach(([year, ys]) => rows.push({ story: 'opioids', year, n: ys.length, fentanyl_pct: share(laced(ys).length, ys.length), xylazine_pct: share(having(ys, 'Xylazine').length, ys.length), medetomidine_pct: share(having(ys, 'Medetomidine').length, ys.length) }));
    years(named.filter((r) => r.category === 'MDMA / ecstasy')).forEach(([year, ys]) => rows.push({ story: 'mdma', year, ...split(ys) }));

    // Xylazine, from the last year it was as common as it ever got, give or take 2 points, to the latest one.
    const byYear = rows.filter((r) => r.story === 'opioids');
    const most = d3.max(byYear, (r) => r.xylazine_pct);
    const worst = byYear.filter((r) => r.xylazine_pct >= most - 2).pop();
    const latest = byYear[byYear.length - 1];
    rows.push({ story: 'xylazine', from_year: worst.year, from_pct: worst.xylazine_pct, to_year: latest.year, to_pct: latest.xylazine_pct, medetomidine_from_pct: worst.medetomidine_pct, medetomidine_to_pct: latest.medetomidine_pct });

    // Samples sold as heroin and not as a mix with fentanyl, from the first year fentanyl was in most opioid samples.
    const era = (rows.find((r) => r.story === 'opioids' && r.fentanyl_pct >= 50) || {}).year;
    const heroin = named.filter((r) => era && r.year >= era && /heroin/i.test(soldAs(r)) && !/fent/i.test(soldAs(r)));
    const west = heroin.filter((r) => r.region === 'West'), rest = heroin.filter((r) => r.region !== 'West'); // in the West, most of it still is heroin
    rows.push({
      story: 'heroin', year: era, n: heroin.length, first_xylazine_year: d3.min(having(opioids, 'Xylazine'), (r) => r.year),
      fentanyl_pct: share(laced(heroin).length, heroin.length), heroin_pct: share(having(heroin, 'Heroin').length, heroin.length),
      west_fentanyl_pct: share(laced(west).length, west.length), west_heroin_pct: share(having(west, 'Heroin').length, west.length),
      west_n: west.length, rest_n: rest.length, rest_fentanyl_pct: share(laced(rest).length, rest.length), rest_heroin_pct: share(having(rest, 'Heroin').length, rest.length),
    });

    // Cocaine: what else was in it. Labs report levamisole under two names, fentanyl's relatives count as
    // fentanyl, and the chemicals fentanyl is made from are left out.
    const cutsOf = (r) => new Set(r.extras.filter((s) => !NOT_NAMED.test(s) && !/anpp|anbocp|norfentanyl|despropionyl|phenylprop(?:an|ion)amide|piperidine/i.test(s))
      .map((s) => (/misole/i.test(s) ? 'Levamisole' : /fentanyl/i.test(s) ? 'Fentanyl' : s)));
    const cutsIn = (rs, k) => d3.rollups(rs.flatMap((r) => [...cutsOf(r)]), (v) => v.length, (s) => s)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(([substance, n]) => ({ substance, n, pct: share(n, rs.length) }));
    const withCut = (rs, substance) => share(rs.filter((r) => cutsOf(r).has(substance)).length, rs.length);
    const coke = years(named.filter((r) => r.category === 'Cocaine / crack'));
    const cokeAll = coke.flatMap(([, ys]) => ys);
    const cuts = cutsIn(cokeAll, 5);
    coke.forEach(([year, ys]) => rows.push({ story: 'cocaine', year, ...split(ys), cuts: Object.fromEntries(cuts.map((c) => [c.substance, withCut(ys, c.substance)])) }));
    const [cokePlace, cokePlaceN] = topPlace(laced(cokeAll));
    rows.push({
      story: 'cocaine_all', year: coke.length ? coke[0][0] : null, n: cokeAll.length, cuts,
      contained_pct: share(having(cokeAll, 'Cocaine').length, cokeAll.length), only_pct: split(cokeAll).only_pct,
      fentanyl_n: laced(cokeAll).length, fentanyl_place: cokePlace, fentanyl_place_n: cokePlaceN,
    });

    // Ketamine itself, not its lab-made relatives, and its most common cut.
    const ket = years(named.filter((r) => r.category === 'Ketamine / dissociatives' && /ketamine|\bket\b|special k|^k$/i.test(soldAs(r)) && !/fdck|deschloro|\bdck\b/i.test(soldAs(r))));
    const ketAll = ket.flatMap(([, ys]) => ys);
    const [ketCut = { substance: '' }] = cutsIn(ketAll, 1);
    ket.forEach(([year, ys]) => rows.push({ story: 'ketamine', year, ...split(ys), cut_pct: withCut(ys, ketCut.substance) }));
    rows.push({ story: 'ketamine_all', year: ket.length ? ket[0][0] : null, cut: ketCut.substance, contained_pct: share(having(ketAll, 'Ketamine').length, ketAll.length), ...split(ketAll) });

    // Judged on the pill's own active drug, so one sold as "Xanax / Bromazolam" still needs alprazolam in it.
    const pill = (drug, active, re) => {
      const t = named.filter((r) => re.test(soldAs(r))).map((r) => (subsOf(r).includes(active) ? r : { ...r, outcome: 'Not what it was sold as' }));
      const { only, plus, missing, claimed } = tally(t);
      const gone = t.filter((r) => outcomeKey(r.outcome) === 'missing').map((r) => [...new Set(subsOf(r).filter((s) => !NOT_NAMED.test(s)))]);
      const counts = d3.rollups(gone.flat(), (v) => v.length, (s) => s).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const rank = new Map(counts.map(([s], i) => [s, i]));
      // Each sample's stand-in is the substance in it that turns up most across this drug's missing samples.
      const standins = d3.rollups(gone, (v) => v.length, (subs) => d3.least(subs, (s) => rank.get(s)) || '').sort((a, b) => b[1] - a[1]).filter(([s]) => s).slice(0, 4);
      // The state that sent the most of them, against all the others.
      const claims = t.filter((r) => outcomeKey(r.outcome) !== 'none'), [top] = topPlace(claims);
      const fake = (rs) => { const { claimed: n, missing: m } = tally(rs); return { n, missing_pct: share(m, n) }; };
      return {
        top: { place: top, ...fake(claims.filter((r) => r.place_name === top)) }, others: fake(claims.filter((r) => r.place_name !== top)),
        story: 'pills', drug, year: d3.min(claims, (r) => r.year), n: claimed, only_n: only, plus_n: plus, missing_n: missing,
        only_pct: share(only, claimed), plus_pct: share(plus, claimed), missing_pct: share(missing, claimed),
        instead: counts.slice(0, 3).map(([substance, n]) => ({ substance, n })),
        standins: standins.map(([substance, n]) => ({ substance, n })), others_n: missing - d3.sum(standins, (s) => s[1]),
      };
    };
    rows.push(pill('Xanax', 'Alprazolam', /xanax|\balprazolam|xanny|\bbars?\b/i), pill('Adderall', 'Amphetamine', /adderall/i));

    // Fentanyl in every kind of drug since it took over the opioids, most to least. The text says where most of the cocaine
    // with fentanyl came from, so that is counted too.
    const recent = classified.filter((r) => era && r.year >= era && !['Other', 'Not specified'].includes(r.category));
    d3.groups(recent, (r) => r.category).map(([drug, rs]) => ({ drug, rs, bad: laced(rs) }))
      .sort((a, b) => b.bad.length / b.rs.length - a.bad.length / a.rs.length || b.rs.length - a.rs.length)
      .forEach(({ drug, rs, bad }) => rows.push({ story: 'fentanyl', drug, year: era, n: rs.length, fentanyl_n: bad.length, ...(drug === 'Cocaine / crack' ? { place: topPlace(bad)[0], place_n: topPlace(bad)[1] } : {}) }));

    // Pink cocaine goes by several names, and whoever sent it in may have put the name in any of three places.
    const TUSI = /\btus+[iy]\b|tusibi|tucibi|\btuci\b|\btucib\b|pink cocaine|cocaina rosa/i;
    const IN_TUSI = ['Ketamine', 'MDMA', 'Caffeine', 'MDA', '2C-B', 'Cocaine'];
    const tusi = classified.filter((r) => { const s = raw.get(r.id); return TUSI.test([s.sample_name, s.other_names, s.sold_as].join(' | ')); })
      .map((r) => IN_TUSI.map((s) => Number(subsOf(r).includes(s))).join(''));
    // How many samples had each mix of those six. "110000" is ketamine and MDMA.
    const mixes = d3.rollups(tusi, (v) => v.length, (mix) => mix).sort((a, b) => d3.descending(a[0], b[0])).map(([mix, n]) => ({ mix, n }));
    rows.push({ story: 'tusi', n: tusi.length, mixes, found: IN_TUSI.map((substance, i) => ({ substance, n: tusi.filter((mix) => mix[i] === '1').length })) });
    return rows;
  },
});
