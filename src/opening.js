/* The opening: 100 samples as a sound wave, lit by a mirror ball. Each bar is one sample, and each beam
   from the ball lands on one bar in that bar's color. Bar heights are for show and carry no data. */
(() => {
  const { COPY, CATS, brief, num, fill, mk, ms, get, hundred, roll, css, fit, pen } = UI;
  const KIND = ['only', 'plus', 'missing'];
  const COLOR = {};
  // How each group reads in "sold as ...".
  const PHRASE = { 'MDMA / ecstasy': 'MDMA', Opioids: 'fentanyl or another opioid', Psychedelics: 'LSD or another psychedelic', 'Benzodiazepines / sedatives': 'Xanax or another sedative', 'Cocaine / crack': 'cocaine', Stimulants: 'meth or another stimulant', 'Ketamine / dissociatives': 'ketamine or a similar drug' };
  const TAU = Math.PI * 2;
  const top = document.getElementById('top');
  const $ = (s) => top.querySelector(s);
  const canvas = $('canvas'), ctx = pen(canvas);
  const tally = Object.fromEntries(KIND.map((k) => [k, $(`.tally[data-k="${k}"]`)]));
  const bars = d3.range(100).map((i) => ({ i, k: '', was: '', mix: 1 }));
  let pick = '', counts = null;
  let w = 0, small = false, under = false, wave = null, ball = null, area = null, bar = null;
  let dpr = 1, most = 2; // canvas pixels for each CSS pixel, and the most to use: see `tune`
  let hung = 0, began = 0; // when the ball dropped in, and when the music started

  // ------------------------------------------------------------ where everything goes
  // The ball hangs beside the words, or under them where there is no room beside. Either way, nothing sits between it
  // and the bars, so all of its light can be seen.
  const within = (low, v, high) => Math.max(low, Math.min(high, v));
  const snap = (v) => Math.round(v * dpr) / dpr; // to the nearest line between two pixels
  function place() {
    const base = top.getBoundingClientRect();
    if (!base.width) return;
    w = base.width;
    small = w <= 760;
    under = w < 1000;
    const room = $('.room').getBoundingClientRect(), left = room.left - base.left, W = room.width, y = room.top - base.top;
    const words = $('.lede').getBoundingClientRect().right - base.left;
    const air = under ? within(150, room.height * 0.42, 260) : within(70, room.height * 0.27, 170); // for the light to cross
    wave = { x: left, w: W, y: y + air, h: room.height - air };
    if (under) {
      const r = within(32, air * 0.22, 58);
      ball = { r, x: left + W * 0.5, y: y + 22 + r };
    } else {
      const r = Math.min(96, wave.y * 0.29, W * 0.075);
      ball = { r, x: Math.max(left + W * 0.77, words + r + 40), y: wave.y * 0.42 };
    }
    // The canvas covers only the part that moves, so there is less to paint on each frame.
    dpr = Math.min(ms(1) ? most : 3, window.devicePixelRatio || 1);
    const from = under ? snap(y - 10) : 0;
    area = { y: from, h: y + room.height + 12 - from };
    canvas.style.top = `${from}px`;
    fit(canvas, w, area.h, dpr);
    dress();
    if (!counts) return;
    const el = KIND.map((k) => tally[k]);
    el.forEach((e) => { e.style.left = ''; });
    if (small) return;
    // Each count sits under its own bars, or as near as it fits.
    const [a, b, c] = el.map((e) => e.offsetWidth);
    const at = [0, counts[0], counts[0] + counts[1]].map((n) => (n / 100) * W), gap = 28;
    at[1] = Math.max(at[1], a + gap);
    at[2] = Math.min(Math.max(at[2], at[1] + b + gap), W - c);
    at[1] = Math.min(at[1], at[2] - b - gap);
    el.forEach((e, i) => { e.style.left = `${at[i]}px`; });
  }

  // The bars. Their sides sit exactly between two pixels, so they stay sharp at every screen size. The glow around a bar
  // is painted once for each color, at a few heights, and the nearest one is stretched to fit the bar on every frame.
  function dress() {
    KIND.forEach((k) => { COLOR[k] = css(`--${k}`); });
    const pitch = wave.w / 100, key = [pitch, wave.x, wave.h, dpr, ...KIND.map((k) => COLOR[k])].join();
    if (bar && bar.key === key) return;
    const width = Math.max(2, Math.round(Math.max(1.7, pitch * 0.41) * dpr)), reach = Math.round(within(3.4, pitch * 0.78, 10) * dpr); // in pixels
    const core = Math.max(2 - (width % 2), Math.floor(width * 0.12) * 2 + (width % 2)); // as odd or even as the bar, so it stays centered
    const size = width + 2 * reach, end = reach + Math.ceil(width / 2), mid = size / 2, half = Math.floor(mid);
    const heights = d3.range(5).map((n) => Math.max(1, Math.round((wave.h * dpr) / 1.8 ** n)));
    const glow = {};
    KIND.forEach((k) => {
      glow[k] = heights.map((long) => {
        const c = mk('canvas'), tall = 2 * end + long;
        Object.assign(c, { width: size, height: tall });
        const g = pen(c), soft = (grad) => { d3.range(11).forEach((q) => grad.addColorStop(q / 10, `rgb(0 0 0 / ${(1 - q / 10) ** 1.8})`)); return grad; };
        [[0, end], [end + long, end + long]].forEach(([y, at]) => { g.fillStyle = soft(g.createRadialGradient(mid, at, width / 2, mid, at, mid)); g.fillRect(0, y, size, end); }); // the round ends
        g.fillStyle = soft(g.createLinearGradient(reach, 0, 0, 0)); g.fillRect(0, end, half, long);
        g.fillStyle = soft(g.createLinearGradient(size - reach, 0, size, 0)); g.fillRect(half, end, size - half, long);
        g.globalCompositeOperation = 'source-in'; g.fillStyle = COLOR[k]; g.fillRect(0, 0, size, tall);
        return { c, long };
      });
    });
    bar = { key, pitch, glow, wide: size / dpr, end: end / dpr, reach: reach / dpr, w: width / dpr, core: core / dpr, x: bars.map((d) => snap(wave.x + (d.i + 0.5) * pitch - width / dpr / 2)) };
  }

  // Loudness at one bar: a few slow waves added together, quieter at the two ends.
  const loud = (i, t) => {
    const v = 0.5 + 0.26 * Math.sin(i * 0.47 + t * 1.9) * Math.sin(i * 0.11 - t * 0.7) + 0.2 * Math.sin(i * 1.31 - t * 2.6) + 0.17 * Math.sin(i * 0.23 + t * 1.1) + 0.12 * Math.sin(i * 2.17 + t * 3.1);
    return Math.min(1, Math.max(0.07, v * (0.3 + 0.7 * Math.sin(Math.PI * (0.06 + 0.88 * (i / 99))) ** 0.8)));
  };

  // ------------------------------------------------------------ painting
  // Shapes of the same color and brightness are painted together, which keeps slow phones smooth.
  const group = (levels = 40) => {
    const all = new Map();
    const path = (color, alpha) => {
      const step = Math.ceil(alpha * levels), id = color + step;
      if (!all.has(id)) all.set(id, { color, alpha: step / levels, path: new Path2D() });
      return all.get(id).path;
    };
    const fillAll = () => all.forEach((g) => { ctx.globalAlpha = g.alpha; ctx.fillStyle = g.color; ctx.fill(g.path); });
    return { path, fillAll };
  };
  // A bar with round ends. y0 and y1 are the middles of the two ends.
  const pill = (path, x, y0, y1, wide) => {
    const r = wide / 2;
    path.moveTo(x, y0); path.arc(x + r, y0, r, Math.PI, 0); path.lineTo(x + wide, y1); path.arc(x + r, y1, r, 0, Math.PI); path.closePath();
  };

  function paintBall({ x, y, r }, turn, t, calm) {
    const thread = Math.max(1, Math.round(dpr)) / dpr, high = under ? y - r - 26 : 0;
    const rope = ctx.createLinearGradient(0, y - r - 26, 0, y - r); // under the words, it fades up into the dark
    rope.addColorStop(0, under ? 'transparent' : '#4a4a58'); rope.addColorStop(1, '#4a4a58');
    ctx.fillStyle = rope; ctx.fillRect(snap(x - thread / 2), high, thread, y - r - high);
    ctx.fillStyle = '#08080b'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    const rows = small ? 9 : 13, glass = group(24), glint = group(16);
    for (let i = 0; i < rows; i += 1) {
      const la0 = -Math.PI / 2 + (i / rows) * Math.PI, la1 = la0 + (Math.PI / rows) * 0.88, la = (la0 + la1) / 2;
      const y0 = y + r * Math.sin(la0), y1 = y + r * Math.sin(la1), r0 = r * Math.cos(la0), r1 = r * Math.cos(la1), slant = Math.cos(la + 0.5);
      const cols = Math.max(5, Math.round(rows * 2 * Math.cos(la)));
      for (let j = 0; j < cols; j += 1) {
        const lo0 = ((j / cols + turn + i * 0.013) % 1) * TAU - Math.PI, lo1 = lo0 + (TAU / cols) * 0.88;
        if (lo0 < -Math.PI / 2 || lo1 > Math.PI / 2) continue;
        const s0 = Math.sin(lo0), s1 = Math.sin(lo1), seed = Math.abs(Math.sin(j * 12.9 + i * 78.2) * 43758.5) % 1;
        const mirror = (path) => { path.moveTo(x + r0 * s0, y0); path.lineTo(x + r0 * s1, y0); path.lineTo(x + r1 * s1, y1); path.lineTo(x + r1 * s0, y1); path.closePath(); };
        // now and then a mirror catches the color of one sample, and shows only that
        const wink = calm ? (seed > 0.8 ? 0.8 : 0) : Math.max(0, Math.sin(t * 1.4 + seed * 40)) ** 10;
        const k = wink > 0.03 && bars[Math.floor((seed * 731) % 100)].k;
        if (k) mirror(glint.path(COLOR[k], wink));
        // the rest reflect the room: nearly white where they face the lamp, nearly black where they face away
        const face = Math.max(0, Math.cos((lo0 + lo1) / 2 + 0.55) * slant), flash = Math.max(0, (face - 0.86) / 0.14) ** 2 * (seed > 0.4 ? 0.45 : 0.1);
        mirror(glass.path('#f1f2fa', Math.min(1, 0.07 + 0.74 * face ** 2.4 * (0.35 + 0.65 * seed) + flash) * (k ? 1 - wink : 1)));
      }
    }
    glass.fillAll();
    glint.fillAll();
    ctx.globalAlpha = 1;
  }

  function paint(now, dt) {
    const calm = !ms(1), t = calm ? 0 : now / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, -area.y * dpr);
    ctx.clearRect(0, area.y, w, area.h + 1);
    // The ball drops in once the numbers are ready, so loading them never makes it stutter.
    if (!hung && (counts || now > 5000)) hung = now;
    if (!hung) return;
    const drop = calm ? 1 : d3.easeBackOut.overshoot(0.9)(Math.min(1, (now - hung) / 900));
    const b = { ...ball, y: ball.y - (1 - drop) * (under ? 20 : ball.y + ball.r + 4) };
    const turn = t * 0.03;
    const age = calm ? 99 : began ? (now - began) / 1000 : 0;

    if (counts) {
      const mid = wave.y + wave.h / 2, solid = group(), cores = group(16), shine = [];
      const add = (k, a, c, x, half, beam, sweep) => {
        const y0 = mid - half, y1 = mid + half;
        ctx.globalAlpha = a * beam; ctx.fillStyle = COLOR[k]; // its beam goes down now, under everything else
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(c - bar.pitch * 0.33, y0); ctx.lineTo(c + bar.pitch * 0.33, y0); ctx.fill();
        pill(solid.path(COLOR[k], a), x, y0, y1, bar.w);
        if (sweep > 0.12) {
          pill(cores.path('#fff', a * 0.5 * sweep ** 1.5), c - bar.core / 2, y0, y1, bar.core);
          shine.push([bar.glow[k], a * 0.55 * (sweep - 0.08), x - bar.reach, y0, y1]);
        }
      };
      bars.forEach((d) => {
        d.mix = calm ? 1 : Math.min(1, d.mix + dt * 2);
        const rise = calm ? 1 : d3.easeCubicOut(Math.max(0, Math.min(1, (age - 0.25 - d.i * 0.009) * 1.5)));
        const level = loud(d.i, t * 0.75) * rise, half = Math.max(1, (wave.h / 2 - 4) * level), x = bar.x[d.i], c = x + bar.w / 2;
        // A band of light sweeps over the bars as the ball turns, with a finer flicker inside it. Its beams brighten,
        // and the bars they land on glow.
        const sweep = calm ? 0.5 : (0.5 + 0.5 * Math.sin(d.i * 0.085 - t * 1.1)) ** 2 * (0.75 + 0.25 * Math.sin(d.i * 0.9 + t * 2.3));
        const beam = rise * (0.05 + (0.08 + 0.46 * sweep) * Math.sqrt(level));
        if (d.was && d.mix < 1) add(d.was, 1 - d.mix, c, x, half, beam, sweep);
        if (d.k && d.mix > 0) add(d.k, d.mix, c, x, half, beam, sweep);
      });
      ctx.imageSmoothingEnabled = false; // the glow is already one pixel to one across
      shine.forEach(([pics, a, x, y0, y1]) => {
        ctx.globalAlpha = a;
        let n = 0; // from tallest to shortest, the last one that is still tall enough
        while (n < pics.length - 1 && pics[n + 1].long >= (y1 - y0) * dpr) n += 1;
        ctx.drawImage(pics[n].c, x, y0 - bar.end, bar.wide, y1 - y0 + 2 * bar.end);
      });
      solid.fillAll();
      cores.fillAll();
      ctx.globalAlpha = 1;
    }
    paintBall(b, turn, t, calm);
  }

  // ------------------------------------------------------------ as sharp as the device can keep up with
  // It starts at 2 canvas pixels per CSS pixel, or fewer on a plainer screen. Once the entrance is over it uses all the
  // screen has, if frames come fast enough, and steps down whenever they come slowly.
  let gaps = [], slow = 0, raised = false, trial = null, roof = 3;
  function tune(gap) {
    if (!roof || !began || performance.now() - began < 2200 || gap > 300) return;
    gaps.push(gap);
    if (gaps.length < (raised ? 14 : 45)) return; // right after a step up, a quick look is enough to see a device struggle
    const pace = d3.mean(gaps.slice(6).sort(d3.ascending).slice(0, -3)); // without the odd hiccup
    const use = (to) => { most = to; place(); }, less = [2, 1.5, 1].find((s) => s < dpr - 0.01 && s >= (small ? 1.5 : 1));
    const helped = !trial || pace < trial.pace * 0.94;
    gaps = [];
    // If a step down made no difference, the pixels were not the problem (a phone saving power, for one): undo it, and stop.
    if (!helped) { roof = 0; use(trial.from); return; }
    trial = null;
    slow = pace > 20 ? slow + 1 : 0;
    // One slow stretch is enough, except in the first seconds: drawing the charts further down slows a couple of them,
    // so it then takes three in a row.
    const early = performance.now() - began < 7000 && !raised;
    if (less && slow > (early ? 2 : 0)) { trial = { from: most, pace }; roof = less; slow = 0; raised = false; use(less); return; }
    raised = pace < 18.2 && dpr < Math.min(roof, window.devicePixelRatio) - 0.01;
    if (raised) use(3);
  }

  // ------------------------------------------------------------ it plays only while it can be seen
  let raf = 0, last = 0, seen = false;
  const loop = (now) => {
    raf = 0;
    if (!seen || !ball) return;
    paint(now, Math.min(0.05, (now - last) / 1000));
    if (ms(1)) tune(now - last);
    last = now;
    if (ms(1)) raf = requestAnimationFrame(loop);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const settle = () => { place(); wake(); };
  new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen) settle(); }).observe(canvas);
  const sizes = new ResizeObserver(settle); // also catches the font arriving
  [top, $('.room'), $('.lede'), ...Object.values(tally)].forEach((e) => sizes.observe(e));

  // ------------------------------------------------------------ the numbers and the drug names
  // For the light on the rest of the page (light.js): where the ball hangs, how bright its light is by now, and the bars.
  // It comes on as the ball drops in, or is simply on if the reader starts further down and doesn't see that.
  UI.stage = () => (ball && (hung || !seen) ? { x: ball.x, y: top.offsetTop + ball.y, r: ball.r, lit: ms(1) && hung ? Math.min(1, (performance.now() - hung) / 1600) : 1, bars } : null);

  dash.draw('opening', () => {
    const d = (get('plates') || []).find((x) => x.category === pick);
    if (!d) return;
    counts = hundred([d.only, d.plus, d.missing]);
    const kinds = KIND.flatMap((k, i) => Array(counts[i]).fill(k));
    bars.forEach((x, i) => { if (x.k !== kinds[i]) Object.assign(x, { was: x.k, k: kinds[i], mix: x.k ? 0 : 1 }); });
    if (!began) began = performance.now();
    $('.cap').textContent = pick ? fill(COPY.hero.plate_drug, { drug: PHRASE[pick] }) : COPY.hero.plate_all;
    KIND.forEach((k, i) => roll(tally[k].querySelector('b'), counts[i], num, 900));
    const choose = $('.choose');
    if (!choose.firstChild) choose.append(...['', ...CATS.filter((c) => c !== 'Other' && c !== 'Not specified')].map((c) => {
      const b = mk('button', '', c ? brief(c) : 'All');
      b.type = 'button';
      b.dataset.category = c;
      b.addEventListener('click', () => { if (pick !== c) { pick = c; dash.draw('opening'); } });
      return b;
    }));
    [...choose.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.category === pick)));
    settle();
  });
})();
