// A pixel capybara with a fruit on its head, waddling along the top edge as the scroll-progress
// marker. It glides to its place on the bar, waddles while the page scrolls (and gallops, kicking
// up dust, when the scroll is fast), hops round when it changes direction, then settles into a
// loaf. Resting, it chews, sniffs, looks up, blinks, twitches an ear, yawns and dozes off, and
// birds and the odd butterfly come to visit. At the bottom of the page it sinks into a steaming
// hot spring with yuzu floating in it, and shakes itself dry when it climbs out. The fruit takes
// the colour of the project on screen. Clicking squeaks, bounces the fruit and dispatches
// `fetch:open` for the quick-jump palette.
//
// The canvas is a 30 × 20 grid of 3 px blocks, but parts are placed in 1 px steps, so bobbing,
// breathing and swaying move smoothly while the art stays chunky. One requestAnimationFrame loop
// runs only while something moves and stops completely once the capybara is fast asleep, so an
// idle mascot costs nothing.

export const W = 30;
export const H = 20;
export const S = 3;
const M = 2; // margin: the 26-pixel sprite sits 2 blocks in from each side
const CAPY_W = W * S;
const DEFAULT_FRUIT = 'rgb(255, 176, 64)';
const YUZU = 'rgb(255, 196, 58)';

const COLOURS = {
  '#': '#b07a4f', // fur
  d: '#80563a', // shade: far legs, back, brow, cheek
  l: '#d4a06c', // belly and muzzle
  e: '#684428', // ear
  o: '#140c08', // eye
  n: '#40281a', // nose, mouth, feet
  g: '#6cc24a', // leaf
  k: '#ffcf5a', // beak
  u: '#f6d2ff', // butterfly wings
  U: '#c48ae0', // butterfly wing edges
  v: '#2b2030', // butterfly body
  r: '#4a4c5c', // rocks
  R: '#6a6d80', // rock highlights
};
const BIRDS = [
  { b: '#5d7fa8', B: '#e9edf5' }, // blue tit
  { b: '#7a5a44', B: '#e0663a' }, // robin
  { b: '#e0b52c', B: '#fff1a8' }, // canary
];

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
/** Paints later parts over earlier ones. */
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
  [[16, 12, 'd'], [16, 13, 'd'], [17, 14, 'd'], [24, 11, 'n'], [25, 11, 'n'], [24, 14, 'n']],
);
// The head moves on its own for nods, sniffs and looking up.
const isHead = ([x, y]) => x >= 16 && y <= 15;
const HEAD = BODY.filter(isHead);
const TORSO = BODY.filter((p) => !isHead(p));

const EYE = [[19, 9, 'd'], [20, 9, 'd'], [20, 10, 'o']];
const FACE = {
  open: EYE,
  blink: [[19, 10, 'n'], [20, 10, 'n'], [21, 10, 'n']],
  sleep: [[19, 10, 'n'], [20, 10, 'n'], [21, 10, 'd']],
  squeak: [...EYE, [23, 14, 'n'], [24, 14, 'n'], [24, 15, 'n'], [23, 15, 'l']],
  chew: [...EYE, [23, 14, 'n'], [24, 14, 'n'], [22, 15, 'd']],
  sniff: [...EYE, [24, 11, '#'], [25, 10, 'n'], [25, 11, 'n']],
  up: [[19, 9, 'd'], [20, 9, 'o'], [21, 9, 'd']],
  yawn: [[19, 10, 'n'], [20, 10, 'n'], [21, 10, 'n'], [22, 14, 'n'], [23, 14, 'n'], [24, 14, 'n'], [23, 15, 'n'], [24, 15, 'n'], [22, 15, 'l']],
  cross: [[20, 9, 'd'], [21, 9, 'd'], [21, 10, 'o']],
  wide: [[19, 8, 'd'], [20, 9, 'o'], [20, 10, 'o'], [21, 9, 'd']],
};
const EAR = {
  down: [[17, 7, 'e'], [18, 7, 'e'], [17, 8, 'e']],
  perk: [[17, 6, 'e'], [18, 6, 'e'], [16, 7, 'e'], [17, 7, 'e'], [18, 7, 'e'], [17, 8, 'e']],
  twitch: [[16, 7, 'e'], [17, 7, 'e'], [17, 8, 'e']],
  back: [[15, 8, 'e'], [16, 8, 'e'], [17, 8, 'e']],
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
  run: [
    [...leg(5, -2, 'd'), ...leg(14, 2, 'd'), ...leg(2, -2), ...leg(16, 2)],
    [...leg(6, -1, 'd'), ...leg(12, 0, 'd'), ...leg(4, 0), ...leg(14, 1)],
    [...leg(7, 1, 'd'), ...leg(11, -1, 'd'), ...leg(5, 1), ...leg(13, -1)],
    [...leg(6, 0, 'd'), ...leg(12, 1, 'd'), ...leg(3, -1), ...leg(15, 0)],
  ],
};

