/* Pill logos: how much MDMA was in pills with the same logo. A row for each logo and a dot for each pill, placed by weight. */
(() => {
  const { COPY, num, fill, rich, mk, ms, css, fit, pen, get, showTip, hideTip, hover, closest, once } = UI;

  // The MDMA weighed in each pill, by logo. Under 5 mg is a trace in a pill of something else. Skulls are as common
  // as some of these, but they are several different designs.
  dash.calc('logos', {
    inputs: ['samples', 'classified'],
    title: 'MDMA by pill logo',
    description: 'From every source: the MDMA weighed in pills with the ten most common logos.',
    fn: (samples, classified) => {
      const raw = new Map(samples.map((s) => [s.id, s]));
      const subsOf = (r) => r.substances.split('; ').filter(Boolean);
      const LOGOS = [['Punisher', /punisher/i], ['Philipp Plein', /plein/i], ['Red Bull', /red ?bull/i], ['Tesla', /tesla/i], ['Owl', /\beule|\bowl\b/i], ['Audi', /\baudi\b/i], ['Maserati', /maserati/i], ['Heineken', /heineken/i], ['Domino', /domino/i], ['Rolex', /rolex/i]];
      const mdmaIn = (r) => {
        const s = raw.get(r.id);
        const i = (s.substances || '').split(';').findIndex((x) => x.trim() === 'MDMA');
        const m = /^([\d.]+)\s*mg$/i.exec(i < 0 ? '' : ((s.amounts || '').split(';')[i] || '').trim());
        return m ? Number(m[1]) : 0;
      };
      const weighed = classified.filter((r) => ['Switzerland', 'Austria'].includes(r.place)).map((r) => ({ id: r.id, mg: mdmaIn(r), mixed: subsOf(r).some((s) => s !== 'MDMA' && !NEUTRAL.has(s)) })).filter((r) => r.mg >= 5);
      return LOGOS.map(([logo, re]) => ({ logo, pills: weighed.filter((r) => re.test(raw.get(r.id).sample_name || '')) })).filter((d) => d.pills.length)
        .sort((a, b) => b.pills.length - a.pills.length)
        .map((d) => ({ ...d, n: d.pills.length, min: d3.min(d.pills, (r) => r.mg), max: d3.max(d.pills, (r) => r.mg) }));
    },
  });

  // The line under the tab's name, and the text beside the chart. The most common logo comes first.
  const range = () => { const [d] = get('logos') || []; return d && { min: Math.round(d.min), max: Math.round(d.max) }; };
  dash.draw('logos_stat', (el) => { const v = range(); if (v) el.textContent = fill(COPY.logos.stat, v); });
  dash.draw('logos_text', (el) => { const v = range(); if (v) rich(el, COPY.logos.body, v); });

  // Each row's name and a small note: stacked beside the row, or on one line above it on a phone.
  const rowNames = (svg, rows, narrow, name, note) => {
    const text = svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'row-name').attr('dy', narrow ? 0 : '-0.1em').text(name);
    text.append('tspan').attr('class', 'row-note').attr('x', narrow ? null : 0).attr('dx', narrow ? 7 : null).attr('dy', narrow ? 0 : '1.25em').text(note);
    return text;
  };

  // Pills of about the same weight stack out from the middle of their row, so each logo looks like a sound wave.
  dash.draw('logos', (el) => {
    const logos = get('logos') || [];
    const W = el.clientWidth;
    if (!logos.length || !W || el.__w === W) return;
    el.__w = W;
    const HIGH = 120; // mg, where SaferParty starts to call a dose high
    const narrow = W < 560; // names go above the rows
    const left = narrow ? 0 : 112;
    const ratio = Math.min(3, window.devicePixelRatio || 1), snap = (v) => Math.round(v * ratio) / ratio;
    const size = snap(narrow ? 3 : 3.9); // whole pixels, so every dot is equally sharp
    const wide = Math.round(size * ratio * 0.84), round = wide / ratio, nudge = wide % 2 ? 0.5 / ratio : 0; // an odd one is centered in a pixel
    const x = d3.scaleLinear([0, d3.max(logos, (d) => d.max) + 8], [left + size, W - size]);
    let y = 34;
    const dots = [];
    logos.forEach((d) => {
      const stacks = d3.group(d.pills.slice().sort((a, b) => a.mixed - b.mixed || a.mg - b.mg), (p) => Math.round(x(p.mg) / size));
      const tall = d3.max(stacks.values(), (s) => s.length) * size;
      if (narrow) y += 18;
      d.mid = y + Math.max(narrow ? 0 : 38, tall) / 2;
      const mid = snap(d.mid);
      stacks.forEach((s, at) => s.forEach((p, i) => dots.push({ ...p, logo: d.logo, x: at * size + nudge, mid: mid + nudge, off: snap(((i % 2 ? 1 : -1) * Math.ceil(i / 2) - (s.length % 2 ? 0 : 0.5)) * size) })));
      d.top = y;
      y += Math.max(narrow ? 0 : 38, tall) + (narrow ? 12 : 8);
    });
    dots.forEach((p) => { p.y = p.mid + p.off; });
    const height = y + 22;
    const svg = d3.create('svg').attr('class', 'svg').attr('width', W).attr('height', height).attr('aria-hidden', 'true');
    const grid = svg.append('g').attr('class', 'grid').selectAll('g').data(x.ticks(narrow ? 4 : 8)).join('g').attr('transform', (v) => `translate(${x(v)},0)`);
    grid.append('line').attr('y1', 24).attr('y2', y);
    grid.append('text').attr('y', y + 18).attr('text-anchor', (v) => (v ? 'middle' : 'start')).text((v) => (v ? num(v) : '0 mg'));
    const line = svg.append('g').attr('class', 'high').attr('transform', `translate(${x(HIGH)},0)`);
    line.append('line').attr('y1', 0).attr('y2', y);
    line.append('text').attr('x', 8).attr('y', 11).text(fill(COPY.logos.line, { mg: HIGH }));
    rowNames(svg, logos, narrow, (d) => d.logo, (d) => fill(COPY.logos.count, { n: num(d.n) })).attr('y', (d) => (narrow ? d.top - 5 : d.mid));

    const canvas = mk('canvas'), sharp = fit(canvas, W, height), ctx = pen(canvas);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', logos.map((d) => `${d.logo}: ${Math.round(d.min)} to ${Math.round(d.max)} mg`).join(', '));
    ctx.scale(sharp, sharp);
    const color = [css('--only'), css('--plus')];
    const paint = (open) => { // open(x) is how far the wave has opened at x, from 0 to 1
      ctx.clearRect(0, 0, W, height);
      [false, true].forEach((mixed) => {
        ctx.fillStyle = color[Number(mixed)];
        ctx.beginPath();
        dots.forEach((p) => {
          if (p.mixed !== mixed) return;
          const g = open(p.x);
          if (!g) return;
          ctx.moveTo(p.x + round / 2, p.mid + p.off * g);
          ctx.arc(p.x, p.mid + p.off * g, round / 2, 0, 6.2832);
        });
        ctx.fill();
      });
    };

    // Point at a pill for its details, and ring it.
    const tree = d3.quadtree(dots, (d) => d.x, (d) => d.y), ring = mk('i', 'at');
    ring.hidden = true;
    let lit = null;
    const clear = () => { lit = null; ring.hidden = true; canvas.style.cursor = ''; hideTip(); };
    hover(d3.select(canvas), (ev) => {
      const at = d3.pointer(ev, canvas);
      const d = closest(tree.find(...at, 9), lit, at);
      if (!d) { clear(); return false; }
      showTip(ev, d.logo, [[COPY.logos.mg, `${d.mg} mg`]], d.mixed ? COPY.outcomes.plus : '');
      lit = d;
      ring.style.transform = `translate(${d.x}px, ${d.y}px)`;
      ring.hidden = false;
      canvas.style.cursor = 'pointer';
      return true;
    }, clear);
    el.replaceChildren(svg.node(), canvas, ring);

    if (el.__played || !ms(1)) { paint(() => 1); return; }
    once(el, () => {
      el.__played = true;
      const timer = d3.timer((time) => {
        const t = time / 1500;
        paint((at) => d3.easeCubicOut(Math.max(0, Math.min(1, t * 2 - at / W))));
        if (t >= 1) timer.stop();
      });
      setTimeout(() => { timer.stop(); paint(() => 1); }, 1700); // in case frames are paused
    }, 0.2);
  });

  UI.onResize(['logos']);
})();
