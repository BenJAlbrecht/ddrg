/* The findings and the navigation. */
(() => {
  const { COPY, LABEL, brief, num, fill, rich, mk, swatch, ms, css, fit, pen, get, many, showTip, hideTip, pinTip, hover, hundred, once, tabs } = UI;

  // ------------------------------------------------------------ the year that isn't over yet
  // Wherever a line or a text ends in it, it is called "2026 so far", and the stretch of line that leads to it is dotted.
  // counts.json says which year it is, and names none once the data covers a whole year.
  const unfinished = () => (get('counts') || {}).unfinished_year;
  const yearName = (year) => (year && year === unfinished() ? fill(COPY.findings.so_far, { year }) : String(year));
  // A drawn line in two parts: up to its next to last point, and the stretch from there to the last one.
  const lastStretch = (d) => { const cut = Math.max(d.lastIndexOf('C'), d.lastIndexOf('L')); return [d.slice(0, cut), `M${d.slice(0, cut).match(/[^A-Z,]+,[^A-Z,]+$/)[0]}${d.slice(cut)}`]; };
  Object.assign(UI, { unfinished, yearName, lastStretch }); // explore.js marks its lines the same way

  // ------------------------------------------------------------ a plate of 100 wells
  // fills: 100 class names. Wells that change flip over in a wave from the top left: `wave` gives the delay of each.
  function plate(el, fills, wave = (i) => ((i % 10) + Math.floor(i / 10)) * 5) {
    if (!el.__wells) {
      el.__wells = d3.range(100).map(() => { const well = mk('span', 'well'); well.append(mk('i')); return well; });
      el.replaceChildren(...el.__wells);
    }
    el.__wells.forEach((well, i) => {
      if (well.dataset.k === fills[i]) return;
      const dot = well.firstChild;
      const delay = ms(1) ? wave(i) : 0;
      well.dataset.k = fills[i];
      dot.getAnimations().forEach((a) => a.cancel());
      if (!ms(1)) { dot.className = `b-${fills[i]}`; return; }
      const was = dot.className && dot.className !== 'b-empty'; // an empty well has nothing to flip away
      dot.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: was ? 140 : 0, delay, fill: 'both', easing: 'ease-in' }).onfinish = () => {
        dot.className = `b-${well.dataset.k}`;
        dot.getAnimations().forEach((a) => a.cancel());
        dot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
      };
    });
  }
  const inked = (n) => d3.range(100).map((i) => (i < n ? 'ink' : 'empty')); // the first n are filled
  // How many of 100 had each result, in this order. The one that is also given in words, `said`, keeps its rounded share and
  // the other two fill up the rest, so a picture and the text beside it always give the same number.
  const KINDS = ['only', 'plus', 'missing'];
  const outOf100 = (t, said) => {
    const [a, b] = KINDS.filter((k) => k !== said), both = t[a] + t[b];
    const n = Math.round((t[said] / (t[said] + both)) * 100), first = both ? Math.round((t[a] / both) * (100 - n)) : 0;
    const of = { [said]: n, [a]: first, [b]: 100 - n - first };
    return KINDS.map((k) => of[k]);
  };

  // ------------------------------------------------------------ findings: one at a time
  const SIZED = ['story_line', 'story_record', 'story_pads'];
  tabs('finding', 'opioids', (which) => {
    document.querySelectorAll('[data-finding]').forEach((panel) => {
      panel.hidden = panel.dataset.finding !== which;
      if (!panel.hidden && ms(1)) panel.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    });
    SIZED.forEach((name) => dash.draw(name)); // a hidden chart has no width, so it is drawn when first shown
  });

  dash.draw('story_stat', (el) => {
    const rows = get('site_story');
    if (!rows) return;
    const r0 = (v) => Math.round(v);
    const find = (test) => rows.filter(test).pop();
    const v = {
      opioids: () => { const h = find((r) => r.story === 'heroin'); return { west_pct: r0(h.west_fentanyl_pct), rest_pct: r0(h.rest_fentanyl_pct) }; },
      pills: () => ({ xanax: r0(find((r) => r.drug === 'Xanax').missing_pct), adderall: r0(find((r) => r.drug === 'Adderall').missing_pct) }),
      mdma: () => { const d = find((r) => r.story === 'mdma'); return { pct: r0(d.only_pct), year: yearName(d.year) }; },
      cocaine: () => ({ pct: r0(find((r) => r.story === 'cocaine_all').only_pct) }),
      ketamine: () => ({ pct: r0(find((r) => r.story === 'ketamine_all').only_pct) }),
      fentanyl: () => { const d = find((r) => r.story === 'fentanyl' && r.drug === 'Opioids'); return { opioid_pct: r0((d.fentanyl_n / d.n) * 100) }; },
      tusi: () => { const t = find((r) => r.story === 'tusi'); return { n: t.n, cocaine_n: t.found.find((f) => f.substance === 'Cocaine').n }; },
    }[el.dataset.story]();
    el.textContent = fill(COPY.findings.tabs[el.dataset.story].stat, v);
  });

  // ------------------------------------------------------------ findings: words
  const SHORT = { Methylsulfonylmethane: 'MSM' };
  dash.draw('story_text', (el) => {
    const rows = get('site_story');
    if (!rows) return;
    const which = el.dataset.story;
    const r0 = (v) => Math.round(v);
    // How a cut went from its worst year to the latest one, and if it has clearly come back since its lowest, that too.
    const course = (years, pct) => {
      const peak = d3.greatest(years, pct);
      const last = years[years.length - 1];
      const low = d3.least(years.filter((r) => r.year >= peak.year), pct);
      return fill(pct(last) - pct(low) >= 5 ? COPY.findings.fell_then_rose : COPY.findings.fell,
        { peak_pct: r0(pct(peak)), peak_year: peak.year, low_pct: r0(pct(low)), low_year: low.year, last_pct: r0(pct(last)), last_year: yearName(last.year) });
    };
    let v = {};
    if (which === 'opioids') {
      const h = rows.find((r) => r.story === 'heroin');
      v = { since_year: h.year, rest_n: num(h.rest_n), rest_fentanyl_pct: r0(h.rest_fentanyl_pct), rest_heroin_pct: r0(h.rest_heroin_pct), west_n: num(h.west_n), west_heroin_pct: r0(h.west_heroin_pct), west_fentanyl_pct: r0(h.west_fentanyl_pct) };
    } else if (which === 'all_opioids') {
      const x = rows.find((r) => r.story === 'xylazine');
      v = { from_year: x.from_year, from_pct: r0(x.from_pct), to_year: yearName(x.to_year), to_pct: r0(x.to_pct), medetomidine_from_pct: r0(x.medetomidine_from_pct), medetomidine_to_pct: r0(x.medetomidine_to_pct) };
    } else if (which === 'pills') {
      const [x, a] = ['Xanax', 'Adderall'].map((d) => rows.find((r) => r.drug === d));
      const benzo = /azolam|azepam/i.test(x.instead[0].substance) ? ', a similar drug that isn’t an approved medicine' : '';
      v = {
        xanax_year: x.year, xanax_place: x.top.place, xanax_place_pct: r0(x.top.missing_pct), xanax_others_pct: r0(x.others.missing_pct),
        xanax_missing_pct: r0(x.missing_pct), xanax_n: num(x.n), xanax_top: x.instead[0].substance.toLowerCase() + benzo,
        adderall_missing_pct: r0(a.missing_pct), adderall_n: num(a.n), adderall_top_n: num(a.instead[0].n), adderall_top: a.instead[0].substance.toLowerCase(),
      };
    } else if (which === 'cocaine') {
      const years = rows.filter((r) => r.story === 'cocaine');
      const all = rows.find((r) => r.story === 'cocaine_all');
      const top = all.cuts[0].substance;
      v = {
        since_year: all.year, n: num(all.n), contained_pct: r0(all.contained_pct), only_pct: r0(all.only_pct),
        cut_top: top.toLowerCase() + (top === 'Levamisole' ? ', a livestock dewormer' : ''), cut_course: course(years, (r) => r.cuts[top]),
        fentanyl_n: num(all.fentanyl_n), fentanyl_place: all.fentanyl_place, fentanyl_place_n: num(all.fentanyl_place_n),
      };
    } else if (which === 'ketamine') {
      const years = rows.filter((r) => r.story === 'ketamine');
      const all = rows.find((r) => r.story === 'ketamine_all');
      v = {
        since_year: all.year, contained_pct: r0(all.contained_pct), only_pct: r0(all.only_pct), cut: SHORT[all.cut] ? `${SHORT[all.cut]}, a joint supplement` : all.cut.toLowerCase(),
        cut_course: course(years, (r) => r.cut_pct),
      };
    } else if (which === 'fentanyl') {
      const of = (drug) => rows.find((r) => r.story === 'fentanyl' && r.drug === drug);
      const [op, co, md] = [of('Opioids'), of('Cocaine / crack'), of('MDMA / ecstasy')];
      v = {
        year: op.year, opioid_pct: r0((op.fentanyl_n / op.n) * 100), cocaine_n: num(co.fentanyl_n), cocaine_total: num(co.n),
        cocaine_place: co.place, cocaine_place_n: num(co.place_n), mdma_n: num(md.fentanyl_n), mdma_total: num(md.n),
      };
    } else if (which === 'tusi') {
      const t = rows.find((r) => r.story === 'tusi');
      const count = (s) => t.found.find((f) => f.substance === s).n;
      v = { n: num(t.n), ketamine_n: count('Ketamine'), mdma_n: count('MDMA'), named_n: count('2C-B'), cocaine_n: count('Cocaine') };
    } else {
      const md = rows.filter((r) => r.story === 'mdma');
      v = { first_pct: r0(md[0].only_pct), first_year: md[0].year, last_pct: r0(md[md.length - 1].only_pct), last_year: yearName(md[md.length - 1].year) };
    }
    rich(el, COPY.findings[which].body, v);
  });

  // ------------------------------------------------------------ findings: heroin in the West and in the rest of the US
  // Both plates fill at one pace, a dot at a time, so the West stops early while the other one goes on. The count under each
  // is the number of dots lit so far.
  let filled = 0; // when both are done. The line below them waits for that before it plays
  dash.draw('story_heroin', (el) => {
    const h = (get('site_story') || []).find((r) => r.story === 'heroin');
    if (!h || el.__drawn) return;
    el.__drawn = true;
    const halves = ['west', 'rest'].map((part) => {
      const box = el.querySelector(`[data-part="${part}"]`), n = Math.round(h[`${part}_fentanyl_pct`]);
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', `${n} ${COPY.findings.opioids[part]}`); // read aloud, it is never still counting
      return { n, dots: box.querySelector('.plate'), count: box.querySelector('b') };
    });
    const show = (most) => halves.forEach(({ n, dots, count }) => {
      const lit = Math.min(n, Math.floor(most));
      plate(dots, inked(lit), () => 0);
      count.textContent = lit;
    });
    if (!ms(1)) { show(100); return; }
    show(0);
    once(el, () => {
      const pace = ms(12);
      if (!pace) { show(100); return; }
      filled = performance.now() + 100 * pace;
      const clock = d3.timer((t) => { show(t / pace); if (t >= 100 * pace) clock.stop(); });
    }, 0.75);
  });

  // ------------------------------------------------------------ findings: a line you scrub, and its plate
  const byOutcome = (d) => outOf100({ only: d.only_pct, plus: d.plus_pct, missing: d.missing_pct }, 'only').flatMap((n, i) => Array(n).fill(KINDS[i]));
  const RESULTS = Object.fromEntries(KINDS.map((k) => [k, LABEL[k]])); // what is counted under a plate
  const LINES = {
    opioids: { title: COPY.findings.all_opioids.title, tall: 276, series: [{ key: 'fentanyl_pct', label: 'Fentanyl', cls: 'ink', area: true }, { key: 'xylazine_pct', label: 'Xylazine', cls: 'soft' }], cap: 'plate_opioids', fills: (d) => inked(Math.round(d.fentanyl_pct)), key: { ink: COPY.findings.had_fentanyl } },
    mdma: { series: [{ key: 'only_pct', label: LABEL.only, cls: 'only', area: true }], cap: 'plate_mdma', fills: byOutcome, key: RESULTS },
    // One line at a time: `shown` holds the picked substance's share, and glides when the pick changes.
    cocaine: { series: [{ key: 'shown', label: '', cls: 'plus', area: true }], cap: 'plate_cocaine', fills: byOutcome, key: RESULTS, top: 30, step: 10 },
    ketamine: { series: [{ key: 'only_pct', label: COPY.findings.ketamine_only, cls: 'only', area: true }, { key: 'cut_pct', label: '', cls: 'plus' }], cap: 'plate_ketamine', fills: byOutcome, key: RESULTS },
  };

  // Which substance the cocaine line shows. The buttons carry its share across all the years shown.
  let cut = '';
  dash.draw('story_cuts_label', (el) => {
    const all = (get('site_story') || []).find((r) => r.story === 'cocaine_all');
    if (all) el.textContent = fill(COPY.findings.cuts_label, { year: all.year });
  });
  dash.draw('story_cuts', (el) => {
    const all = (get('site_story') || []).find((r) => r.story === 'cocaine_all');
    if (!all || el.firstChild) return;
    cut = cut || all.cuts[0].substance;
    el.replaceChildren(...all.cuts.map(({ substance, pct }) => {
      const b = mk('button');
      b.type = 'button';
      b.append(mk('b', '', `${Math.round(pct)}%`), document.createTextNode(` ${substance}`));
      b.setAttribute('aria-pressed', String(substance === cut));
      b.addEventListener('click', () => {
        if (cut === substance) return;
        cut = substance;
        [...el.children].forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        const chart = document.querySelector('[data-draw="story_line"][data-story="cocaine"]');
        if (chart.__pick) chart.__pick(substance);
      });
      return b;
    }));
  });

  dash.draw('story_line', (el) => {
    const story = el.dataset.story;
    const rows = (get('site_story') || []).filter((r) => r.story === story);
    if (!rows.length) return;
    const width = el.clientWidth;
    if (!width || el.__w === width) return;
    el.__w = width;
    const { title = COPY.findings[story].title, series, cap, fills, key, top = 100, step = 50, tall = 330 } = LINES[story];
    if (story === 'cocaine') {
      cut = cut || Object.keys(rows[0].cuts)[0];
      series[0].label = cut;
      rows.forEach((d) => { d.shown = d.cuts[cut]; });
    }
    if (story === 'ketamine') {
      const all = get('site_story').find((r) => r.story === 'ketamine_all');
      series[1].label = fill(COPY.findings.ketamine_cut, { cut: SHORT[all.cut] || all.cut.toLowerCase() });
    }
    const last = rows[rows.length - 1], going = last.year === unfinished(); // is its last year still going?
    const m = { t: 26, r: 14, b: going ? 45 : 30, l: 40 };
    const height = (window.innerWidth > 640 ? tall : 250) + m.b;
    const x = d3.scaleLinear(d3.extent(rows, (d) => d.year), [m.l + 8, width - m.r]);
    const y = d3.scaleLinear([0, top], [height - m.b, m.t]);
    const svg = d3.create('svg').attr('width', width).attr('height', height).attr('class', 'svg');
    const clip = `clip-${story}`;
    const clipRect = svg.append('clipPath').attr('id', clip).append('rect').attr('width', 0).attr('height', height + 20).attr('y', -10);

    const grid = svg.append('g').attr('class', 'grid');
    d3.range(0, top + 1, step).forEach((v) => {
      grid.append('line').attr('x1', m.l).attr('x2', width).attr('y1', y(v)).attr('y2', y(v));
      grid.append('text').attr('x', m.l - 8).attr('y', y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(`${v}%`);
    });
    const every = Math.ceil(rows.length / Math.max(2, Math.floor((width - m.l) / 44)));
    const ticks = svg.append('g').attr('class', 'ticks').selectAll('text').data(rows.filter((d, i) => (rows.length - 1 - i) % every === 0)).join('text')
      .attr('x', (d) => x(d.year)).attr('y', height - m.b + 22).attr('text-anchor', (d) => (d === last ? 'end' : 'middle')).attr('dx', (d) => (d === last ? m.r : 0)).text((d) => d.year);
    if (going) ticks.filter((d) => d === last).append('tspan').attr('x', width).attr('dx', 0).attr('dy', 15).text(` ${COPY.findings.so_far_tick}`);

    const curve = d3.curveMonotoneX;
    const line = (value) => { const path = d3.line((d) => x(d.year), (d) => y(value(d))).curve(curve)(rows); return going ? lastStretch(path) : [path]; };
    const drawLine = (g, cls, key, value) => line(value).forEach((part, i) => g.append('path').attr('class', `line s-${cls}${i ? ' is-so-far' : ''}`).attr('data-key', key).attr('d', part));
    if (story === 'cocaine') { // the other substances, faint, for scale
      const g = svg.append('g').attr('class', 'rest');
      Object.keys(rows[0].cuts).forEach((c) => drawLine(g, 'soft', c, (d) => d.cuts[c]));
    }
    [false, true].forEach((lit) => { // a faint full line, and the lit part up to the playhead
      const g = svg.append('g').attr('class', lit ? 'lit' : 'dim').attr('clip-path', lit ? `url(#${clip})` : null);
      series.forEach((s) => {
        if (s.area && lit) g.append('path').attr('class', `area f-${s.cls}`).attr('data-key', s.key).attr('d', d3.area((d) => x(d.year), y(0), (d) => y(d[s.key])).curve(curve)(rows));
        drawLine(g, s.cls, s.key, (d) => d[s.key]);
      });
    });

    const head = svg.append('g').attr('class', 'playhead').attr('tabindex', 0).attr('role', 'slider')
      .attr('aria-label', title).attr('aria-valuemin', rows[0].year).attr('aria-valuemax', last.year);
    head.append('line').attr('y1', m.t - 8).attr('y2', height - m.b);
    head.append('rect').attr('class', 'grip').attr('x', -9).attr('y', height - m.b - 9).attr('width', 18).attr('height', 18).attr('rx', 9);
    const dots = series.map((s) => {
      const g = head.append('g').attr('class', 'mark');
      g.append('circle').attr('r', 5.5).attr('class', `f-${s.cls}`);
      return { s, g, text: g.append('text') };
    });

    const plateEl = document.querySelector(`[data-story-plate="${story}"]`);
    const capEl = document.querySelector(`[data-story-cap="${story}"]`);
    const keyEl = document.querySelector(`[data-story-key="${story}"]`);
    let at = -1;
    const ends = [x(rows[0].year), x(last.year)];
    // How high each line runs at every pixel, so the marks can sit on it and the labels can keep clear of it.
    const trace = (value) => {
      const high = new Float32Array(width + 2).fill(NaN);
      let px = 0, py = 0;
      const bend = (a, b, c, d, e, f) => { // one piece of the curve. It moves evenly from left to right
        for (let i = Math.ceil(px); i <= e; i += 1) { const t = (i - px) / (e - px), u = 1 - t; high[i] = u ** 3 * py + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f; }
        [px, py] = [e, f];
      };
      const pencil = { moveTo: (a, b) => { [px, py] = [a, b]; }, lineTo: (e, f) => bend(0, py + (f - py) / 3, 0, f - (f - py) / 3, e, f), bezierCurveTo: bend, closePath() {} };
      d3.line((d) => x(d.year), (d) => y(value(d))).curve(curve).context(pencil)(rows);
      return high;
    };
    const traceAll = () => series.map((s) => trace((d) => d[s.key]));
    let traces = traceAll();
    const faint = story === 'cocaine' ? Object.keys(rows[0].cuts).map((c) => trace((d) => d.cuts[c])) : [];
    const heightAt = (high, px) => { const i = Math.floor(px), rest = px - i; return rest && i < ends[1] ? high[i] * (1 - rest) + high[i + 1] * rest : high[i]; };
    // Where a label goes, as a distance from its mark: over the mark, or as close to that as it can be without a line
    // behind it. Faint lines count for less. `above` is where the label of the line above sits, since the labels keep the
    // order of the lines.
    const place = (px, yy, wide, right, above) => {
      const from = Math.ceil(Math.max(ends[0], right ? px - 13 - wide : px + 7)), to = Math.min(ends[1], right ? px - 7 : px + 13 + wide);
      let best = -10, least = Infinity;
      const behind = (high, v) => { let n = 0; for (let i = from; i <= to; i += 1) if (high[i] > v - 16 && high[i] < v + 8) n += 1; return n; };
      const tryAt = (dy, away) => {
        const v = yy + dy;
        if (v < Math.max(m.t + 2, above + 17) || v > height - m.b - 5) return;
        let cost = away * 0.35;
        traces.forEach((high) => { cost += behind(high, v); });
        faint.forEach((high) => { const n = behind(high, v); cost += n && 4 + n * 0.15; });
        if (cost < least) [best, least] = [dy, cost];
      };
      for (let k = 0; k <= 96; k += 2) { tryAt(-10 - k, k); tryAt(k + 18, k + 16); }
      return best;
    };
    const widths = new Map(); // of the labels, measured once each
    const widthOf = (text) => {
      const name = text.text();
      if (!widths.get(name)) widths.set(name, text.node().getComputedTextLength());
      return widths.get(name) || name.length * 7;
    };
    const moveTo = (px) => {
      px = Math.max(ends[0], Math.min(ends[1], px));
      el.__px = px;
      clipRect.attr('width', px);
      head.attr('transform', `translate(${px},0)`);
      const i = d3.leastIndex(rows, (d) => Math.abs(x(d.year) - px));
      const d = rows[i];
      const right = px > width - 40 - 7 * d3.max(series, (s) => s.label.length); // no room left for the labels
      let above = -Infinity; // where the label before this one sits
      dots.forEach(({ s, g, text }, k) => {
        const yy = Math.abs(x(d.year) - px) < 1 ? y(d[s.key]) : heightAt(traces[k], px);
        g.attr('transform', `translate(0,${yy})`);
        text.attr('text-anchor', right ? 'end' : 'start').attr('x', right ? -10 : 10).text(`${s.label} ${Math.round(d[s.key])}%`);
        const dy = place(px, yy, widthOf(text), right, above);
        text.style('transform', `translateY(${dy}px)`);
        above = yy + dy;
      });
      if (i !== at) {
        at = i;
        ticks.classed('is-on', (t) => t === d);
        head.attr('aria-valuenow', d.year).attr('aria-valuetext', `${yearName(d.year)}: ${series.map((s) => `${s.label} ${Math.round(d[s.key])}%`).join(', ')}, ${num(d.n)} samples`);
        capEl.textContent = fill(COPY.findings[cap], { year: yearName(d.year) });
        const dots100 = fills(d);
        plate(plateEl, dots100);
        keyEl.replaceChildren(...Object.keys(key).map((k) => {
          const li = mk('li');
          li.append(swatch(k), mk('b', '', dots100.filter((v) => v === k).length), document.createTextNode(` ${key[k]}`));
          return li;
        }));
      }
    };
    const glide = (i, time = 250, wait = 0) => {
      const from = el.__px;
      if (!ms(time)) { moveTo(x(rows[i].year)); return; }
      svg.transition('glide').delay(wait).duration(time).ease(time > 1000 ? d3.easeSinInOut : d3.easeCubicOut).tween('x', () => { const f = d3.interpolateNumber(from, x(rows[i].year)); return (t) => moveTo(f(t)); });
    };
    const stop = () => svg.interrupt('glide');
    const snap = () => glide(d3.leastIndex(rows, (d) => Math.abs(x(d.year) - el.__px)));

    svg.append('rect').attr('class', 'hit').attr('width', width).attr('height', height)
      .on('pointermove pointerdown', (ev) => { stop(); moveTo(d3.pointer(ev)[0]); })
      .on('pointerleave pointerup', snap);
    head.raise().on('keydown', (ev) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[ev.key];
      const to = ev.key === 'Home' ? 0 : ev.key === 'End' ? rows.length - 1 : step ? Math.max(0, Math.min(rows.length - 1, at + step)) : null;
      if (to == null) return;
      ev.preventDefault();
      stop();
      glide(to);
    });
    el.replaceChildren(svg.node());

    // Swap the line for another substance: the shape morphs and the playhead stays on its year.
    el.__pick = (name) => {
      const mix = rows.map((d) => d3.interpolateNumber(d.shown, d.cuts[name]));
      series[0].label = name;
      const area = d3.area((d) => x(d.year), y(0), (d) => y(d.shown)).curve(curve);
      const at01 = (t) => {
        rows.forEach((d, i) => { d.shown = mix[i](t); });
        traces = traceAll();
        svg.selectAll('.area[data-key="shown"]').attr('d', area(rows));
        const parts = line((d) => d.shown);
        svg.selectAll('.line[data-key="shown"]').attr('d', function () { return parts[Number(this.classList.contains('is-so-far'))]; });
        moveTo(el.__px);
      };
      svg.interrupt('pick');
      if (!ms(1)) { at01(1); return; }
      svg.transition('pick').duration(450).ease(d3.easeCubicInOut).tween('shape', () => at01);
    };

    if (el.__played || !ms(1)) moveTo(x(last.year));
    else {
      moveTo(x(rows[0].year));
      const play = () => glide(rows.length - 1, 3200, story === 'opioids' ? Math.max(0, filled - performance.now()) : 0);
      once(el, () => { el.__played = true; setTimeout(play, 40); }); // a moment later, so the heroin plates get to start first
    }
  });

  // ------------------------------------------------------------ findings: 100 pills
  const SHAPES = {
    // A scored "bar" and a round tablet, drawn around 0,0.
    Xanax: { w: 15, h: 40, gapX: 7, gapY: 10, body: (g) => { g.append('rect').attr('x', -7.5).attr('y', -20).attr('width', 15).attr('height', 40).attr('rx', 4.5); }, score: 'M-7.5 -10H7.5M-7.5 0H7.5M-7.5 10H7.5' },
    Adderall: { w: 22, h: 22, gapX: 5, gapY: 8, body: (g) => { g.append('circle').attr('r', 11); }, score: 'M-11 0H11' },
  };
  dash.draw('story_pills', (el) => {
    const pills = (get('site_story') || []).filter((r) => r.story === 'pills');
    if (!pills.length || el.firstChild) return;
    el.replaceChildren(...pills.map((p) => {
      const box = mk('figure', 'pillset');
      const counts = outOf100({ only: p.only_n, plus: p.plus_n, missing: p.missing_n }, 'missing');
      // Share the "not as sold" pills between the main stand-ins, the rest under "something else".
      const pool = [...p.standins, { substance: COPY.findings.pills_other, n: p.others_n }];
      const raw = hundred(pool.map((s) => s.n)).map((v) => (v * counts[2]) / 100);
      const got = raw.map(Math.floor);
      d3.range(raw.length).sort((a, b) => (raw[b] - got[b]) - (raw[a] - got[a])).slice(0, counts[2] - d3.sum(got)).forEach((i) => { got[i] += 1; });
      const data = [...Array(counts[0]).fill({ k: 'only' }), ...Array(counts[1]).fill({ k: 'plus' }), ...pool.flatMap((s, i) => Array(got[i]).fill({ k: 'missing', s: s.substance }))];

      const cols = 20;
      const sh = SHAPES[p.drug];
      const cw = sh.w + sh.gapX;
      const ch = sh.h + sh.gapY;
      const svg = d3.create('svg').attr('class', 'pills').attr('viewBox', `0 0 ${cols * cw - sh.gapX} ${5 * ch - sh.gapY}`).attr('role', 'img')
        .attr('aria-label', `${fill(COPY.findings.pills_caption, { drug: p.drug })}: ${['only', 'plus', 'missing'].map((k, i) => `${counts[i]} ${LABEL[k]}`).join(', ')}`);
      const nodes = svg.selectAll('g').data(data).join('g').attr('class', (d) => `pill f-${d.k}`)
        .attr('transform', (d, i) => `translate(${Math.floor(i / 5) * cw + sh.w / 2},${(i % 5) * ch + sh.h / 2})`);
      const inner = nodes.append('g').attr('class', 'pill-in');
      sh.body(inner);
      inner.append('path').attr('class', 'score').attr('d', sh.score);
      const light = (test) => nodes.classed('is-off', (d) => (test ? !test(d) : false));
      hover(nodes, (ev, d) => {
        showTip(ev, d.s || LABEL[d.k], [], `${data.filter((o) => o.k === d.k && o.s === d.s).length} in 100`);
        light((o) => o.k === d.k && o.s === d.s);
      }, () => { light(null); hideTip(); });

      const key = mk('ul', 'legend');
      ['only', 'plus', 'missing'].forEach((k, i) => {
        const li = mk('li');
        li.append(swatch(k), mk('b', '', counts[i]), document.createTextNode(` ${LABEL[k]}`));
        li.addEventListener('pointerenter', () => light((d) => d.k === k));
        li.addEventListener('pointerleave', () => light(null));
        key.append(li);
      });
      const chips = mk('ul', 'chips');
      pool.forEach((s, i) => {
        if (!got[i]) return;
        const li = mk('li');
        li.append(mk('b', '', got[i]), document.createTextNode(` ${s.substance}`));
        li.addEventListener('pointerenter', () => light((d) => d.s === s.substance));
        li.addEventListener('pointerleave', () => light(null));
        chips.append(li);
      });
      box.append(mk('figcaption', '', fill(COPY.findings.pills_caption, { drug: p.drug })), svg.node(), key, chips);
      if (ms(1)) {
        inner.style('transform', 'scale(0)');
        once(box, () => inner.transition().duration(420).delay((d, i) => i * 7).ease(d3.easeBackOut).styleTween('transform', () => (t) => `scale(${t})`).on('end', function done() { this.style.transform = ''; }));
      }
      return box;
    }));
  });

  // ------------------------------------------------------------ findings: dots you can point at
  const sheet = (w, h, label) => {
    const canvas = mk('canvas'), ratio = fit(canvas, w, h), ctx = pen(canvas);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    ctx.scale(ratio, ratio);
    return { canvas, ctx };
  };
  // Each row's name and a small note: stacked beside the row, or on one line above it on a phone.
  const rowNames = (svg, rows, narrow, name, note) => {
    const text = svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'row-name').attr('dy', narrow ? 0 : '-0.1em').text(name);
    text.append('tspan').attr('class', 'row-note').attr('x', narrow ? null : 0).attr('dx', narrow ? 7 : null).attr('dy', narrow ? 0 : '1.25em').text(note);
    return text;
  };

  // ------------------------------------------------------------ findings: one record with a dot for each sample
  // Each drug has a slice as wide as its number of samples. The dots lie along the grooves, and the ones with fentanyl are
  // white, scattered through their slice, so the rest of the record stays dark. Pointing at a slice lights it up, and the dark
  // dots near the pointer with it.
  dash.draw('story_record', (el) => {
    const drugs = (get('site_story') || []).filter((r) => r.story === 'fentanyl');
    const W = el.clientWidth;
    if (!drugs.length || !W || el.__w === W) return;
    el.__w = W;
    const narrow = W < 600; // names go below the record instead of around it
    const R = narrow ? W / 2 : Math.min(278, (W - 200) / 2), size = Math.ceil(R * 2);
    const all = d3.sum(drugs, (d) => d.n), hole = 5; // grooves left open in the middle
    const grooves = Math.ceil(Math.sqrt(all / Math.PI + hole * hole)) + 1, pitch = R / (grooves + 0.4);
    // The first slice, by far the largest, is on the left, and the others follow clockwise on the right.
    let turn = Math.PI * (1 - drugs[0].n / all);
    const rnd = d3.randomLcg(0.29);
    const slices = drugs.map((d, i) => {
      const from = turn, to = from + (d.n / all) * 2 * Math.PI;
      turn = to;
      // As many dots on each groove as fit between the gaps on both sides, with the last few on the outermost ones.
      const rings = d3.range(hole, grooves).map((r) => ({ r, room: Math.max(0, (to - from) * r - 1.7) }));
      const fit = d.n / d3.sum(rings, (g) => g.room);
      rings.forEach((g) => { g.n = Math.floor(g.room * fit); });
      for (let k = rings.length - 1, left = d.n - d3.sum(rings, (g) => g.n); left > 0; k = k ? k - 1 : rings.length - 1) if (rings[k].room) { rings[k].n += 1; left -= 1; }
      const dots = rings.flatMap(({ r, n }) => d3.range(n).map((j) => { const at = from + 0.85 / r + ((j + 0.5) / n) * (to - from - 1.7 / r); return { at, x: R + Math.cos(at) * r * pitch, y: R + Math.sin(at) * r * pitch }; }));
      d3.shuffler(rnd)(d3.range(d.n)).slice(0, d.fentanyl_n).forEach((k) => { dots[k].hot = true; });
      return { ...d, i, from, to, dots, share: d.fentanyl_n / d.n };
    });

    const { canvas, ctx } = sheet(size, size, drugs.map((d) => fill(COPY.findings.records_label, { drug: brief(d.drug), n: num(d.fentanyl_n), total: num(d.n) })).join('. '));
    const ratio = canvas.width / size, [white, dull] = [css('--ink'), css('--none')];
    // Two pictures: the record at rest, and its dark dots as they look in a light.
    const picture = (fn) => { const c = mk('canvas'), g = pen(c); Object.assign(c, { width: canvas.width, height: canvas.height }); g.scale(ratio, ratio); fn(g); return c; };
    const dot = (g, { x, y }, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); };
    const rest = picture((g) => {
      slices.forEach((s) => {
        // The shine across a record, in a few steps so each can be painted in one go.
        const steps = d3.group(s.dots.filter((d) => !d.hot), (d) => Math.round(Math.abs(Math.cos(d.at + 0.95)) ** 14 * 6));
        g.fillStyle = dull;
        steps.forEach((ds, k) => { g.globalAlpha = 0.42 + k * 0.075; g.beginPath(); ds.forEach((d) => dot(g, d, pitch * 0.32)); g.fill(); });
        g.globalAlpha = 1; g.fillStyle = white; g.beginPath();
        // Where white is rare, each one is a little larger, so none is missed.
        s.dots.filter((d) => d.hot).forEach((d) => dot(g, d, s.share > 0.5 ? pitch * 0.39 : Math.max(1.25, pitch * 0.55)));
        g.fill();
      });
    });
    const lit = picture((g) => { g.fillStyle = css('--soft'); g.beginPath(); slices.forEach((s) => s.dots.forEach((d) => { if (!d.hot) dot(g, d, pitch * 0.36); })); g.fill(); });
    const glow = mk('canvas'), gg = pen(glow), reach = 58; // the patch of light around the pointer
    Object.assign(glow, { width: Math.ceil(reach * 2 * ratio), height: Math.ceil(reach * 2 * ratio) });
    const paint = (on = null, at = null) => {
      ctx.clearRect(0, 0, size, size);
      ctx.globalAlpha = on ? 0.3 : 1;
      ctx.drawImage(rest, 0, 0, size, size);
      ctx.globalAlpha = 1;
      if (!on) return;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(R, R); ctx.arc(R, R, R, on.from, on.to); ctx.closePath(); ctx.clip();
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(rest, 0, 0, size, size);
      ctx.restore();
      if (!at) return;
      const n = glow.width, fade = gg.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      [[0, 0.85], [0.45, 0.6], [1, 0]].forEach(([p, a]) => fade.addColorStop(p, `rgb(0 0 0 / ${a})`));
      gg.globalCompositeOperation = 'source-over'; gg.clearRect(0, 0, n, n);
      gg.drawImage(lit, -(at[0] - reach) * ratio, -(at[1] - reach) * ratio);
      gg.globalCompositeOperation = 'destination-in'; gg.fillStyle = fade; gg.fillRect(0, 0, n, n);
      ctx.drawImage(glow, at[0] - reach, at[1] - reach, reach * 2, reach * 2);
    };
    paint();

    // The names, as buttons, so they can be reached with a keyboard and tapped.
    const names = slices.map((s) => {
      const b = mk('button', 'slice');
      b.type = 'button';
      b.append(mk('b', '', brief(s.drug)), mk('span', '', fill(COPY.findings.count_of, { n: num(s.fentanyl_n), total: num(s.n) })));
      return b;
    });
    const light = (s, at) => { paint(s, at); names.forEach((b, i) => { b.classList.toggle('is-on', slices[i] === s); b.classList.toggle('is-off', Boolean(s) && slices[i] !== s); }); };
    const details = (ev, s) => showTip(ev, brief(s.drug), [[COPY.trend.tab_fentanyl, `${s.share < 0.01 ? (s.share * 100).toFixed(1) : Math.round(s.share * 100)}%`]], many(s.n));
    const rest_again = () => { light(null); hideTip(); };
    hover(d3.select(canvas), (ev) => {
      const at = d3.pointer(ev, canvas), far = Math.hypot(at[0] - R, at[1] - R);
      if (far > R + 4 || far < hole * pitch * 0.6) { rest_again(); return false; }
      const a = Math.atan2(at[1] - R, at[0] - R), s = slices.find((v) => [a, a + 2 * Math.PI].some((q) => q >= v.from && q < v.to));
      if (!s) { rest_again(); return false; }
      details(ev, s);
      light(s, at);
      return true;
    }, rest_again);
    names.forEach((b, i) => {
      hover(d3.select(b), (ev) => { details(ev, slices[i]); light(slices[i]); return true; }, rest_again);
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) light(slices[i]); });
      b.addEventListener('blur', () => light(null));
    });

    const disc = mk('div', 'disc');
    Object.assign(disc.style, { width: `${size}px`, height: `${size}px` });
    disc.append(canvas);
    el.className = `record${narrow ? ' is-narrow' : ''}`;
    el.replaceChildren(disc, ...(narrow ? [mk('div', 'slices')] : names));
    if (narrow) el.lastChild.append(...names);
    else {
      // Beside the edge of the record, at the middle of the slice. The largest is named at the top left, where there is room.
      const left = Math.max(0, Math.min(W - size - 118, 74));
      disc.style.marginLeft = `${left}px`;
      const h = names[0].offsetHeight, mid = slices.map((s, i) => R + Math.sin(i ? (s.from + s.to) / 2 : Math.PI * 1.27) * R);
      // Two on the right that are too close share the push apart.
      d3.range(9).forEach(() => d3.range(2, mid.length).forEach((i) => { const push = Math.max(0, mid[i - 1] + h + 9 - mid[i]) / 2; mid[i - 1] -= push; mid[i] += push; }));
      names.forEach((b, i) => {
        const near = Math.min(Math.abs(mid[i] - h / 2 - R), Math.abs(mid[i] + h / 2 - R)), rim = Math.sqrt(Math.max(0, R * R - near * near));
        b.style.top = `${mid[i] - h / 2}px`;
        b.style.left = `${left + R + (i ? rim + 13 : -rim - 13 - b.offsetWidth)}px`;
      });
    }

    if (el.__played || !ms(1)) return;
    canvas.style.opacity = 0;
    once(el, () => {
      el.__played = true;
      const sharp = canvas.style.imageRendering;
      Object.assign(canvas.style, { opacity: '', imageRendering: '' }); // smooth while it spins, sharp once it stops
      canvas.animate([{ transform: 'rotate(-420deg)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 2200, fill: 'backwards', easing: 'cubic-bezier(0.12, 0.7, 0.2, 1)' })
        .onfinish = () => { canvas.style.imageRendering = sharp; };
    }, 0.2);
  });

  // ------------------------------------------------------------ findings: a drum machine, a column for each sample
  // Slide the playhead across to play it: the pads in a column flash as it passes, and every column with the same mix stays lit.
  dash.draw('story_pads', (el) => {
    const t = (get('site_story') || []).find((r) => r.story === 'tusi');
    const W = el.clientWidth;
    if (!t || !W || el.__w === W) return;
    el.__w = W;
    const narrow = W < 560; // names go above the rows
    const left = narrow ? 0 : 112;
    const step = (W - left) / t.n;
    // The samples come as the number that had each mix.
    const samples = t.mixes.flatMap((m) => d3.range(m.n).map(() => ({ ...m, has: [...m.mix].map((v) => v === '1') })));
    const nameOf = (d) => t.found.filter((f, i) => d.has[i]).map((f) => f.substance).join(', ') || COPY.findings.pads_none;
    const pad = { w: step * 0.72, h: narrow ? 26 : 46 };
    const top = (i) => i * (pad.h + (narrow ? 30 : 11)) + (narrow ? 22 : 0);
    const foot = top(t.found.length - 1) + pad.h, height = foot + 26;
    const promised = (s) => ['2C-B', 'Cocaine'].includes(s);
    const svg = d3.create('svg').attr('class', 'svg').attr('width', W).attr('height', height).attr('role', 'group')
      .attr('aria-label', `${COPY.findings.pads_label} ` + t.found.map((f) => `${f.substance}: ${fill(COPY.findings.count_of, { n: f.n, total: t.n })}`).join(', '));
    const names = rowNames(svg, t.found, narrow, (f) => f.substance, (f) => fill(COPY.findings.count_of, { n: f.n, total: t.n }))
      .attr('y', (f, i) => (narrow ? top(i) - 8 : top(i) + pad.h / 2));
    const cols = svg.append('g').selectAll('g').data(samples).join('g').attr('class', 'beat').attr('transform', (d, i) => `translate(${left + i * step},0)`);
    t.found.forEach((f, i) => {
      const box = (sel, cls) => sel.append('rect').attr('class', cls).attr('y', top(i)).attr('width', pad.w).attr('height', pad.h).attr('rx', Math.min(2, pad.w / 3));
      box(cols, 'pad');
      box(cols.filter((d) => d.has[i]), `pad-lit f-${promised(f.substance) ? 'only' : 'missing'}`);
    });
    const node = cols.nodes();

    // The playhead, the same one as on the lines.
    const head = svg.append('g').attr('class', 'playhead').attr('tabindex', 0).attr('role', 'slider')
      .attr('aria-label', COPY.findings.tusi.title).attr('aria-valuemin', 1).attr('aria-valuemax', t.n);
    head.append('line').attr('y1', narrow ? 6 : -6).attr('y2', foot + 12);
    head.append('rect').attr('class', 'grip').attr('x', -9).attr('y', foot + 5).attr('width', 18).attr('height', 18).attr('rx', 9);
    let at = -1;
    const flash = (i) => { if (ms(1)) node[i].querySelectorAll('.pad-lit').forEach((r) => r.animate([{ fill: '#fff' }, { fill: getComputedStyle(r).fill }], { duration: 480, easing: 'ease-out' })); };
    const moveTo = (px) => {
      const x = Math.max(left, Math.min(W - 1, px)), i = Math.min(t.n - 1, Math.floor((x - left) / step)), was = at;
      head.attr('transform', `translate(${x},0)`);
      el.__at = (x - left) / (W - left);
      if (i === was) return samples[i];
      at = i;
      // However fast it moves, no column in between is skipped.
      if (was >= 0) d3.range(Math.min(i, was), Math.max(i, was) + 1).filter((k) => k !== was).forEach(flash); else flash(i);
      head.attr('aria-valuenow', i + 1).attr('aria-valuetext', `${nameOf(samples[i])}, ${many(samples[i].n)}`);
      return samples[i];
    };
    const light = (d) => cols.classed('is-off', (o) => Boolean(d) && o.mix !== d.mix);
    const away = () => { light(null); hideTip(); };
    const play = (ev) => {
      svg.interrupt('intro');
      const d = moveTo(d3.pointer(ev, svg.node())[0]);
      showTip(ev, nameOf(d), [], many(d.n));
      light(d);
      return true;
    };
    names.raise(); // in front of the playhead
    const touch = (fn) => (ev) => { if (ev.pointerType === 'touch') fn(ev); };
    svg.append('rect').attr('class', 'hit').attr('width', W).attr('height', height).call(hover, play, away)
      .on('pointermove.touch', touch(play)).on('pointerup.touch', touch((ev) => pinTip(ev, away))); // a finger can play it too
    head.on('keydown', (ev) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[ev.key];
      const to = ev.key === 'Home' ? 0 : ev.key === 'End' ? t.n - 1 : by ? Math.max(0, Math.min(t.n - 1, at + by)) : null;
      if (to == null) return;
      ev.preventDefault();
      svg.interrupt('intro');
      const d = moveTo(left + (to + 0.36) * step), box = head.node().getBoundingClientRect();
      light(d);
      showTip({ clientX: box.left + box.width / 2, clientY: box.top + 30 }, nameOf(d), [], many(d.n));
    }).on('blur', away);
    el.replaceChildren(svg.node());

    if (el.__played || !ms(1)) { moveTo(left + (el.__at ?? 0) * (W - left)); return; }
    // The first time, it plays by itself, once.
    svg.selectAll('.pad-lit').style('opacity', 0);
    moveTo(left);
    once(el, () => {
      el.__played = true;
      const show = (i) => d3.selectAll(node.slice(0, i + 1)).selectAll('.pad-lit').style('opacity', null);
      svg.transition('intro').duration(3400).ease(d3.easeLinear)
        .tween('play', () => (p) => { moveTo(left + p * (W - left)); show(at); })
        .on('end interrupt', () => show(t.n));
    });
  });

  // ------------------------------------------------------------ navigation
  const links = new Map([...document.querySelectorAll('.nav-links a')].map((a) => [a.hash.slice(1), a]));
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    links.forEach((l, id) => { if (id === e.target.id) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['top', ...links.keys()].forEach((id) => spy.observe(document.getElementById(id)));
  UI.onResize(SIZED);
})();