const FRUIT = sprite(['..gg.', '.hff.', 'fhfff', 'ffffF', '.fFF.'], 18, 3);
const BIRD = {
  perch: sprite(['.bb.', 'bBok', '.n..']),
  peck: sprite(['....', '.bb.', 'bBok']),
  fly: [sprite(['b..b', '.bb.', 'bBok']), sprite(['....', '.bBok', 'bb...'])],
};
const FLY = [sprite(['U.U', 'uvu']), sprite(['...', 'UvU'])];
const ZED = sprite(['####', '..#.', '.#..', '####']);
const HEART = sprite(['.#.#.', '#####', '.###.', '..#..']);
const NOTE = sprite(['.##', '.#.', '.#.', '##.']);
const BANG = sprite(['#', '#', '#', '.', '#']);

// ---------------------------------------------------------------- helpers

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pickWeighted = (list) => {
  let r = Math.random() * list.reduce((n, [, w]) => n + w, 0);
  for (const [item, w] of list) { r -= w; if (r <= 0) return item; }
  return list[0][0];
};
/** Frame-rate independent approach: moves `v` towards `to` at a rate of `k` per second. */
const ease = (v, to, k, dt) => v + (to - v) * (1 - Math.exp(-k * dt));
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
 * Paints one frame on a (W·S) × (H·S) canvas. `scene` is a plain object, so the same function
 * serves the live mascot and a contact sheet of every pose. All offsets are in blocks and may be
 * fractional; they are rounded to whole canvas pixels.
 *   gait 'stand' | 'walk' | 'run';  phase (leg cycle, 0–1 repeating);  low (0 standing → 1 loafing);
 *   lift (body bob);  jump (whole capybara);  headDy;  shakeDx;  back (facing left);
 *   face, ear;  fruit (CSS colour);  fruitDx, fruitDy;  water (surface row, or null);  t (seconds);
 *   yuzus [{ x, y }];  bird { x, y, frame, flap, species, onBack };  fly { x, y, flap };
 *   bubble (radius of a sleep bubble);  particles [{ kind, x, y, a }].
 */
