// A pixel capybara with a fruit on its head, waddling along the top edge as the scroll-progress
// marker. Its horizontal position is the page's scroll progress. It waddles while the page scrolls
// (and runs, kicking up dust, when the scroll is fast), stands, then settles into a loaf, blinks,
// twitches an ear and eventually dozes off. At the bottom of the page it soaks in a steaming hot
// spring. Now and then a small bird lands on it. The fruit takes the colour of the project on
// screen. Clicking squeaks, bounces the fruit and dispatches `fetch:open` for the quick-jump palette.
//
// Everything is drawn on a 26 × 20 canvas from small pixel parts. The animation runs on one short
// timer only while something is moving, and stops completely once the capybara is fast asleep, so
// an idle mascot costs nothing.

export const W = 26;
export const H = 20;
const CAPY_W = W * 3;
const FPS = 12;
const DEFAULT_FRUIT = 'rgb(255, 176, 64)';

const COLOURS = {
  '#': '#b07a4f', // fur
  d: '#80563a', // shade: far legs, back, brow, cheek
  l: '#d4a06c', // belly and muzzle
  e: '#684428', // ear
  o: '#140c08', // eye
  n: '#40281a', // nose, mouth, feet
  g: '#6cc24a', // leaf
  b: '#5d7fa8', // bird
  B: '#e9edf5', // bird's breast
  k: '#ffcf5a', // beak
  w: '#3f8fb8', // hot-spring water
  W: '#8fd0ea', // ripples
  r: '#4a4c5c', // rocks
  R: '#6a6d80', // rock highlights
};

// ---------------------------------------------------------------- pixel parts

/** Rows of [start, end, colour] spans → a list of [x, y, colour] pixels. */
function spans(rows) {
  const px = [];
  for (const [y, list] of rows) for (const [a, b, c] of list) for (let x = a; x <= b; x += 1) px.push([x, y, c]);
  return px;
}
/** A grid of strings ('.' is empty) with its top-left corner at (ox, oy). */
function sprite(rows, ox = 0, oy = 0) {
  const px = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') px.push([ox + x, oy + y, c]); }));
  return px;
}
/** Paints `top` over `base`: later pixels win. */
const layer = (...parts) => {
  const map = new Map();
  for (const part of parts) for (const [x, y, c] of part) map.set(`${x},${y}`, [x, y, c]);
  return [...map.values()];
};

// Facing right, feet on row 19. Rump hump at the back, a dip at the neck, then a big boxy head.
const BODY = layer(
  spans([
    [8, [[17, 22, '#']]],
    [9, [[4, 9, '#'], [16, 24, '#']]],
    [10, [[2, 12, '#'], [15, 24, '#']]],
    [11, [[1, 25, '#']]],
    [12, [[1, 25, '#']]],
    [13, [[1, 25, '#']]],
    [14, [[1, 24, '#']]],
    [15, [[1, 22, '#']]],
    [16, [[2, 18, '#']]],
  ]),
  spans([
    [9, [[5, 8, 'd']]],
    [10, [[9, 12, 'd']]],
    [15, [[2, 5, 'l']]],
    [16, [[3, 16, 'l']]],
    [13, [[22, 25, 'l']]],
    [14, [[22, 23, 'l']]],
  ]),
  // Cheek and jaw line, nostril, mouth corner.
  [[16, 12, 'd'], [16, 13, 'd'], [17, 14, 'd'], [24, 11, 'n'], [25, 11, 'n'], [24, 14, 'n']],
);

const FACE = {
  open: [[19, 9, 'd'], [20, 9, 'd'], [20, 10, 'o']],
  blink: [[19, 10, 'n'], [20, 10, 'n'], [21, 10, 'n']],
  sleep: [[19, 10, 'n'], [20, 10, 'n'], [21, 10, 'd']],
  squeak: [[19, 9, 'd'], [20, 9, 'd'], [20, 10, 'o'], [23, 14, 'n'], [24, 14, 'n'], [24, 15, 'n'], [23, 15, 'l']],
};
const EAR = {
  down: [[17, 7, 'e'], [18, 7, 'e'], [17, 8, 'e']],
  perk: [[17, 6, 'e'], [18, 6, 'e'], [16, 7, 'e'], [17, 7, 'e'], [18, 7, 'e'], [17, 8, 'e']],
  twitch: [[16, 7, 'e'], [17, 7, 'e'], [17, 8, 'e']],
};

