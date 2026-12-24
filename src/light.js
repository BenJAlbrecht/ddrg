/* The mirror ball's light on the whole page. Every mirror throws one soft spot at the wall behind the ball. The spots run in
   rows that bend around it, all at one calm speed, and get larger, softer and dimmer the further they are from it. They are
   mostly white. Patches of them have the colors of the 100 bars in the opening, since that is what the ball reflects. */
(() => {
  const { mk, ms } = UI;
  const TAU = Math.PI * 2, SCALE = 3; // the spots are soft, so they are drawn at a third of the size and scaled up
  const DARK = '#08080b', WHITE = [230, 232, 250];
  const WALL = 760; // from the ball to the wall, which sets how much the rows bend
  const SPEED = 0.019; // radians a second: about 15 pixels at the ball and 40 at the edge of the page
  let unit = 1; // the whole pattern shrinks with the ball, on phones
  const strength = (far) => 0.42 + 0.08 / (1 + (far / unit / 600) ** 2); // of the brightest spot this far from the ball
  const BEHIND_WORDS = 0.084; // the most light there may be behind words, so they always stand out at least 7 to 1
  const EDGE = 24, ROUGH = 16; // spots start to dim this far from words, on a map with one square for every 16 pixels

  // The same "random" number for the same mirror every time.
  const chance = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // Mirrors next to each other catch the same lamp, so colors come in patches. Gives a bar's number, or -1 for white.
  const lampOf = (i, j) => {
    const v = Math.sin(i * 0.9 + 1.7 * Math.sin(j * 0.31)) + Math.sin(j * 0.47 + i * 0.6 + 2) + (chance(i, j) - 0.5) * 0.9;
    return Math.abs(v) > 1.05 ? Math.floor(chance(Math.round(i / 3) + (v > 0 ? 50 : 0), Math.round(j / 4)) * 100) : -1;
  };
  const rows = [];
  for (let y = -420, i = 0; y < 12000; i += 1) {
    const n = Math.round(TAU / (0.118 * (1 + Math.max(0, Math.abs(y) - 250) / 1500)));
    rows.push({ y, mirrors: d3.range(n).map((j) => ({
      turn: ((j + (i % 2) / 2 + (chance(i, j) - 0.5) * 0.24) / n) * TAU, off: (chance(j, i) - 0.5) * (12 + Math.abs(y) * 0.012),
      size: 0.72 + chance(i + 9, j) * 0.56, bright: 0.24 + 0.76 * chance(i, j + 40) ** 1.5, bar: lampOf(i, j),
    })).filter((m, j) => chance(i + 3, j + 7) < 0.88) });
    y += 54 + Math.abs(y) * 0.042;
  }

  // One spot, on black: clear edges near the ball, a blur far from it. Each color is painted once.
  const pictures = new Map();
  const spot = (rgb, soft) => {
    const key = `${rgb}|${soft}`;
    if (!pictures.has(key)) {
      const n = 26, c = mk('canvas'), g = c.getContext('2d'), im = g.createImageData(n, n);
      c.width = c.height = n;
      for (let i = 0; i < n * n; i += 1) {
        const far = Math.hypot(((i % n) + 0.5) / n * 2 - 1, (Math.floor(i / n) + 0.5) / n * 2 - 1), t = Math.max(0, Math.min(1, (1 - far) / soft)), v = t * t * (3 - 2 * t);
        im.data.set([rgb[0] * v, rgb[1] * v, rgb[2] * v, 255], i * 4);
      }
      g.putImageData(im, 0, 0);
      pictures.set(key, c);
    }
    return pictures.get(key);
  };
  const COLORS = { only: [198, 255, 26], plus: [47, 157, 255], missing: [255, 61, 134] }; // the result colors from site.css

  // ------------------------------------------------------------ the picture of the light
  // `wall` lies on the page itself and scrolls with it, so the spots stay where they fall. It reaches past the window above
  // and below, and moves along when the reader gets near its edge. The two bars that stay on screen show a copy of what is
  // behind them. Its frame keeps it from ever making the page longer.
  const frame = mk('div', 'light'), wall = mk('canvas'), ctx = wall.getContext('2d', { alpha: false });
  frame.append(wall);
  document.body.prepend(frame);
  const bars = [...document.querySelectorAll('.nav, .filters')].map((el) => { const c = mk('canvas', 'light-copy'); el.prepend(c); return { el, c, g: c.getContext('2d', { alpha: false }) }; });
  let W = 0, H = 0, from = 0;
  const size = (c, w, h) => { if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h }); };

  function measure() {
    W = document.documentElement.clientWidth;
    const tall = window.innerHeight, page = document.body.offsetHeight, past = Math.round(tall * 0.25);
    from = Math.max(0, Math.min(page - tall, window.scrollY) - past);
    H = Math.min(page - from, tall + 2 * past);
    Object.assign(wall.style, { top: `${from}px`, width: `${W}px`, height: `${H}px` });
    size(wall, Math.ceil(W / SCALE), Math.ceil(H / SCALE));
    bars.forEach(({ c, el }) => size(c, Math.ceil(W / SCALE), Math.ceil(el.offsetHeight / SCALE)));
  }

  // ------------------------------------------------------------ where the words are
  // A rough map of the page: how much of the light is let through at each place. It is 1 where there are no words. Charts
  // count as words, since their labels are everywhere.
  let map = null;
  function findWords(ball) {
    const across = Math.ceil(document.documentElement.clientWidth / ROUGH) + 1, down = Math.ceil(document.body.offsetHeight / ROUGH) + 1, top = window.scrollY;
    const at = new Float32Array(across * down).fill(1);
    const add = (r) => {
      if (r.width <= 1 || r.height <= 1) return;
      const aside = (low, high, v) => Math.max(low - v, 0, v - high);
      const left = BEHIND_WORDS / strength(Math.hypot(aside(r.left, r.right, ball.x), aside(r.top + top, r.bottom + top, ball.y)));
      const cell = (v, most) => Math.max(0, Math.min(most - 1, v));
      for (let y = cell(Math.floor((r.top + top - EDGE) / ROUGH), down); y <= cell(Math.ceil((r.bottom + top + EDGE) / ROUGH), down); y += 1) {
        for (let x = cell(Math.floor((r.left - EDGE) / ROUGH), across); x <= cell(Math.ceil((r.right + EDGE) / ROUGH), across); x += 1) at[y * across + x] = Math.min(at[y * across + x], left);
      }
    };
    const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => {
      if (n.nodeType === 3) return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      if (n.hidden || n.matches('.filters')) return NodeFilter.FILTER_REJECT;
      if (n.matches('svg, .plate, .dots, .record')) { add(n.getBoundingClientRect()); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_SKIP;
    } });
    const range = document.createRange();
    while (walk.nextNode()) { range.selectNodeContents(walk.currentNode); [...range.getClientRects()].forEach(add); }
    map = { across, down, at };
  }
  const through = (x, y) => { // read between the squares, so nothing ever changes with a jump
    const { across, down, at } = map, u = Math.max(0, Math.min(across - 1.001, x / ROUGH)), v = Math.max(0, Math.min(down - 1.001, y / ROUGH));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * across + i;
    return (at[o] * (1 - a) + at[o + 1] * a) * (1 - b) + (at[o + across] * (1 - a) + at[o + across + 1] * a) * b;
  };

  const fitTo = (ball) => { unit = Math.max(0.62, Math.min(1, ball.r / 88)); };
  let on = 0; // once it is on, it stays on
  function paint(turn, { x: bx, y: by, r, lit, bars: heard }) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = DARK; ctx.fillRect(0, 0, wall.width, wall.height);
    if (!map) { copy(); return; }
    on = Math.max(on, lit);
    ctx.globalCompositeOperation = 'lighten'; // two colors that meet stay two colors, instead of mixing into a third
    // The two bars hold words too, and they stay on screen, so the shade behind them goes along.
    const strips = bars.map(({ el }) => { const box = el.getBoundingClientRect(), y0 = box.top + window.scrollY, y1 = y0 + box.height; return { y0, y1, left: BEHIND_WORDS / strength(Math.max(0, y0 - by, by - y1)) }; });
    const bendOf = (high) => Math.sign(high) * Math.min(Math.abs(high), 440 + Math.abs(high) * 0.14); // how far a row bends away, for each unit
    rows.forEach((row) => {
      if (by + row.y * unit > from + H + 200 || by + (row.y + 3.2 * bendOf(row.y) + 200) * unit < from) return; // nowhere near the window
      row.mirrors.forEach((m) => {
        const at = (m.turn + turn) % TAU, a = at > Math.PI ? at - TAU : at;
        if (Math.abs(a) > 1.32) return; // facing away from the wall
        const high = row.y + m.off;
        const dx = WALL * Math.tan(a) * unit, dy = (high + bendOf(high) * (1 / Math.cos(a) - 1)) * unit, x = bx + dx, y = by + dy;
        if (x < -90 || x > W + 90 || y < from - 90 || y > from + H + 90) return;
        const far = Math.hypot(dx, dy), big = m.size * (3.8 + far * 0.0112), long = 1.3 + Math.min(0.7, far / unit / 1300);
        const cos = (dx / far) * big, sin = (dy / far) * big, near = Math.min(1, (far - r * 1.1) / 50);
        if (near <= 0) return; // behind the ball
        // It dims as a whole when any part of it comes near words.
        let left = Math.min(through(x, y), through(x + cos * long, y + sin * long), through(x - cos * long, y - sin * long), through(x - sin, y + cos), through(x + sin, y - cos)); // its middle, both ends and both sides
        const tall = Math.abs(sin) * long + Math.abs(cos);
        strips.forEach((s) => { const away = Math.max(s.y0 - y, y - s.y1, 0) - tall * 0.6; if (away < EDGE) left = Math.min(left, s.left + (1 - s.left) * Math.max(0, away / EDGE)); });
        const power = on * m.bright * strength(far) * near * left;
        if (power < 0.02) return;
        ctx.setTransform(cos * long / SCALE, sin * long / SCALE, -sin / SCALE, cos / SCALE, x / SCALE, (y - from) / SCALE); // pointing away from the ball
        const soft = far < 420 ? 0.6 : far < 1100 ? 0.85 : 1, bar = m.bar < 0 ? null : heard[m.bar];
        const show = (rgb, share) => { ctx.globalAlpha = power * share; ctx.drawImage(spot(rgb, soft), -1, -1, 2, 2); };
        if (!bar || !bar.k) { show(WHITE, 1); return; }
        if (bar.was && bar.mix < 1) show(COLORS[bar.was], 1 - bar.mix);
        show(COLORS[bar.k], bar.mix);
      });
    });
    copy();
  }
  // The bars show what is on the wall behind them.
  function copy() {
    bars.forEach(({ el, c, g }) => {
      const top = el.getBoundingClientRect().top;
      if (top < window.innerHeight) g.drawImage(wall, 0, (top + window.scrollY - from) / SCALE, c.width, c.height, 0, 0, c.width, c.height);
    });
  }

  // ------------------------------------------------------------ when it moves
  let raf = 0, last = 0, began = 0, spun = 0.4, before = 0, pace = 16;
  const step = (now) => {
    raf = 0;
    const stage = UI.stage && UI.stage(), moving = Boolean(ms(1)); // not with reduced motion, and not in a hidden tab
    pace += (Math.min(100, now - before) - pace) * 0.1; // how long frames take lately
    before = now;
    // 30 times a second is plenty for something this slow, and half of that where the device is struggling.
    if (stage && now - last > (pace > 24 ? 62 : 30)) {
      if (!W || window.scrollY < from || window.scrollY + window.innerHeight > from + H) measure();
      if (moving) {
        began = began || now;
        spun += Math.min(0.12, (now - last) / 1000) * SPEED * (1 + 7 * Math.exp(-(now - began) / 700)); // swings in with the ball, then settles down
      }
      last = now;
      paint(spun, stage);
    }
    if (moving || !stage) wake();
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(step); };
  const again = () => { last = 0; wake(); };
  // When the page changes shape, find the words again once it has settled.
  let wait = 0;
  const changed = () => { clearTimeout(wait); wait = setTimeout(() => { const ball = UI.stage && UI.stage(); if (!ball) { changed(); return; } fitTo(ball); findWords(ball); measure(); again(); }, 160); };
  new ResizeObserver(changed).observe(document.body);
  document.addEventListener('click', changed);
  dash.onData(changed);
  if (document.fonts) document.fonts.ready.then(changed);
  window.addEventListener('resize', () => { measure(); again(); });
  window.addEventListener('scroll', () => { if (!ms(1)) again(); }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  wake();
})();