export function paint(ctx, scene) {
  const pal = { ...COLOURS, ...fruitPalette(scene.fruit), ...(BIRDS[scene.bird?.species || 0]) };
  const jump = scene.jump || 0;
  const bodyDy = (scene.low || 0) * 3 - (scene.lift || 0) - jump;
  const headDy = bodyDy - (scene.headDy || 0);
  const sdx = scene.shakeDx || 0;
  const cx = (x, ox) => (scene.back ? W - 1 - (x + M) - ox : x + M + ox);
  ctx.clearRect(0, 0, W * S, H * S);
  const block = (x, y, c, a = 1) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = pal[c] || c;
    ctx.fillRect(Math.round(x * S), Math.round(y * S), S, S);
  };
  const draw = (part, ox = 0, oy = 0, a = 1) => { for (const [x, y, c] of part) block(cx(x, ox), y + oy, c, a); };
  const glyph = (part, x, y, c, a) => { for (const [gx, gy] of part) block(x + gx, y + gy, c, a); };

  if ((scene.low || 0) < 0.999) {
    const step = Math.floor((((scene.phase || 0) % 1) + 1) % 1 * 4);
    draw(scene.gait === 'run' ? LEGS.run[step] : scene.gait === 'walk' ? LEGS.walk[step] : LEGS.stand, sdx, -jump);
  }
  draw(TORSO, sdx, bodyDy);
  // A lifted head keeps a copy at body height underneath, so the neck stretches, never splits.
  if (headDy < bodyDy - 0.05) draw(HEAD, sdx, bodyDy);
  draw(HEAD, sdx, headDy);
  draw(FACE[scene.face] || FACE.open, sdx, headDy);
  draw(EAR[scene.ear] || EAR.down, sdx, headDy);
  draw(FRUIT, sdx + (scene.fruitDx || 0), headDy - (scene.fruitDy || 0));

  const b = scene.bird;
  if (b) {
    const part = b.frame === 'fly' ? BIRD.fly[b.flap || 0] : BIRD[b.frame] || BIRD.perch;
    draw(part, b.x, b.y + (b.onBack ? bodyDy : 0));
  }
  if (scene.fly) draw(FLY[scene.fly.flap || 0], scene.fly.x, scene.fly.y);

  if (scene.water != null && scene.water < H) {
    // The hot spring: water rises smoothly to its surface, with drifting ripple highlights,
    // yuzu bobbing in it and rocks at the rim.
    const top = scene.water;
    const t = scene.t || 0;
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#3f8fb8';
    ctx.fillRect(0, Math.round(top * S), W * S, H * S - Math.round(top * S));
    for (let x = 0; x < W; x += 1) {
      if (Math.sin(x * 0.9 + t * 3) > 0.55) block(x, top, '#8fd0ea', 0.9);
      if (Math.sin(x * 1.7 - t * 2.2) > 0.86 && top + 2 < H) block(x, top + 2, '#8fd0ea', 0.5);
    }
    for (const y of scene.yuzus || []) {
      const by = top - 0.6 + Math.sin(t * 2.1 + y.x) * 0.34;
      glyph([[0, 0], [1, 0], [0, 1], [1, 1]], y.x, by, YUZU, 1);
      block(y.x, by, '#fff1b8', 0.9);
    }
    const rim = clamp((H - top) / 4, 0, 1);
    for (const [x, y, c] of [[0, 16, 'r'], [0, 17, 'r'], [1, 17, 'R'], [0, 18, 'r'], [1, 18, 'r'], [0, 19, 'r'], [1, 19, 'r'], [2, 19, 'R'],
      [W - 1, 17, 'r'], [W - 1, 18, 'r'], [W - 2, 18, 'R'], [W - 1, 19, 'r'], [W - 2, 19, 'r'], [W - 3, 19, 'R']]) block(x, y, c, rim);
  }

  if (scene.bubble > 0.2) {
    // A sleep bubble from the nostril, drawn as a ring.
    const r = scene.bubble;
    const ox = cx(25, sdx) + (scene.back ? -1 : 1) * r * 0.75;
    const oy = 11 + headDy + 0.5;
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#cfefff';
    for (let a = 0; a < Math.PI * 2; a += 0.45) ctx.fillRect(Math.round((ox + Math.cos(a) * r) * S), Math.round((oy + Math.sin(a) * r) * S), 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round((ox - r * 0.4) * S), Math.round((oy - r * 0.45) * S), 2, 2);
  }

  for (const p of scene.particles || []) {
    const a = p.a;
    if (p.kind === 'steam') { const k = a * a; block(p.x, p.y, '#eef3f8', k * 0.32); block(p.x + 0.67, p.y - 0.67, '#eef3f8', k * 0.18); }
    else if (p.kind === 'dust') { block(p.x, p.y, '#a9a196', a); block(p.x + 0.8, p.y - 0.5, '#a9a196', a * 0.5); }
    else if (p.kind === 'drop') block(p.x, p.y, '#8fd0ea', a);
    else if (p.kind === 'zed') glyph(ZED, p.x, p.y, '#c9d4ff', a);
    else if (p.kind === 'heart') glyph(HEART, p.x, p.y, 'f', a);
    else if (p.kind === 'note') glyph(NOTE, p.x, p.y, '#ffe9a8', a);
    else if (p.kind === 'bang') glyph(BANG, p.x, p.y, '#ffe27a', a);
    else if (p.kind === 'spark') block(p.x, p.y, 'h', a);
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
  canvas.width = W * S;
  canvas.height = H * S;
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

  // Seconds of quiet before the capybara dozes, and before the loop stops for good.
  const SLEEP_AT = 10;
  const FREEZE_AT = 40;
  const s = {
    // where it is and how it moves
    x: null, tx: 0, back: false, gait: 'stand', phase: 0, scrollV: 0, lastScroll: 0, y: scrollY,
    low: 0, lowTo: 0, lift: 0, jump: 0, headDy: 0, shakeDx: 0,
    turn: 0, shake: 0, popcorn: 0, startle: 0,
    // the fruit on its head
    fruit: DEFAULT_FRUIT, fruitDx: 0, fruitV: 0, fruitDy: 0, hopV: 0,
    // the hot spring
    end: false, onsen: false, water: H, yuzus: [{ x: 4, y: 0 }, { x: 11, y: 0 }],
    // face and moods
    face: 'open', ear: 'down', act: null, actIn: rand(2, 4), blinkIn: rand(2, 5), earIn: rand(3, 7),
    yawned: false, asleep: false, bubble: 0, bubbleT: 0, squeaking: 0, hover: false,
    // visitors and effects
    bird: null, fly: null, visitIn: rand(6, 12), lastVisitor: 'fly', particles: [],
    t: 0, idle: 0, raf: 0, last: 0,
  };
  const T = {};
  const stop = (k) => { clearTimeout(T[k]); T[k] = 0; };
  const later = (k, fn, ms) => { stop(k); T[k] = setTimeout(fn, ms); };
  const sx = (x) => (s.back ? W - 1 - (x + M) : x + M);
  const resting = () => s.lowTo === 1 && s.gait === 'stand';
  const emit = (kind, x, y, extra = {}) => {
    if (s.particles.length < 48) s.particles.push({ kind, x, y, a: 1, vx: 0, vy: 0, g: 0, life: 1, age: 0, ...extra });
  };
  const speak = (text, ms = 1100) => {
    say.textContent = text;
    say.classList.add('is-on');
    later('sayOff', () => say.classList.remove('is-on'), ms);
  };

  const scene = () => {
    let face = s.face;
    if (s.squeaking > 0) face = 'squeak';
    else if (s.startle > 0) face = 'wide';
    let ear = s.ear;
    if (s.hover || s.popcorn > 0 || s.startle > 0) ear = 'perk';
    else if (s.gait === 'run') ear = 'back';
    return {
      gait: s.gait, phase: s.phase, low: s.low, lift: s.lift, jump: s.jump, headDy: s.headDy, shakeDx: s.shakeDx,
      back: s.back, face, ear, fruit: s.fruit, fruitDx: s.fruitDx, fruitDy: s.fruitDy,
      water: s.water < H - 0.05 ? s.water : null, yuzus: s.yuzus, t: s.t,
      bird: s.bird, fly: s.fly, bubble: s.bubble, particles: s.particles,
    };
  };
  const render = () => paint(ctx, scene());

  // ------------------------------------------------ idle repertoire

  const ACTS = {
    chew: { dur: 1.3, run(a) { const k = Math.floor(a.t * 7) % 2; s.face = k ? 'chew' : 'open'; s.headDy = k ? 0.34 : 0; } },
    sniff: { dur: 1, run(a) { s.face = Math.floor(a.t * 9) % 2 ? 'sniff' : 'open'; s.headDy = Math.sin(Math.min(1, a.t / 0.3) * Math.PI / 2) * 0.67 * (1 - Math.max(0, a.t - 0.7) / 0.3); } },
    look: { dur: 1.8, run(a) { const k = Math.sin(Math.PI * a.t / 1.8); s.headDy = k * 1; s.face = k > 0.4 ? 'up' : 'open'; } },
    sway: { dur: 1.2, run(a) { s.fruitV += Math.sin(a.t * 9) * 0.5; } },
    yawn: { dur: 1.6, run(a) { const k = Math.sin(Math.PI * a.t / 1.6); s.face = k > 0.25 ? 'yawn' : 'open'; s.headDy = k * 0.67; s.lift = k * 0.34; } },
  };
  const startAct = (name) => { s.act = { name, t: 0 }; };

  // ------------------------------------------------ the loop

  const active = () =>
    s.gait !== 'stand' || Math.abs(s.low - s.lowTo) > 0.01 || Math.abs((s.onsen ? 15 : H) - s.water) > 0.02 ||
    Math.abs(s.tx - s.x) > 0.3 || s.particles.length > 0 || s.bird || s.fly || s.hopV !== 0 || s.fruitDy > 0 ||
    Math.abs(s.fruitDx) > 0.02 || Math.abs(s.fruitV) > 0.02 || s.turn > 0 || s.shake > 0 || s.popcorn > 0 ||
    s.startle > 0 || s.squeaking > 0 || s.act || s.hover || s.bubble > 0.05 || (s.lowTo === 1 && s.idle < FREEZE_AT);

  const update = (dt) => {
    s.t += dt;
    s.idle += dt;

    // Glide along the bar towards the scroll position.
    if (s.x == null) s.x = s.tx;
    const before = s.x;
    s.x = ease(s.x, s.tx, 9, dt);
    const vx = (s.x - before) / dt;
    if (Math.abs(vx) > 12) {
      const back = vx < 0;
      if (back !== s.back && s.turn <= 0) { s.turn = 0.24; s.fruitV += back ? 3 : -3; }
      s.back = back;
    }

    // Gait from how fast the page is scrolling.
    s.scrollV = ease(s.scrollV, 0, 5, dt);
    const sinceScroll = s.t - s.lastScroll;
    const scrolling = sinceScroll < 0.18 && s.scrollV > 30;
    const gliding = Math.abs(vx) > 20;
    const moving = (scrolling || gliding) && !s.onsen;
    s.gait = moving ? (scrolling && s.scrollV > 2400 ? 'run' : 'walk') : 'stand';
    if (moving) {
      s.lowTo = 0;
      const rate = scrolling ? (s.gait === 'run' ? clamp(s.scrollV / 1400, 2.2, 4) : clamp(s.scrollV / 700, 1.1, 2.6)) : clamp(Math.abs(vx) / 30, 1, 2.6);
      s.phase += dt * rate;
      if (s.gait === 'run' && Math.random() < dt * 9) emit('dust', sx(rand(0, 3)), 18.5, { vx: s.back ? 3 : -3, vy: -1.2, life: 0.5 });
    }
    const bob = s.gait === 'walk' ? Math.abs(Math.sin(s.phase * Math.PI * 2)) * 0.67
      : s.gait === 'run' ? Math.abs(Math.sin(s.phase * Math.PI * 2)) * 1 : 0;

    // Settling into a loaf or getting up: the body sinks over the legs.
    s.low = ease(s.low, s.lowTo, s.lowTo > s.low ? 5 : 9, dt);
    s.water = ease(s.water, s.onsen ? 15 : H, s.onsen ? 2.2 : 3.5, dt);

    // Body lift: walk bob, breathing while resting, the turn hop and popcorn jumps.
    const breathing = s.lowTo === 1 && s.idle < FREEZE_AT ? (Math.sin(s.t * (s.asleep ? 1.6 : 2.4)) * 0.5 + 0.5) * 0.34 : 0;
    s.lift = bob + breathing;
    s.jump = 0;
    if (s.turn > 0) { s.turn -= dt; s.jump += Math.sin(Math.PI * clamp(1 - s.turn / 0.24, 0, 1)) * 1.34; }
    if (s.popcorn > 0) {
      s.popcorn -= dt;
      const k = (1.1 - s.popcorn) / 0.55;
      s.jump += Math.abs(Math.sin(Math.PI * k)) * 2 * (k < 1 ? 1 : 0.6);
      if (Math.random() < dt * 10) emit('spark', sx(rand(4, 20)), rand(8, 16), { vy: -rand(4, 9), vx: rand(-5, 5), g: 18, life: 0.5 });
    }
    if (s.startle > 0) { s.startle -= dt; s.jump += Math.sin(Math.PI * clamp(1 - s.startle / 0.5, 0, 1)) * 1.67; }
    if (s.shake > 0) {
      s.shake -= dt;
      s.shakeDx = Math.sin(s.t * 48) * 0.67 * clamp(s.shake / 0.4, 0, 1);
      if (Math.random() < dt * 40) emit('drop', sx(rand(2, 24)), rand(9, 15), { vx: rand(-9, 9), vy: -rand(5, 10), g: 30, life: 0.6 });
    } else s.shakeDx = 0;

    // The fruit: a damped spring that sways with turns, steps and stops, plus a vertical hop.
    s.fruitV += (-s.fruitDx * 60 - s.fruitV * 7) * dt;
    if (s.gait !== 'stand') s.fruitV += Math.cos(s.phase * Math.PI * 4) * (s.gait === 'run' ? 1.6 : 0.6) * dt * 10;
    s.fruitDx = clamp(s.fruitDx + s.fruitV * dt, -1, 1);
    if (s.fruitDy > 0 || s.hopV !== 0) {
      s.hopV -= 60 * dt;
      s.fruitDy += s.hopV * dt;
      if (s.fruitDy <= 0) {
        s.fruitDy = 0;
        if (s.hopV < -12) {
          s.hopV = -s.hopV * 0.35;
          s.fruitV += rand(-4, 4);
          for (let i = 0; i < 3; i += 1) emit('spark', sx(rand(17, 23)), 6 + s.low * 3, { vy: -rand(4, 8), vx: rand(-4, 4), g: 20, life: 0.4 });
        } else s.hopV = 0;
      }
    }
    if (s.squeaking > 0) s.squeaking -= dt;

    // Face, ears and the idle repertoire while resting.
    const awake = !s.asleep;
    s.headDy = ease(s.headDy, 0, 10, dt);
    if (s.act) {
      s.act.t += dt;
      ACTS[s.act.name].run(s.act);
      if (s.act.t >= ACTS[s.act.name].dur) { s.act = null; s.face = 'open'; }
    } else if (awake) {
      s.face = 'open';
      s.blinkIn -= dt;
      if (s.blinkIn <= 0) { s.blinkIn = rand(2.2, 5.5); s.faceUntil = s.t + 0.14; }
      if (s.t < (s.faceUntil || 0)) s.face = 'blink';
      if (resting() && s.low > 0.9) {
        s.actIn -= dt;
        if (s.idle > SLEEP_AT - 3 && !s.yawned) { s.yawned = true; startAct('yawn'); }
        else if (s.actIn <= 0) {
          s.actIn = rand(2.5, 6);
          startAct(pickWeighted([['chew', 3], ['sniff', 2], ['look', 1.4], ['sway', 1]]));
        }
      }
    }
    if (s.t > (s.earUntil || 0)) {
      s.ear = 'down';
      s.earIn -= dt;
      if (s.earIn <= 0 && awake) { s.ear = 'twitch'; s.earUntil = s.t + 0.22; s.earIn = rand(2.5, 7); }
    }

    // Sleep: after a yawn and enough quiet, eyes close, zeds drift up and, in the spring, a bubble.
    if (!s.asleep && resting() && s.idle > SLEEP_AT && !s.act && !s.hover) s.asleep = true;
    if (s.asleep) {
      s.face = 'sleep';
      if (s.idle < FREEZE_AT && Math.random() < dt * 0.9) emit('zed', sx(12) - (s.back ? 3 : 0), 5 + s.low * 2, { vx: s.back ? 1.1 : -1.1, vy: -2, life: 1.8 });
      if (s.onsen && s.idle < FREEZE_AT) {
        s.bubbleT += dt;
        const cycle = s.bubbleT % 5.5;
        s.bubble = cycle < 3.6 ? 0.6 + cycle / 3.6 * 1.9 + Math.sin(s.t * 1.6) * 0.15 : 0;
        if (cycle >= 3.6 && cycle - dt < 3.6) for (let i = 0; i < 5; i += 1) emit('spark', sx(27), 11 + s.low * 3, { vx: rand(-6, 6), vy: rand(-6, 2), g: 10, life: 0.35 });
      } else s.bubble = ease(s.bubble, 0, 8, dt);
    } else s.bubble = ease(s.bubble, 0, 8, dt);

    // Steam from the spring.
    if (s.water < 17 && s.idle < FREEZE_AT && Math.random() < dt * 3.5) emit('steam', rand(1, W - 2), s.water - 0.5, { vx: rand(-0.6, 0.6), vy: -rand(2, 3.2), wob: rand(0, 6), life: rand(1.4, 2.2) });

    // Visitors: one at a time, every so often while the capybara rests, alternating in kind.
    if (!s.bird && !s.fly && resting() && s.low > 0.9 && s.idle < FREEZE_AT - 10) {
      s.visitIn -= dt;
      if (s.visitIn <= 0) {
        const who = pickWeighted(s.lastVisitor === 'bird' ? [['fly', 3], ['bird', 2]] : [['bird', 3], ['fly', 1]]);
        s.lastVisitor = who;
        if (who === 'bird') s.bird = { phase: 'in', x: -6, y: -1, tx: 6, ty: 6, frame: 'fly', flap: 0, species: Math.floor(Math.random() * BIRDS.length), onBack: false, stay: rand(6, 10), next: 1.2 };
        else s.fly = { phase: 'in', x: 24, y: -3, t: 0, flap: 0 };
      }
    }
    updateBird(dt);
    updateFly(dt);

    for (const p of s.particles) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += (p.vx + (p.wob != null ? Math.sin(s.t * 3 + p.wob) * 0.8 : 0)) * dt;
      p.y += p.vy * dt;
      p.a = clamp(1 - p.age / p.life, 0, 1);
    }
    s.particles = s.particles.filter((p) => p.age < p.life);
  };

  // Birds hop along the back, peck at the fruit and chirp, then leave.
  const updateBird = (dt) => {
    const b = s.bird;
    if (!b) return;
    b.flap = Math.floor(s.t * 9) % 2;
    // Bird positions are in sprite space (cx() mirrors them with the capybara).
    if (b.phase === 'in') {
      // Flies in absolute coordinates, then rides the back (y relative to the body) once landed.
      const landY = b.ty + s.low * 3;
      b.x = ease(b.x, b.tx, 3.2, dt); b.y = ease(b.y, landY, 3.2, dt);
      if (Math.abs(b.x - b.tx) < 0.35 && Math.abs(b.y - landY) < 0.35) { b.phase = 'perch'; b.x = b.tx; b.y = b.ty; b.frame = 'perch'; b.onBack = true; }
    } else if (b.phase === 'perch') {
      b.stay -= dt; b.next -= dt;
      b.x = ease(b.x, b.tx, 8, dt);
      if (b.next <= 0) {
        b.next = rand(0.8, 1.8);
        const what = pickWeighted([['hop', 3], ['peck', 2], ['chirp', 2], ['rest', 2]]);
        if (what === 'hop') b.tx = clamp(b.tx + (Math.random() < 0.5 ? -2 : 2), 3, 8);
        b.frame = what === 'peck' ? 'peck' : 'perch';
        if (what === 'peck') later('peckOff', () => { if (s.bird) s.bird.frame = 'perch'; }, 260);
        if (what === 'chirp') emit('note', sx(b.x + 3) - (s.back ? 2 : 0), b.y + s.low * 3 - 3, { vx: s.back ? -1.5 : 1.5, vy: -3, life: 0.9 });
      }
      if (b.stay <= 0 || !resting()) { b.phase = 'out'; b.frame = 'fly'; b.onBack = false; b.y += s.low * 3; }
    } else {
      b.x += 18 * dt; b.y -= 8 * dt;
      if (b.x > W + 6 || b.y < -6) { s.bird = null; s.visitIn = rand(8, 16); }
    }
  };

  // The butterfly flutters round the head, lands on the nose (cross-eyed if awake), flies off.
  const updateFly = (dt) => {
    const f = s.fly;
    if (!f) return;
    f.t += dt;
    f.flap = Math.floor(s.t * (f.phase === 'nose' ? 3 : 12)) % 2;
    const noseX = 23, noseY = 7 + s.low * 3;
    if (f.phase === 'in') {
      f.x = noseX + Math.sin(f.t * 2.6) * 5; f.y = noseY - 4 + Math.cos(f.t * 3.4) * 2.5;
      if (f.t > 3.5) f.phase = 'land';
    } else if (f.phase === 'land') {
      f.x = ease(f.x, noseX, 6, dt); f.y = ease(f.y, noseY, 6, dt);
      if (Math.abs(f.y - noseY) < 0.3) { f.phase = 'nose'; f.t = 0; }
    } else if (f.phase === 'nose') {
      f.x = noseX; f.y = noseY;
      if (!s.act && !s.asleep) s.face = 'cross';
      if (f.t > 1.8 || !resting()) { f.phase = 'out'; f.t = 0; s.face = 'open'; }
    } else {
      f.x += Math.sin(f.t * 6) * 0.3 + 6 * dt; f.y -= 7 * dt;
      if (f.y < -4) { s.fly = null; s.visitIn = rand(8, 16); }
    }
  };

  const frame = (now) => {
    s.raf = 0;
    const dt = clamp((now - (s.last || now)) / 1000, 0.001, 0.05);
    s.last = now;
    update(dt);
    root.style.transform = `translate3d(${s.x.toFixed(1)}px, 0, 0)`;
    root.classList.toggle('is-left', s.x + CAPY_W + 160 > (document.documentElement.clientWidth || innerWidth));
    render();
    if (active()) s.raf = requestAnimationFrame(frame);
    else s.last = 0;
  };
  const kick = () => { if (!still && !s.raf && !document.hidden) { s.last = 0; s.raf = requestAnimationFrame(frame); } };
  const wake = (how) => {
    const wasAsleep = s.asleep;
    s.idle = 0;
    s.asleep = false;
    s.yawned = false;
    s.face = 'open';
    if (wasAsleep && how === 'hover') { s.popcorn = 1.1; s.fruitDy = 0.01; s.hopV = 14; speak('wheek!!', 900); }
    if (wasAsleep && how === 'scroll') s.wokeAt = s.t;
    kick();
  };

  // ------------------------------------------------ scroll, settle, click

  const place = () => {
    s.queued = false;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    root.hidden = max <= 1;
    if (root.hidden) return;
    const vw = document.documentElement.clientWidth || innerWidth;
    const p = clamp(scrollY / max, 0, 1);
    // The run is the clear stretch of the top bar between the logo and the first visible
    // control, so the capybara never walks over either. Where that stretch is too short
    // (phones and small tablets) it walks just below the bar instead, so it still never covers
    // the logo or a control. Without a top bar it uses the whole width at the top.
    let lo = 0, hi = Math.max(0, vw - CAPY_W);
    let rowTop = 2;
    const bar = document.querySelector('.topbar');
    const brand = document.querySelector('.topbar .brand');
    const first = [...document.querySelectorAll('.topbar nav > *')].find((n) => n.offsetParent !== null);
    if (brand && first) {
      const a = brand.getBoundingClientRect().right + 4;
      const b = first.getBoundingClientRect().left - 4 - CAPY_W;
      if (b - a >= 24) { lo = a; hi = b; }
      else if (bar) rowTop = Math.ceil(bar.getBoundingClientRect().bottom) + 6;
    }
    if (s.rowTop !== rowTop) { s.rowTop = rowTop; root.style.top = `${rowTop}px`; }
    s.tx = lo + p * (hi - lo);
    if (s.x == null || still) {
      s.x = s.tx;
      root.style.transform = `translate3d(${s.x.toFixed(1)}px, 0, 0)`;
    }
    const atEnd = p >= 0.995;
    if (atEnd !== s.end) {
      s.end = atEnd;
      if (still) {
        s.onsen = atEnd;
        s.water = atEnd ? 15 : H;
        render();
      } else if (!atEnd && s.onsen) { s.onsen = false; s.shake = 0.9; speak('brrr', 900); }
    }
    kick();
  };

  // Scrolling has stopped: soak at the bottom of the page, otherwise stand (the loaf comes later).
  const settle = () => {
    if (s.end) {
      if (!s.onsen && !still) speak('ahh…', 1600);
      s.onsen = true;
      s.lowTo = 1;
      s.back = false;
    } else {
      s.lowTo = 0;
    }
    kick();
  };

  const schedule = () => {
    if (s.queued) return;
    s.queued = true;
    requestAnimationFrame(place);
  };

  const onScroll = () => {
    const y = scrollY;
    const dy = y - s.y;
    s.y = y;
    schedule();
    if (still || !dy) return;
    const now = s.t;
    const gap = clamp(performance.now() / 1000 - (s.lastWall || 0), 0.016, 0.1);
    s.lastWall = performance.now() / 1000;
    s.scrollV = Math.max(s.scrollV * 0.6, Math.abs(dy) / gap);
    s.lastScroll = now;
    if (s.asleep) wake('scroll');
    // Browsers ease a big scroll in, so judge "fast" over the first moments after waking.
    if (s.t - (s.wokeAt ?? -9) < 0.3 && s.scrollV > 1800) {
      s.wokeAt = -9;
      s.startle = 0.5;
      emit('bang', sx(26), 4, { vy: -2, life: 0.8 });
    }
    s.idle = 0;
    s.act = null;
    s.lowTo = 0;
    later('stand', () => settle(), 450);
    later('loaf', () => { if (!s.end) { s.lowTo = 1; kick(); } }, 2400);
    kick();
  };

  const squeak = () => {
    wake('click');
    speak(Math.random() < 1 / 8 ? 'fetch?' : SAYINGS[Math.floor(Math.random() * SAYINGS.length)]);
    later('dispatch', () => document.dispatchEvent(new CustomEvent('fetch:open')), 320);
    if (still) return;
    s.squeaking = 0.38;
    s.hopV = 19;
    s.fruitDy = Math.max(s.fruitDy, 0.01);
    s.fruitV += rand(-3, 3);
    emit('heart', sx(s.back ? 18 : 4), 4 + s.low * 3, { vx: s.back ? 2 : -2, vy: -5, life: 0.9 });
    if (s.bird && s.bird.phase === 'perch') s.bird.stay = 0;
    if (s.fly) s.fly.phase = 'out';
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
    if (!s.raf) render();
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
  btn.addEventListener('pointerenter', () => { s.hover = true; wake('hover'); });
  btn.addEventListener('pointerleave', () => { s.hover = false; kick(); });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      return;
    }
    s.y = scrollY;
    place();
    kick();
  });

  place();
  if (still) {
    // Reduced motion: one still frame, a loaf (or a soak at the bottom of the page).
    s.low = s.lowTo = 1;
    s.onsen = s.end;
    s.water = s.end ? 15 : H;
    render();
    return;
  }
  settle();
  later('loaf', () => { if (!s.end) { s.lowTo = 1; kick(); } }, 2400);
}