// Legs: near legs in fur, far legs in shade, feet dark. Rows 16–19; row 16 hides under the belly
// and only shows when the body bobs up, so the legs never come adrift.
const leg = (x, slant = 0, c = '#') => [
  [x, 16, c], [x + 1, 16, c],
  [x, 17, c], [x + 1, 17, c],
  [x + slant, 18, c], [x + 1 + slant, 18, c],
  [x + slant, 19, 'n'], [x + 1 + slant, 19, 'n'],
];
const LEGS = {
  stand: [...leg(6, 0, 'd'), ...leg(13, 0, 'd'), ...leg(3), ...leg(15)],
  walk: [
    [...leg(6, 1, 'd'), ...leg(13, -1, 'd'), ...leg(3, -1), ...leg(15, 1)],
    [...leg(6, 0, 'd'), ...leg(13, 0, 'd'), ...leg(3, 0), ...leg(15, 0)],
    [...leg(6, -1, 'd'), ...leg(13, 1, 'd'), ...leg(3, 1), ...leg(15, -1)],
    [...leg(6, 0, 'd'), ...leg(13, 0, 'd'), ...leg(3, 0), ...leg(15, 0)],
  ],
  // A gallop: legs flung out front and back, then gathered underneath.
  run: [
    [...leg(5, -2, 'd'), ...leg(14, 2, 'd'), ...leg(2, -2), ...leg(16, 2)],
    [...leg(7, 1, 'd'), ...leg(11, -1, 'd'), ...leg(5, 1), ...leg(13, -1)],
  ],
};

const FRUIT = sprite([
  '..gg.',
  '.hff.',
  'fhfff',
  'ffffF',
  '.fFF.',
], 18, 3);

const BIRD = {
  perch: sprite(['.bb.', 'bBok', '.n..']),
  hop: sprite(['.bb.', 'bBok', '....']),
  fly: [sprite(['b..b', '.bb.', 'bBok']), sprite(['....', 'bbbb', 'bBok'])],
};

const ZED = sprite(['####', '..#.', '.#..', '####']);
const HEART = sprite(['.#.#.', '#####', '.###.', '..#..']);

// ---------------------------------------------------------------- colour helpers

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
function parseRgb(css) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css || '');
  return m ? [+m[1], +m[2], +m[3]] : [255, 176, 64];
}
const mix = ([r, g, b], [r2, g2, b2], t) =>
  `rgb(${Math.round(r + (r2 - r) * t)}, ${Math.round(g + (g2 - g) * t)}, ${Math.round(b + (b2 - b) * t)})`;
export function fruitPalette(css) {
  const rgb = parseRgb(css);
  return { f: `rgb(${rgb.join(', ')})`, F: mix(rgb, [60, 20, 0], 0.32), h: mix(rgb, [255, 255, 240], 0.55) };
}

// ---------------------------------------------------------------- painting

/**
 * Paints one frame. `scene` is a plain object, so the same function serves the live mascot and a
 * contact sheet of every pose:
 *   pose 'stand' | 'walk' | 'run' | 'loaf';  step (leg frame);  face 'open' | 'blink' | 'sleep' | 'squeak';
 *   ear 'down' | 'perk' | 'twitch';  back (facing left);  bob (body lift);  hop (fruit lift);
 *   onsen (in the hot spring);  t (seconds, for ripples);  bird null | { x, y, frame };
 *   fruit (CSS colour);  particles [{ kind, x, y, a }].
 */
export function paint(ctx, scene) {
  const loaf = scene.pose === 'loaf' || scene.onsen;
  const dy = loaf ? 3 : -(scene.bob || 0);
  const fx = (x) => (scene.back ? W - 1 - x : x);
  const pal = { ...COLOURS, ...fruitPalette(scene.fruit) };
  ctx.clearRect(0, 0, W, H);
  const dot = (x, y, c, a = 1) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    ctx.globalAlpha = a;
    ctx.fillStyle = pal[c] || c;
    ctx.fillRect(x, y, 1, 1);
  };
  const draw = (part, ox = 0, oy = 0, a = 1, flip = true) => {
    for (const [x, y, c] of part) dot(flip ? fx(x + ox) : x + ox, y + oy, c, a);
  };

  if (!loaf) {
    const legs = scene.pose === 'run' ? LEGS.run[scene.step % 2]
      : scene.pose === 'walk' ? LEGS.walk[scene.step % 4] : LEGS.stand;
    draw(legs);
  }
  draw(BODY, 0, dy);
  draw(FACE[scene.face] || FACE.open, 0, dy);
  draw(EAR[scene.ear] || EAR.down, 0, dy);
  draw(FRUIT, 0, dy - Math.round(scene.hop || 0));

  if (scene.bird) {
    const b = scene.bird;
    const part = b.frame === 'perch' ? BIRD.perch : b.frame === 'hop' ? BIRD.hop : BIRD.fly[b.flap || 0];
    draw(part, Math.round(b.x), Math.round(b.y) + (b.onBack ? dy : 0));
  }

  if (scene.onsen) {
    // Water over the lower body, with drifting ripple highlights and rocks at the rim.
    const surface = 15;
    for (let y = surface; y < H; y += 1) for (let x = 0; x < W; x += 1) dot(x, y, 'w', y === surface ? 0.92 : 0.97);
    const t = scene.t || 0;
    for (let x = 0; x < W; x += 1) {
      const wave = Math.sin(x * 0.9 + t * 3);
      if (wave > 0.55) dot(x, surface, 'W');
      if (Math.sin(x * 1.7 - t * 2.2) > 0.86) dot(x, surface + 2, 'W', 0.6);
    }
    for (const [x, y, c] of [[0, 16, 'r'], [0, 17, 'r'], [1, 17, 'R'], [0, 18, 'r'], [1, 18, 'r'], [0, 19, 'r'], [1, 19, 'r'], [2, 19, 'R'],
      [25, 18, 'r'], [24, 19, 'r'], [25, 19, 'R'], [23, 19, 'r']]) dot(fx(x), y, c);
  }

  for (const p of scene.particles || []) {
    const x = Math.round(p.x), y = Math.round(p.y);
    if (p.kind === 'steam') { dot(x, y, '#eef3f8', p.a * 0.8); dot(x + 1, y, '#eef3f8', p.a * 0.5); dot(x, y - 1, '#eef3f8', p.a * 0.55); dot(x + 1, y - 1, '#eef3f8', p.a * 0.25); }
    else if (p.kind === 'dust') { dot(x, y, '#a9a196', p.a); dot(x + 1, y, '#a9a196', p.a * 0.6); dot(x, y - 1, '#a9a196', p.a * 0.5); }
    else if (p.kind === 'zed') draw(ZED.map(([zx, zy]) => [zx, zy, '#c9d4ff']), x, y, p.a, false);
    else if (p.kind === 'heart') draw(HEART.map(([hx, hy]) => [hx, hy, 'f']), x, y, p.a, false);
    else if (p.kind === 'spark') dot(x, y, 'h', p.a);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- the live mascot

const make = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
const SAYINGS = ['wheek!', 'purr…', 'squeak!', 'ok I pull up', 'chill.', 'yuzu?'];

export default function capybara({ reduced } = {}) {
  try {
    if (document.querySelector('.cb-root')) return;
    const still = Boolean(reduced) || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mount(still);
  } catch (err) {
    console.warn('capybara: unavailable', err);
  }
}

function mount(still) {
  const root = make('div', 'cb-root');
  const btn = make('button', 'cb-capy');
  const canvas = make('canvas', 'cb-canvas');
  const tip = make('span', 'cb-tip');
  const say = make('span', 'cb-say');
  const probe = make('span', 'cb-probe');
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Fetch a project (opens quick jump)');
  btn.append(canvas);
  tip.textContent = 'Fetch a project';
  tip.setAttribute('aria-hidden', 'true');
  say.setAttribute('aria-hidden', 'true');
  probe.hidden = true;
  root.hidden = true;
  root.append(btn, tip, say, probe);
  document.body.append(root);

  // Live state. `idle` counts seconds since anything happened; past SLEEP_AT the capybara dozes,
  // past FREEZE_AT the timer stops altogether until the next scroll, hover or click.
  const SLEEP_AT = 9;
  const FREEZE_AT = 40;
  const s = {
    pose: 'stand', step: 0, face: 'open', ear: 'down', back: false, bob: 0, hop: 0, hopV: 0,
    onsen: false, end: false, t: 0, idle: 0, spd: 0, y: scrollY, queued: false, hover: false,
    fruit: DEFAULT_FRUIT, bird: null, birdIn: rand(10, 22), blinkIn: rand(2, 5), earIn: rand(3, 7),
    faceUntil: 0, earUntil: 0, legClock: 0, particles: [], squeaking: false,
  };
  const T = {};
  const stop = (k) => { clearTimeout(T[k]); T[k] = 0; };
  const later = (k, fn, ms) => { stop(k); T[k] = setTimeout(fn, ms); };

  const scene = () => ({ ...s, face: s.squeaking ? 'squeak' : s.face, ear: s.hover ? 'perk' : s.ear });
  const render = () => paint(ctx, scene());

  const emit = (kind, x, y, extra = {}) => {
    if (s.particles.length < 40) s.particles.push({ kind, x, y, a: 1, vx: 0, vy: 0, life: 1, age: 0, ...extra });
  };
  // Sprite-space x → canvas x, so emitters follow the way the capybara faces.
  const sx = (x) => (s.back ? W - 1 - x : x);

  const resting = () => s.pose === 'loaf' || s.onsen;
  const busy = () => s.pose === 'walk' || s.pose === 'run' || s.hop > 0 || s.hopV !== 0 || s.particles.length > 0 || s.bird;

  // One timer drives everything. It keeps running while something moves or the capybara is awake
  // and resting (blinks, steam, birds); it stops for good once the capybara has been idle too long.
  const tick = () => {
    T.anim = 0;
    const dt = 1 / FPS;
    s.t += dt;
    s.idle += dt;

    if (s.pose === 'walk' || s.pose === 'run') {
      s.spd *= 0.86;
      const rate = clamp(4 + s.spd / 6, 4, 14);
      s.legClock += rate * dt;
      if (s.legClock >= 1) {
        s.legClock %= 1;
        s.step += 1;
        s.bob = s.pose === 'run' ? s.step % 2 : (s.step % 2 ? 1 : 0);
        if (s.pose === 'run' && s.step % 2 === 0) emit('dust', sx(rand(0, 3)), 18, { vx: s.back ? 0.4 : -0.4, vy: -0.15, life: 0.6 });
      }
      if (s.spd > 26 && s.pose === 'walk') s.pose = 'run';
      if (s.spd < 14 && s.pose === 'run') s.pose = 'walk';
    } else {
      s.bob = 0;
    }

    // Fruit hop: a little gravity, a bounce, then rest.
    if (s.hop > 0 || s.hopV !== 0) {
      s.hopV -= 60 * dt;
      s.hop += s.hopV * dt;
      if (s.hop <= 0) {
        s.hop = 0;
        if (s.hopV < -12) { s.hopV = -s.hopV * 0.35; for (let i = 0; i < 3; i += 1) emit('spark', sx(rand(17, 23)), rand(6, 9) + (resting() ? 3 : 0), { vy: -rand(4, 8), vx: rand(-4, 4), life: 0.4 }); }
        else s.hopV = 0;
      }
    }

    const asleep = s.idle > SLEEP_AT && resting() && !s.hover;
    if (!s.squeaking && s.t > s.faceUntil) {
      if (asleep) s.face = 'sleep';
      else {
        s.face = 'open';
        s.blinkIn -= dt;
        if (s.blinkIn <= 0) { s.face = 'blink'; s.faceUntil = s.t + 0.15; s.blinkIn = rand(2.2, 5.5); }
      }
    }
    if (s.t > s.earUntil) {
      s.ear = 'down';
      s.earIn -= dt;
      if (s.earIn <= 0 && !asleep) { s.ear = 'twitch'; s.earUntil = s.t + 0.25; s.earIn = rand(3, 8); }
    }

    // Ambient particles: steam from the spring, zeds when asleep.
    if (s.onsen && Math.random() < 0.5) emit('steam', rand(2, 24), 15, { vx: rand(-0.6, 0.6), vy: -rand(2.5, 4), life: rand(1.2, 2) });
    if (asleep && s.idle < FREEZE_AT && Math.random() < 0.06) emit('zed', sx(12) - (s.back ? 3 : 0), 6, { vx: s.back ? 1.1 : -1.1, vy: -2, life: 1.8 });

    // The bird: flies in to perch on the back while the capybara rests, then leaves.
    if (resting() && !s.bird && s.idle < FREEZE_AT - 8) {
      s.birdIn -= dt;
      if (s.birdIn <= 0) s.bird = { phase: 'in', x: s.back ? W : -4, y: 1, tx: sx(8) - 1, ty: 6, frame: 'fly', flap: 0, stay: rand(5, 9), onBack: false };
    }
    if (s.bird) {
      const b = s.bird;
      b.flap = Math.floor(s.t * 8) % 2;
      if (b.phase === 'in') {
        b.x += (b.tx - b.x) * 0.22; b.y += (b.ty - b.y) * 0.22;
        if (Math.abs(b.x - b.tx) < 0.5 && Math.abs(b.y - b.ty) < 0.5) { b.phase = 'perch'; b.x = b.tx; b.y = b.ty; b.frame = 'perch'; b.onBack = true; }
      } else if (b.phase === 'perch') {
        b.stay -= dt;
        b.frame = Math.sin(s.t * 3) > 0.92 ? 'hop' : 'perch';
        if (b.stay <= 0 || !resting()) { b.phase = 'out'; b.frame = 'fly'; b.onBack = false; b.y += 3; }
      } else {
        b.x += s.back ? -1.6 : 1.6; b.y -= 0.7;
        if (b.x > W + 4 || b.x < -6 || b.y < -4) { s.bird = null; s.birdIn = rand(14, 30); }
      }
    }

    for (const p of s.particles) {
      p.age += dt;
      p.x += p.vx * dt * (p.kind === 'steam' ? 1 + Math.sin(s.t * 4 + p.y) * 0.5 : 1);
      p.y += p.vy * dt;
      if (p.kind === 'spark') p.vy += 20 * dt;
      p.a = clamp(1 - p.age / p.life, 0, 1);
    }
    s.particles = s.particles.filter((p) => p.age < p.life);

    render();
    if (busy() || (resting() && s.idle < FREEZE_AT) || s.hover) T.anim = setTimeout(tick, 1000 / FPS);
  };
  const kick = () => { if (!still && !T.anim && !document.hidden) T.anim = setTimeout(tick, 1000 / FPS); };
  const wake = () => { s.idle = 0; if (s.face === 'sleep') s.face = 'open'; kick(); };

  const setPose = (pose) => {
    const next = still ? 'loaf' : pose;
    if (s.pose === next || (next === 'walk' && s.pose === 'run')) return;
    s.pose = next;
    s.step = 0;
    render();
    kick();
  };

  const place = () => {
    s.queued = false;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    root.hidden = max <= 1;
    if (root.hidden) { stop('anim'); return; }
    const vw = document.documentElement.clientWidth || innerWidth;
    const y = scrollY;
    const p = clamp(y / max, 0, 1);
    // The run is the clear stretch of the top bar between the logo and the first visible
    // control, so the capybara never walks over either. Without a top bar it uses the whole width.
    let lo = 0, hi = Math.max(0, vw - CAPY_W);
    const brand = document.querySelector('.topbar .brand');
    const first = [...document.querySelectorAll('.topbar nav > *')].find((n) => n.offsetParent !== null);
    if (brand && first) {
      const a = brand.getBoundingClientRect().right + 8;
      const b = first.getBoundingClientRect().left - 8 - CAPY_W;
      if (b - a >= 24) { lo = a; hi = b; }
    }
    const x = lo + p * (hi - lo);
    root.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    root.classList.toggle('is-left', x + CAPY_W + 160 > vw);
    const dy = y - s.y;
    s.y = y;
    if (dy) {
      s.back = dy < 0;
      s.spd = s.spd * 0.5 + Math.abs(dy) * 0.5;
      s.idle = 0;
      if (!still) { s.onsen = false; setPose(s.spd > 26 ? 'run' : 'walk'); }
    }
    const atEnd = p >= 0.995;
    if (atEnd !== s.end) {
      s.end = atEnd;
      if (!dy) settle();
    }
    render();
    kick();
  };

  const settle = () => {
    if (s.end) {
      if (!s.onsen && !still) {
        say.textContent = 'ahh…';
        say.classList.add('is-on');
        later('sayOff', () => say.classList.remove('is-on'), 1600);
      }
      s.onsen = true;
      s.back = false;
      setPose('loaf');
    } else {
      s.onsen = false;
      setPose('stand');
    }
    render();
    kick();
  };

  const schedule = () => {
    if (s.queued) return;
    s.queued = true;
    requestAnimationFrame(place);
  };

  const onScroll = () => {
    schedule();
    if (still) return;
    later('stand', settle, 450);
    later('loaf', () => { if (!s.end) setPose('loaf'); }, 2400);
  };

  const squeak = () => {
    wake();
    say.textContent = Math.random() < 1 / 8 ? 'fetch?' : SAYINGS[Math.floor(Math.random() * SAYINGS.length)];
    say.classList.add('is-on');
    later('dispatch', () => document.dispatchEvent(new CustomEvent('fetch:open')), 320);
    later('sayOff', () => say.classList.remove('is-on'), 1100);
    if (still) return;
    s.squeaking = true;
    later('squeakOff', () => { s.squeaking = false; render(); }, 380);
    s.hopV = 26;
    s.hop = Math.max(s.hop, 0.01);
    const hx = sx(s.back ? 16 : 6);
    emit('heart', hx, resting() ? 9 : 6, { vx: s.back ? 2 : -2, vy: -5, life: 0.9 });
    if (s.bird && s.bird.phase === 'perch') { s.bird.stay = 0; }
    render();
    kick();
  };

  // Resolves any CSS colour (including var()) to a canonical rgb() string.
  const resolve = (raw) => {
    if (!raw) return DEFAULT_FRUIT;
    probe.style.color = '';
    probe.style.color = raw;
    return probe.style.color ? getComputedStyle(probe).color || DEFAULT_FRUIT : DEFAULT_FRUIT;
  };
  const setAccent = (raw) => {
    const next = resolve(raw);
    if (next === s.fruit) return;
    s.fruit = next;
    root.style.setProperty('--capy-accent', next);
    render();
  };

  if ('IntersectionObserver' in window) {
    const seen = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) seen.add(e.target);
        else seen.delete(e.target);
      }
      const last = [...seen].pop();
      setAccent(last ? last.style.getPropertyValue('--accent').trim() : '');
    }, { rootMargin: '-40% 0px -55% 0px' });
    document.querySelectorAll('article.exhibit').forEach((el) => io.observe(el));
  }

  btn.addEventListener('click', squeak);
  btn.addEventListener('pointerenter', () => { s.hover = true; wake(); render(); });
  btn.addEventListener('pointerleave', () => { s.hover = false; render(); });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      ['anim', 'stand', 'loaf'].forEach(stop);
      return;
    }
    s.y = scrollY;
    place();
    settle();
  });

  place();
  if (still) {
    s.pose = 'loaf';
    s.onsen = s.end;
    render();
    return;
  }
  settle();
  later('loaf', () => { if (!s.end) setPose('loaf'); }, 2400);
}
