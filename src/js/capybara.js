// A capybara with a yuzu on its head, ambling along the top edge as the scroll-progress marker.
// It glides to its place on the bar, walks while the page scrolls (and bounds along, kicking up
// dust, when the scroll is fast), swings round when it changes direction, then settles into a
// loaf. Resting, it nibbles a blade of grass, sniffs, looks about, tosses its yuzu, flaps its
// ears, stretches, yawns and dozes off, and birds and the odd butterfly come to visit. At the
// bottom of the page it sinks into a steaming hot spring, and shakes itself dry when it climbs
// out. The fruit takes the colour of the project on screen. Clicking squeaks, tosses the fruit
// and dispatches `fetch:open` for the quick-jump palette.
//
// The capybara is a small jointed figure drawn with canvas paths: a body that bobs, tilts and
// squashes, four legs that keep their feet planted, and a head with its own neck, jaw, ear and
// eyelid. Every joint eases towards its target, so any action can be cut short without a jump.
// One requestAnimationFrame loop runs only while something moves and stops completely once the
// capybara is fast asleep, so an idle mascot costs nothing.

export const W = 90; // the mascot's box, in CSS pixels
export const H = 60;
// The canvas is larger than the box, so tossed fruit, steam and visitors have room.
export const PAD = { left: 24, right: 24, top: 16, bottom: 6 };
export const VIEW_W = W + PAD.left + PAD.right;
export const VIEW_H = H + PAD.top + PAD.bottom;

const GROUND = 57.5; // where the feet stand
const LOAF_DROP = 7.5; // how far the body sinks into a loaf
const SPRING_Y = 45; // the surface of the hot spring
const DRY_Y = H + 4; // the same surface when the spring is away, just out of sight
const TAU = Math.PI * 2;
const DEFAULT_FRUIT = 'rgb(255, 176, 64)';

const FUR = {
  light: '#d9a272', mid: '#b97e52', dark: '#8a5738', far: '#6d432c', line: '#5b3522',
  muzzle: '#8d5c40', nose: '#3a2219', foot: '#4a2d20', ear: '#7a4a32', earIn: '#a86a4c',
  eye: '#1b100b', blush: '#e8785a',
};
const BIRDS = [
  { back: '#5d8fc8', breast: '#f2d765', cap: '#e9edf5' }, // blue tit
  { back: '#7a5f4b', breast: '#e0663a', cap: '#7a5f4b' }, // robin
  { back: '#dcae28', breast: '#fff1a8', cap: '#f4cf4e' }, // canary
];

// ---------------------------------------------------------------- helpers

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const frac = (v) => ((v % 1) + 1) % 1;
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
  `rgb(${Math.round(lerp(r, r2, t))}, ${Math.round(lerp(g, g2, t))}, ${Math.round(lerp(b, b2, t))})`;
export function fruitPalette(css) {
  const rgb = parseRgb(css);
  return { base: mix(rgb, rgb, 0), shade: mix(rgb, [70, 20, 10], 0.38), light: mix(rgb, [255, 255, 235], 0.6) };
}

// ---------------------------------------------------------------- the pose

/** Every joint at rest. `paint` takes any subset; the live mascot eases between these. */
export const REST = {
  low: 0, // 0 standing, 1 loafing
  lift: 0, // body bob, px
  jump: 0, // whole capybara off the ground, px
  pitch: 0, // body tilt; positive puts the chest down
  squash: 0, // positive is wider and flatter
  walk: 0, // how much of each gait is in the legs, 0–1
  run: 0,
  phase: 0, // leg cycle, 0–1 repeating
  headX: 0,
  headY: 0, // positive is down
  headRot: 0, // positive is nose down
  shake: 0, // sideways shiver, px
  lid: 0.22, // 0 wide awake, 0.22 its usual half-lidded calm, 1 shut
  smile: 0, // 1 turns the eye into a happy arc
  gazeX: 0,
  gazeY: 0,
  jaw: 0, // 0 shut, 1 mid-yawn
  chew: 0, // sideways grind of the jaw, −1 to 1
  nose: 0, // nose twitch, 0–1
  ear: 0, // positive perks up, negative lies back
  grass: 0, // length of the blade of grass in its mouth, 0–1
};

// ---------------------------------------------------------------- painting

function fillEllipse(ctx, x, y, rx, ry, style, rot = 0) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}
function strokePath(ctx, style, width, draw) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  draw(ctx);
  ctx.stroke();
}

/** Where a foot is in its step: planted and sliding back, or swinging forward through the air. */
function footStep(p, legOffsets) {
  const run = p.run / Math.max(0.001, p.walk + p.run);
  const u = frac(p.phase + lerp(legOffsets[0], legOffsets[1], run));
  const duty = lerp(0.62, 0.42, run);
  const reach = p.walk * 5 + p.run * 10;
  const height = p.walk * 4 + p.run * 6.5;
  if (u < duty) return { x: reach * (1 - (2 * u) / duty), y: 0 };
  const v = (u - duty) / (1 - duty);
  return { x: reach * (2 * smooth(v) - 1), y: Math.sin(Math.PI * v) * height };
}

// Hip position on the body, foot offset when loafing, and step timing [walking, running].
const LEGS = {
  farHind: { x: 23, y: 43, bend: -1, tuck: 6, steps: [0.5, 0.08], far: true },
  farFore: { x: 53, y: 42, bend: 1, tuck: 8, steps: [0.75, 0.6], far: true },
  nearHind: { x: 16, y: 42, bend: -1, tuck: 7, steps: [0, 0], far: false },
  nearFore: { x: 47, y: 43, bend: 1, tuck: 9, steps: [0.25, 0.5], far: false },
};

/**
 * Paints one frame. `scene` is a plain object, so the same function serves the live mascot and a
 * contact sheet of poses: any joint from REST, plus
 *   dir (1 facing right → −1 facing left; values between are mid-turn);  fruit (CSS colour);
 *   fruitX, fruitY (height above the head), fruitRot;  water (surface y, or null);  t (seconds);
 *   bird { x, y, frame, flap, species, onBack };  fly { x, y, flap };
 *   bubble (radius of a sleep bubble);  particles [{ kind, x, y, a }].
 * Positions are CSS pixels inside the 90 × 60 box. Particles are in screen space; everything
 * else mirrors with the capybara.
 */
export function paint(ctx, scene) {
  const p = { ...REST, ...scene };
  const k = ctx.canvas.width / VIEW_W;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, PAD.left * k, PAD.top * k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 1;
  const wet = p.water != null && p.water < H;
  if (wet) paintSpringBack(ctx, p);

  ctx.save();
  // Mirror about the middle of the box. Mid-turn the figure narrows, like a card swinging round.
  const dir = p.dir ?? 1;
  ctx.translate(W / 2, 0);
  ctx.scale(Math.abs(dir) < 0.16 ? 0.16 * (dir < 0 ? -1 : 1) : dir, 1);
  ctx.translate(-W / 2 + p.shake, 0);
  paintCapybara(ctx, p);
  if (p.fly) paintButterfly(ctx, p.fly);
  ctx.restore();

  if (wet) paintSpringFront(ctx, p);
  paintParticles(ctx, p.particles || [], p.fruit);
  ctx.globalAlpha = 1;
}

function furGradient(ctx, top, bottom) {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, FUR.light);
  g.addColorStop(0.42, FUR.mid);
  g.addColorStop(1, FUR.dark);
  return g;
}

function paintCapybara(ctx, p) {
  const drop = p.low * LOAF_DROP - p.lift - p.jump;
  const cos = Math.cos(p.pitch);
  const sin = Math.sin(p.pitch);
  const sx = 1 + p.squash * 0.5;
  const sy = 1 - p.squash;
  // Body space → box space: squash about the belly, tilt about the middle, then drop.
  const onBody = (x, y) => {
    const dx = (x - 32) * sx;
    const dy = (y - 50) * sy + 10;
    return [32 + dx * cos - dy * sin, 40 + dx * sin + dy * cos + drop];
  };

  // Fur is lit from above; the gradient hangs on the body, so the legs and haunch blend into it.
  const fur = furGradient(ctx, 22 + drop, 52 + drop);

  const paintLeg = (leg) => {
    const [hx, hy] = onBody(leg.x, leg.y);
    const step = footStep(p, leg.steps);
    const fx = leg.x + step.x + p.low * leg.tuck;
    const fy = GROUND - 2 - step.y - p.jump;
    const bend = leg.bend * (2 + step.y * 0.7) * (1 - p.low);
    strokePath(ctx, leg.far ? FUR.far : fur, leg.far ? 7 : 7.8, (c) => {
      c.moveTo(hx, hy);
      c.quadraticCurveTo((hx + fx) / 2 + bend, (hy + fy) / 2, fx, fy - 1);
    });
    const tilt = step.y * 0.07;
    fillEllipse(ctx, fx + 1.4, fy + 0.2, 4.6, 2.3, leg.far ? FUR.nose : FUR.foot, tilt);
    if (!leg.far) {
      strokePath(ctx, FUR.nose, 0.7, (c) => {
        c.moveTo(fx + 2.6, fy - 0.6); c.lineTo(fx + 3.2, fy + 1);
        c.moveTo(fx + 4.3, fy - 0.3); c.lineTo(fx + 4.7, fy + 0.9);
      });
    }
  };
  paintLeg(LEGS.farHind);
  paintLeg(LEGS.farFore);

  // The barrel of a body, rump to neck.
  ctx.save();
  const [ox, oy] = onBody(32, 40);
  ctx.translate(ox, oy);
  ctx.rotate(p.pitch);
  ctx.scale(sx, sy);
  ctx.translate(-32, -40);
  ctx.beginPath();
  ctx.moveTo(4.5, 39);
  ctx.bezierCurveTo(4, 28, 13, 22.5, 26, 22.5);
  ctx.bezierCurveTo(37, 22.5, 44, 24.5, 52, 23);
  ctx.bezierCurveTo(61, 25, 63, 40, 56, 46);
  ctx.bezierCurveTo(48, 51.5, 20, 52, 11.5, 49);
  ctx.bezierCurveTo(6, 47.5, 4.6, 44, 4.5, 39);
  ctx.closePath();
  ctx.save();
  const coat = furGradient(ctx, 22, 52);
  ctx.fillStyle = coat;
  ctx.fill();
  ctx.clip();
  // A shadow under the jaw separates the head from the shoulder.
  fillEllipse(ctx, 57, 41, 13, 9, 'rgba(74, 40, 24, 0.34)');
  ctx.restore();
  // Coarse fur: a few short flicks along the flank.
  strokePath(ctx, 'rgba(91, 53, 34, 0.42)', 0.9, (c) => {
    for (const [x, y] of [[22, 29], [30, 27.5], [37, 31], [28, 35], [41, 37], [34, 41]]) { c.moveTo(x, y); c.lineTo(x - 3, y + 1.3); }
  });
  ctx.restore();

  paintLeg(LEGS.nearHind);
  paintLeg(LEGS.nearFore);
  // The curve of the haunch.
  const [qx, qy] = onBody(17, 41);
  strokePath(ctx, 'rgba(91, 53, 34, 0.55)', 1.1, (c) => c.arc(qx, qy, 9.5, -1.25, 0.7));

  if (p.bird) {
    const [bx, by] = p.bird.onBack ? onBody(p.bird.x, p.bird.y) : [p.bird.x, p.bird.y];
    paintBird(ctx, p.bird, bx, by);
  }

  // The head turns about the top of the neck.
  const [nx, ny] = onBody(54, 33);
  ctx.save();
  ctx.translate(nx + p.headX, ny + p.headY);
  ctx.rotate(p.headRot + p.pitch * 0.35);
  ctx.translate(-54, -33);
  paintHead(ctx, p);
  ctx.restore();
}

function paintHead(ctx, p) {
  // Far ear, just showing behind the skull.
  paintEar(ctx, 60.5, 20.5, p.ear, true);

  // The lower jaw sits behind the muzzle and drops away from it.
  const jaw = p.jaw * 8 + Math.abs(p.chew) * 0.7;
  if (jaw > 0.2) {
    ctx.save();
    ctx.translate(66, 37);
    ctx.rotate(p.jaw * 0.16);
    ctx.translate(-66, -37);
    ctx.beginPath();
    ctx.moveTo(62, 34);
    ctx.lineTo(80 + p.chew, 35 + jaw);
    ctx.quadraticCurveTo(80.5 + p.chew, 40 + jaw, 74, 40.2 + jaw * 0.9);
    ctx.quadraticCurveTo(64, 41, 58, 39);
    ctx.closePath();
    ctx.fillStyle = FUR.dark;
    ctx.fill();
    ctx.restore();
    if (p.jaw > 0.15) {
      ctx.beginPath();
      ctx.moveTo(68, 36);
      ctx.lineTo(83, 36);
      ctx.lineTo(79, 35.5 + jaw * 0.95);
      ctx.quadraticCurveTo(72, 37 + jaw, 68, 36);
      ctx.fillStyle = '#5a1f22';
      ctx.fill();
      fillEllipse(ctx, 75.5, 35.8 + jaw * 0.8, 3.4, 1.4, '#d9777a', 0.1);
      ctx.fillStyle = '#fff3dc'; // the two front teeth
      ctx.fillRect(80, 35.6, 2.6, 2.6);
    }
  }

  // Blade of grass, held in the front of the mouth and getting shorter.
  if (p.grass > 0.03) {
    const n = p.grass * 13;
    const gy = 36.6 + p.chew * 0.5;
    strokePath(ctx, '#7fcf55', 1.5, (c) => { c.moveTo(80, gy); c.quadraticCurveTo(82 + n * 0.6, gy - 1.5, 82 + n, gy + 1.5 + p.chew * 1.6); });
    if (p.grass > 0.35) fillEllipse(ctx, 82 + n * 0.55, gy - 2 + p.chew * 0.6, 3 * p.grass, 1.2, '#9be070', -0.5);
  }

  // Skull and that long, square muzzle.
  const nose = p.nose * 0.9;
  ctx.beginPath();
  ctx.moveTo(50, 31);
  ctx.bezierCurveTo(50, 23, 55, 18.6, 62, 18.8);
  ctx.bezierCurveTo(69, 19, 74, 20.4, 80, 20.6 - nose);
  ctx.bezierCurveTo(86, 20.8, 88, 23.6, 88, 28 - nose * 0.5);
  ctx.bezierCurveTo(88.2, 34.6, 87, 38.8, 81, 39.4);
  ctx.bezierCurveTo(74, 40, 68, 42.4, 60, 42.2);
  ctx.bezierCurveTo(53, 41.8, 50, 38, 50, 31);
  ctx.closePath();
  const fur = ctx.createLinearGradient(60, 18, 64, 43);
  fur.addColorStop(0, '#e2ae7e');
  fur.addColorStop(0.45, '#c18558');
  fur.addColorStop(1, '#935f3f');
  ctx.fillStyle = fur;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // The darker velvet of the muzzle, and warm cheeks.
  const velvet = ctx.createLinearGradient(71, 0, 87, 0);
  velvet.addColorStop(0, 'rgba(110, 66, 45, 0)');
  velvet.addColorStop(1, 'rgba(110, 66, 45, 0.85)');
  ctx.fillStyle = velvet;
  ctx.fillRect(68, 15, 24, 30);
  ctx.globalAlpha = 0.34 + p.smile * 0.3;
  fillEllipse(ctx, 65.5, 33.6, 3.8, 2.4, FUR.blush);
  ctx.globalAlpha = 1;
  ctx.restore();

  // Nose and mouth.
  fillEllipse(ctx, 85.4, 25 - nose, 1.9, 2.3 + p.nose * 0.3, FUR.nose, -0.15);
  fillEllipse(ctx, 85.6, 24 - nose, 0.7, 0.5, 'rgba(255, 235, 215, 0.5)');
  strokePath(ctx, FUR.line, 1.1, (c) => {
    c.moveTo(85.8, 27.6 - nose * 0.6);
    c.quadraticCurveTo(84.6, 33 + p.chew * 0.4, 81.5, 34 + p.chew * 0.5);
    c.quadraticCurveTo(77.5, 35.2, 74.8 - p.smile, 32.8 - p.smile * 1.2);
  });
  ctx.fillStyle = 'rgba(58, 34, 25, 0.6)'; // whisker spots
  for (const [x, y] of [[80, 29.2], [78, 31], [81.2, 31.4]]) ctx.fillRect(x, y, 0.9, 0.9);

  paintEye(ctx, p);
  paintEar(ctx, 55.6, 21.6, p.ear, false);
  paintFruit(ctx, p);
}

function paintEye(ctx, p) {
  const x = 69.2;
  const y = 26.4;
  if (p.smile > 0.5 || p.lid > 0.86) {
    // Shut: a contented curve downwards asleep, upwards when pleased.
    const up = p.smile > 0.5 ? -1 : 1;
    strokePath(ctx, FUR.eye, 1.5, (c) => { c.moveTo(x - 3, y + 0.6); c.quadraticCurveTo(x, y + 0.6 + up * 3, x + 3, y + 0.6); });
    return;
  }
  fillEllipse(ctx, x, y + 0.2, 3.4, 3.5, 'rgba(91, 53, 34, 0.32)');
  ctx.save();
  // The lid comes down over the eye from above.
  const top = y - 3.1 + p.lid * 5.6;
  ctx.beginPath();
  ctx.rect(x - 5, top, 10, 10);
  ctx.clip();
  fillEllipse(ctx, x, y, 2.7, 3, FUR.eye);
  fillEllipse(ctx, x + 0.9 + p.gazeX, y - 0.5 + p.gazeY, 1, 1, '#ffffff');
  ctx.restore();
  strokePath(ctx, FUR.line, 0.9, (c) => { c.moveTo(x - 2.9, top + 1); c.quadraticCurveTo(x, top - 1 + p.lid, x + 2.9, top + 1); });
}

function paintEar(ctx, x, y, perk, far) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.42 + perk * 0.42);
  const tall = 1 + Math.max(0, perk) * 0.16;
  fillEllipse(ctx, 0, -2.4 * tall, 2.9, 3.9 * tall, far ? FUR.far : FUR.ear);
  if (!far) fillEllipse(ctx, 0.5, -2 * tall, 1.5, 2.4 * tall, FUR.earIn);
  ctx.restore();
}

function paintFruit(ctx, p) {
  const c = fruitPalette(p.fruit);
  const r = 5.7;
  ctx.save();
  ctx.translate(64.5 + (p.fruitX || 0), 14.4 - (p.fruitY || 0));
  ctx.rotate(p.fruitRot || 0);
  const skin = ctx.createRadialGradient(-1.8, -2.2, 0.6, 0, 0, r * 1.15);
  skin.addColorStop(0, c.light);
  skin.addColorStop(0.42, c.base);
  skin.addColorStop(1, c.shade);
  fillEllipse(ctx, 0, 0, r, r * 0.92, skin);
  strokePath(ctx, '#4b7a2e', 1.2, (q) => { q.moveTo(0, -r * 0.8); q.lineTo(0.5, -r * 1.12); });
  ctx.fillStyle = '#6cc24a';
  ctx.beginPath();
  ctx.moveTo(0.3, -r * 0.98);
  ctx.quadraticCurveTo(2.6, -r * 1.75, 6.4, -r * 1.12);
  ctx.quadraticCurveTo(3.4, -r * 0.62, 0.3, -r * 0.98);
  ctx.fill();
  ctx.restore();
}

/** The yuzu and its leaf alone, for their own layer. Same drawing and place as in `paint`. */
export function paintFruitOnly(ctx, scene) {
  const p = { ...REST, ...scene };
  const k = ctx.canvas.width / VIEW_W;
  ctx.setTransform(k, 0, 0, k, PAD.left * k, PAD.top * k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  paintFruit(ctx, p);
}

function paintBird(ctx, b, x, y) {
  // (x, y) is where its feet touch.
  const c = BIRDS[b.species || 0];
  const peck = b.frame === 'peck';
  const flying = b.frame === 'fly';
  ctx.save();
  ctx.translate(x, y - (flying ? 0 : 1.6));
  if (!flying) strokePath(ctx, '#3b2c24', 0.8, (q) => { q.moveTo(-0.8, -1); q.lineTo(-0.8, 1.6); q.moveTo(0.9, -1); q.lineTo(0.9, 1.6); });
  ctx.rotate(peck ? 0.75 : flying ? -0.12 : 0);
  ctx.fillStyle = c.back;
  ctx.beginPath(); // tail
  ctx.moveTo(-2.5, -4.4); ctx.lineTo(-8, -3.6); ctx.lineTo(-7.4, -1.8); ctx.lineTo(-2, -2);
  ctx.fill();
  fillEllipse(ctx, 0, -3.6, 4.2, 3.3, c.back, -0.25);
  fillEllipse(ctx, 1.3, -2.7, 2.8, 2.3, c.breast, -0.25);
  fillEllipse(ctx, 3, -7, 2.6, 2.5, c.cap);
  ctx.fillStyle = '#ffbe4d';
  ctx.beginPath(); ctx.moveTo(5.2, -7.8); ctx.lineTo(8, -6.7); ctx.lineTo(5.2, -6); ctx.fill();
  fillEllipse(ctx, 3.9, -7.4, 0.65, 0.65, '#17100c');
  if (flying) {
    ctx.fillStyle = c.back;
    ctx.beginPath();
    const up = lerp(-10, 3.5, b.flap || 0);
    ctx.moveTo(1.8, -4.6); ctx.quadraticCurveTo(-1.5, -4 + up, -6, -3.6 + up); ctx.quadraticCurveTo(-4.4, -3, -1.8, -3);
    ctx.fill();
  } else fillEllipse(ctx, -1.2, -3.8, 2.7, 1.5, 'rgba(30, 24, 30, 0.28)', 0.2);
  ctx.restore();
}

function paintButterfly(ctx, f) {
  const open = lerp(0.25, 1, f.flap || 0);
  ctx.save();
  ctx.translate(f.x, f.y);
  for (const side of [-1, 1]) {
    fillEllipse(ctx, side * 2.3 * open, -1.6, 2.5 * open, 2.9, '#c48ae0', side * 0.5);
    fillEllipse(ctx, side * 1.8 * open, 1.4, 1.8 * open, 1.8, '#f0c4ff', side * -0.4);
  }
  strokePath(ctx, '#2b2030', 1.1, (c) => { c.moveTo(0, -2.2); c.lineTo(0, 2.2); });
  ctx.restore();
}

// The hot spring is a round pool: the far rim is painted before the capybara, the water and near
// stones after it.
const STONES_BACK = [[-7, 6, 4], [6, 7, 3.4], [82, 7, 3.6], [96, 6.5, 4]];
const STONES_FRONT = [[-15, 5.5, 5, -8], [105, 5.5, 5, -8], [-13, 7.5, 6.5], [-3, 6, 4.6], [103, 7.5, 6.5], [93, 6, 4.4]];
function paintStones(ctx, stones, y, a) {
  ctx.globalAlpha = a;
  for (const [x, rx, ry, dy = 0] of stones) {
    fillEllipse(ctx, x, y + dy, rx, ry, '#4d5060');
    fillEllipse(ctx, x - rx * 0.15, y + dy - ry * 0.4, rx * 0.62, ry * 0.36, '#767a8e');
  }
  ctx.globalAlpha = 1;
}
const springAmount = (p) => clamp((DRY_Y - p.water) / 10, 0, 1);
function paintSpringBack(ctx, p) {
  ctx.globalAlpha = springAmount(p);
  fillEllipse(ctx, W / 2, p.water + 1.2, 57, 3.6, '#2f6f91');
  ctx.globalAlpha = 1;
  paintStones(ctx, STONES_BACK, p.water - 0.4, springAmount(p));
}
function paintSpringFront(ctx, p) {
  const y = p.water;
  const t = p.t || 0;
  const a = springAmount(p);
  const bottom = H + 1;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-13, y + 1.5);
  for (let x = -13; x <= 103; x += 4) ctx.lineTo(x, y + 1.6 + Math.sin(x * 0.14 + t * 2) * 0.55);
  ctx.quadraticCurveTo(106, bottom - 1, 88, bottom);
  ctx.lineTo(2, bottom);
  ctx.quadraticCurveTo(-16, bottom - 1, -13, y + 1.5);
  ctx.closePath();
  const water = ctx.createLinearGradient(0, y, 0, bottom);
  water.addColorStop(0, 'rgba(104, 186, 214, 0.86)');
  water.addColorStop(0.35, 'rgba(58, 138, 176, 0.93)');
  water.addColorStop(1, 'rgba(30, 84, 118, 0.97)');
  ctx.globalAlpha = a;
  ctx.fillStyle = water;
  ctx.fill();
  ctx.clip();
  // Rings spreading from the capybara, and a few drifting glints.
  for (let i = 0; i < 2; i += 1) {
    const r = frac(t * 0.22 + i / 2);
    ctx.globalAlpha = a * (1 - r) * 0.55;
    strokePath(ctx, '#d6f3ff', 0.9, (c) => c.ellipse(45, y + 3.4, 30 + r * 26, 2.4 + r * 4, 0, 0, TAU));
  }
  ctx.globalAlpha = a * 0.5;
  strokePath(ctx, '#d6f3ff', 0.9, (c) => {
    for (const [x, dy, n] of [[8, 9, 7], [34, 11.5, 10], [66, 8.5, 8], [84, 11.5, 5]]) {
      const gx = x + Math.sin(t * 0.8 + x) * 2.4;
      c.moveTo(gx, y + dy); c.lineTo(gx + n, y + dy);
    }
  });
  ctx.restore();
  // Two yuzu floating beside it.
  for (const [x, r] of [[-1, 3.6], [90, 3.1]]) {
    const by = y + 1 + Math.sin(t * 1.9 + x) * 0.8;
    ctx.globalAlpha = a;
    fillEllipse(ctx, x, by, r, r * 0.9, '#f2b632');
    fillEllipse(ctx, x - 1, by - 1.2, r * 0.36, r * 0.26, '#fff0b5');
    ctx.globalAlpha = a * 0.7;
    fillEllipse(ctx, x, by + r * 0.8, r * 1.35, r * 0.5, '#5aaccb');
  }
  paintStones(ctx, STONES_FRONT, H - 1.5, a);
}

function paintParticles(ctx, particles, fruit) {
  for (const q of particles) {
    const { x, y, a } = q;
    ctx.globalAlpha = a;
    if (q.kind === 'steam') {
      const r = 3 + (1 - a) * 6;
      const puff = ctx.createRadialGradient(x, y, 0, x, y, r * 1.3);
      puff.addColorStop(0, 'rgba(238, 246, 251, 0.5)');
      puff.addColorStop(1, 'rgba(238, 246, 251, 0)');
      ctx.globalAlpha = Math.sin(Math.PI * a) * 0.8;
      fillEllipse(ctx, x, y, r * 1.3, r * 1.1, puff);
    } else if (q.kind === 'dust') {
      ctx.globalAlpha = a * 0.55;
      fillEllipse(ctx, x, y, 1.4 + (1 - a) * 3, 1.2 + (1 - a) * 2.4, '#a9a196');
    } else if (q.kind === 'drop') fillEllipse(ctx, x, y, 1, 1.5, '#8fd0ea');
    else if (q.kind === 'spark') fillEllipse(ctx, x, y, 1.2 * a + 0.3, 1.2 * a + 0.3, fruitPalette(fruit).light);
    else if (q.kind === 'crumb') fillEllipse(ctx, x, y, 0.9, 0.7, '#8fd865');
    else if (q.kind === 'zed') {
      const n = 2 + (1 - a) * 2.6;
      strokePath(ctx, '#c9d4ff', 1.4, (c) => { c.moveTo(x - n, y - n); c.lineTo(x + n, y - n); c.lineTo(x - n, y + n); c.lineTo(x + n, y + n); });
    } else if (q.kind === 'heart') {
      ctx.fillStyle = fruitPalette(fruit).base;
      ctx.beginPath();
      ctx.moveTo(x, y + 4);
      ctx.bezierCurveTo(x - 7, y - 1, x - 3.4, y - 5, x, y - 1.6);
      ctx.bezierCurveTo(x + 3.4, y - 5, x + 7, y - 1, x, y + 4);
      ctx.fill();
    } else if (q.kind === 'note') {
      fillEllipse(ctx, x, y, 1.7, 1.3, '#ffe9a8', -0.3);
      strokePath(ctx, '#ffe9a8', 1, (c) => { c.moveTo(x + 1.4, y); c.lineTo(x + 1.4, y - 6); c.quadraticCurveTo(x + 2.4, y - 4.4, x + 4, y - 3.8); });
    } else if (q.kind === 'bang') {
      strokePath(ctx, '#ffe27a', 2.2, (c) => { c.moveTo(x, y - 6); c.lineTo(x, y); });
      fillEllipse(ctx, x, y + 3.6, 1.2, 1.2, '#ffe27a');
    } else if (q.kind === 'bubble') {
      // The sleep bubble's radius can dip just below zero as it fades; a negative radius throws.
      const r = Math.max(0, q.r);
      strokePath(ctx, 'rgba(214, 243, 255, 0.85)', 0.9, (c) => c.arc(x, y, r, 0, TAU));
      fillEllipse(ctx, x - r * 0.35, y - r * 0.4, r * 0.2, r * 0.14, '#ffffff', -0.6);
    }
  }
}

// ---------------------------------------------------------------- the live mascot

const make = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
const SAYINGS = ['wheek!', 'purr…', 'squeak!', 'ok I pull up', 'chill.', 'yuzu?'];

// How briskly each joint follows its target, per second. The rest use 12.
const SPEED = { lid: 26, chew: 30, nose: 34, jaw: 14, low: 6, walk: 10, run: 9, ear: 20, squash: 20, pitch: 14, grass: 9 };

// The idle repertoire. Each action nudges joint targets; `k` swells from 0 to 1 and back over its
// run, so it always starts and ends at rest.
const ACTS = {
  graze: { dur: 3.4, pose(a, t) { const bite = clamp((t - 0.4) / 2.7, 0, 1); a.grass = t < 0.2 ? 0 : 1 - bite; a.chew = Math.sin(t * 17); a.jaw = 0.07 + Math.abs(a.chew) * 0.05; a.headY = Math.sin(t * 17) * 0.4; } },
  sniff: { dur: 1.5, pose(a, t, k) { a.nose = Math.sin(t * 34) > 0 ? k : 0; a.headRot = -0.16 * k; a.headX = 1.5 * k; a.headY = -1 * k; a.lid = 0.12; } },
  look: { dur: 2.6, pose(a, t, k) { a.headRot = -0.24 * k; a.headY = -1.5 * k; a.lid = lerp(0.22, 0.02, k); a.gazeX = Math.sin(t * 2.6) * 0.8 * k; a.gazeY = -0.7 * k; a.ear = 0.8 * k; } },
  toss: { dur: 1.7, pose(a, t) { a.headY = t < 0.35 ? 3 : t < 0.55 ? -3 : t > 1.2 && t < 1.35 ? 1.6 : 0; a.lid = 0.04; a.gazeY = t > 0.4 && t < 1.2 ? -1 : 0; a.ear = 0.7; a.smile = t > 1.3 ? 1 : 0; } },
  flap: { dur: 0.9, pose(a, t, k) { a.headRot = Math.sin(t * 34) * 0.13 * k; a.ear = Math.sin(t * 40) * 1.5 * k; a.lid = 0.9; } },
  stretch: { dur: 2.4, pose(a, t, k) { a.low = 1 - 0.6 * k; a.pitch = 0.2 * k; a.headRot = -0.42 * k; a.headX = 1.5 * k; a.lid = lerp(0.22, 1, k); a.ear = -0.7 * k; } },
  yawn: { dur: 2, pose(a, t, k) { a.jaw = k * k; a.lid = lerp(0.3, 1, k); a.headRot = -0.24 * k; a.headY = -1.5 * k; a.ear = -0.6 * k; a.squash = -0.03 * k; } },
};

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
  const SLEEP_AT = 14;
  const FREEZE_AT = 44;
  const GRAVITY = 180; // px/s² for the fruit
  const s = {
    // where it is and how it moves
    x: null, tx: 0, clearTo: innerWidth, back: false, heading: 1, gait: 'stand', phase: 0, scrollV: 0, lastScroll: 0, y: scrollY,
    lowTo: 0, shake: 0, popcorn: 0, startle: 0,
    pose: { ...REST }, settling: false,
    // the fruit on its head
    fruit: DEFAULT_FRUIT, fruitX: 0, fruitV: 0, fruitY: 0, hopV: 0, spin: 0, spinV: 0,
    // the hot spring
    end: false, onsen: false, water: DRY_Y,
    // moods
    act: null, actIn: rand(1.5, 3), lastAct: '', blinkIn: rand(2, 5), blinkUntil: 0, earIn: rand(3, 7), earUntil: 0,
    yawned: false, asleep: false, bubble: 0, bubbleT: 0, squeaking: 0, hover: false,
    // visitors and effects
    bird: null, fly: null, visitIn: rand(7, 12), lastVisitor: 'fly', particles: [],
    t: 0, idle: 0, raf: 0, last: 0,
  };
  const T = {};
  const stop = (k) => { clearTimeout(T[k]); T[k] = 0; };
  const later = (k, fn, ms) => { stop(k); T[k] = setTimeout(fn, ms); };
  const sx = (x) => (s.back ? W - x : x);
  const ahead = (v) => (s.back ? -v : v);
  const resting = () => s.lowTo === 1 && s.gait === 'stand';
  const settled = () => resting() && s.pose.low > 0.9;
  const drop = () => s.pose.low * LOAF_DROP;
  const emit = (kind, x, y, extra = {}) => {
    if (s.particles.length < 48) s.particles.push({ kind, x, y, a: 1, vx: 0, vy: 0, g: 0, life: 1, age: 0, ...extra });
  };
  const speak = (text, ms = 1100) => {
    say.textContent = text;
    say.classList.add('is-on');
    later('sayOff', () => say.classList.remove('is-on'), ms);
  };
  const toss = (v) => { s.hopV = v; s.fruitY = Math.max(s.fruitY, 0.01); s.spinV = (TAU * GRAVITY) / (2 * v); s.spin = 0; };

  const render = () => {
    const ratio = clamp(window.devicePixelRatio || 1, 1, 3);
    const w = Math.round(VIEW_W * ratio);
    if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round(VIEW_H * ratio); }
    const particles = s.bubble > 0.8
      ? [...s.particles, { kind: 'bubble', x: sx(88 + s.bubble * 0.7), y: 28 + drop() + s.pose.headY, a: 1, r: s.bubble }]
      : s.particles;
    paint(ctx, {
      ...s.pose, phase: s.phase, dir: Math.sin((s.heading * Math.PI) / 2),
      fruit: s.fruit, fruitX: s.fruitX, fruitY: s.fruitY, fruitRot: s.spin + s.fruitX * 0.12,
      water: s.water < DRY_Y - 0.1 ? s.water : null, t: s.t, bird: s.bird, fly: s.fly, particles,
    });
  };

  // ------------------------------------------------ the loop

  const active = () =>
    s.gait !== 'stand' || s.settling || Math.abs((s.onsen ? SPRING_Y : DRY_Y) - s.water) > 0.06 ||
    Math.abs(s.tx - s.x) > 0.3 || s.particles.length > 0 || s.bird || s.fly || s.hopV !== 0 || s.fruitY > 0 ||
    Math.abs(s.fruitX) > 0.05 || Math.abs(s.fruitV) > 0.05 || s.shake > 0 || s.popcorn > 0 ||
    s.startle > 0 || s.squeaking > 0 || s.act || s.hover || s.bubble > 0.05 || (s.lowTo === 1 && s.idle < FREEZE_AT);

  const update = (dt) => {
    s.t += dt;
    s.idle += dt;

    // Glide along the bar towards the scroll position.
    if (s.x == null) s.x = s.tx;
    const before = s.x;
    s.x = ease(s.x, s.tx, 9, dt);
    const vx = (s.x - before) / dt;
    if (Math.abs(vx) > 12 && (vx < 0) !== s.back) { s.back = vx < 0; s.fruitV += ahead(-14); }
    const heading = s.back ? -1 : 1;
    s.heading += clamp(heading - s.heading, -dt * 7, dt * 7);
    const turning = 1 - Math.abs(s.heading);

    // Gait from how fast the page is scrolling.
    s.scrollV = ease(s.scrollV, 0, 5, dt);
    const scrolling = s.t - s.lastScroll < 0.18 && s.scrollV > 30;
    const gliding = Math.abs(vx) > 20;
    const moving = (scrolling || gliding) && !s.onsen;
    s.gait = moving ? (scrolling && s.scrollV > 2400 ? 'run' : 'walk') : 'stand';
    const running = s.gait === 'run';
    if (moving) {
      s.lowTo = 0;
      const rate = scrolling ? (running ? clamp(s.scrollV / 1400, 2.2, 3.4) : clamp(s.scrollV / 700, 1.1, 2.4)) : clamp(Math.abs(vx) / 30, 1, 2.4);
      s.phase += dt * rate;
      if (running && Math.random() < dt * 14) emit('dust', sx(rand(4, 20)), 57, { vx: ahead(-rand(10, 26)), vy: -rand(3, 9), life: 0.55 });
    }
    s.water = ease(s.water, s.onsen ? SPRING_Y : DRY_Y, s.onsen ? 2.4 : 3.5, dt);

    // Targets for every joint: rest, then the gait, then the mood on top.
    const a = { ...REST, low: s.lowTo, walk: s.gait === 'walk' ? 1 : 0, run: running ? 1 : 0 };
    const cycle = s.phase * TAU;
    if (s.gait === 'walk') {
      a.headY = Math.sin(cycle * 2) * 0.9;
      a.headRot = Math.sin(cycle * 2 + 0.8) * 0.03;
      a.pitch = Math.sin(cycle) * 0.018;
    } else if (running) {
      a.pitch = -Math.sin(cycle) * 0.13;
      a.headRot = Math.sin(cycle) * 0.1;
      a.headX = 2;
      a.squash = Math.cos(cycle) * 0.05;
      a.ear = -1;
      a.lid = 0.1;
    }
    if (resting() && s.idle < FREEZE_AT) {
      const breath = Math.sin(s.t * (s.asleep ? 1.5 : 2.3));
      a.squash -= breath * (s.asleep ? 0.028 : 0.016);
      a.headY -= breath * (s.asleep ? 0.6 : 0.35);
    }

    // Moods and the idle repertoire.
    updateMood(dt, a);

    if (s.popcorn > 0) { a.smile = 1; a.ear = 1; a.pitch = Math.sin(s.popcorn * 13) * 0.12; }
    if (s.startle > 0) { a.lid = 0; a.ear = 1; a.headRot = -0.14; a.headY = -2; }
    if (s.squeaking > 0) { a.jaw = 0.5; a.smile = 1; a.ear = 1; a.headRot = -0.12; }
    if (s.shake > 0) { a.lid = 1; a.ear = Math.sin(s.t * 40) * 1.4; a.headRot = Math.sin(s.t * 44) * 0.15; }

    let moved = 0;
    for (const j in a) {
      if (j === 'phase' || j === 'lift' || j === 'jump' || j === 'shake') continue;
      const next = ease(s.pose[j], a[j], SPEED[j] || 12, dt);
      moved = Math.max(moved, Math.abs(a[j] - next));
      s.pose[j] = next;
    }
    s.settling = moved > 0.01 || turning > 0.01;

    // The body leaves the ground: gait bob, the hop in a turn, popcorn jumps and a start.
    s.pose.lift = Math.abs(Math.sin(cycle)) * 1.1 * s.pose.walk + Math.max(0, Math.sin(cycle)) * 3.6 * s.pose.run;
    s.pose.jump = Math.sin(Math.PI * clamp(turning, 0, 1) / 2) * 3;
    if (s.popcorn > 0) {
      s.popcorn -= dt;
      const k = (1.1 - s.popcorn) / 0.55;
      s.pose.jump += Math.abs(Math.sin(Math.PI * k)) * (k < 1 ? 7 : 4);
      if (Math.random() < dt * 10) emit('spark', sx(rand(12, 66)), rand(26, 50), { vy: -rand(12, 27), vx: rand(-15, 15), g: 54, life: 0.5 });
    }
    if (s.startle > 0) { s.startle -= dt; s.pose.jump += Math.sin(Math.PI * clamp(1 - s.startle / 0.5, 0, 1)) * 5; }
    if (s.shake > 0) {
      s.shake -= dt;
      s.pose.shake = Math.sin(s.t * 48) * 1.8 * clamp(s.shake / 0.4, 0, 1);
      if (Math.random() < dt * 46) emit('drop', sx(rand(8, 80)), rand(24, 44), { vx: rand(-34, 34), vy: -rand(16, 34), g: 100, life: 0.6 });
    } else s.pose.shake = 0;

    updateFruit(dt);
    if (s.squeaking > 0) s.squeaking -= dt;

    // Steam from the spring.
    if (s.water < SPRING_Y + 6 && s.idle < FREEZE_AT && Math.random() < dt * 3) emit('steam', rand(4, W - 4), s.water - 2, { vx: rand(-2, 2), vy: -rand(8, 13), wob: rand(0, 6), life: rand(1.8, 2.8) });

    // Visitors: one at a time, every so often while the capybara rests, alternating in kind.
    if (!s.bird && !s.fly && settled() && s.idle < FREEZE_AT - 12) {
      s.visitIn -= dt;
      if (s.visitIn <= 0) {
        const who = pickWeighted(s.lastVisitor === 'bird' ? [['fly', 3], ['bird', 2]] : [['bird', 3], ['fly', 1]]);
        s.lastVisitor = who;
        if (who === 'bird') s.bird = { phase: 'in', x: -18, y: -8, tx: 26, frame: 'fly', flap: 0, species: Math.floor(Math.random() * BIRDS.length), onBack: false, stay: rand(6, 10), next: 1.2, hop: 0 };
        else s.fly = { phase: 'in', x: 84, y: -12, t: 0, flap: 0 };
      }
    }
    updateBird(dt);
    updateFly(dt);

    for (const p of s.particles) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += (p.vx + (p.wob != null ? Math.sin(s.t * 3 + p.wob) * 2.4 : 0)) * dt;
      p.y += p.vy * dt;
      p.a = clamp(1 - p.age / p.life, 0, 1);
    }
    s.particles = s.particles.filter((p) => p.age < p.life);
  };

  const updateMood = (dt, a) => {
    // An action in progress; scrolling cuts it short and the joints ease back.
    if (s.act) {
      const act = ACTS[s.act.name];
      const t = (s.act.t += dt);
      act.pose(a, t, Math.sin(Math.PI * clamp(t / act.dur, 0, 1)));
      if (s.act.name === 'toss' && !s.act.thrown && t > 0.36) { s.act.thrown = true; toss(64); }
      if (s.act.name === 'graze' && a.grass > 0.05 && Math.random() < dt * 5) emit('crumb', sx(82), 38 + drop(), { vx: rand(-6, 6), vy: -4, g: 70, life: 0.45 });
      if (t >= act.dur) s.act = null;
    } else if (!s.asleep) {
      s.blinkIn -= dt;
      if (s.blinkIn <= 0) { s.blinkIn = rand(2.2, 5.5); s.blinkUntil = s.t + 0.13; }
      if (s.t < s.blinkUntil) a.lid = 1;
      if (settled() && !s.hover) {
        s.actIn -= dt;
        if (s.idle > SLEEP_AT - 3 && !s.yawned) { s.yawned = true; startAct('yawn'); }
        else if (s.actIn <= 0) {
          s.actIn = rand(1.6, 4);
          const pool = [['graze', 3], ['sniff', 2], ['look', 2], ['toss', 1.6], ['flap', 1.4], ['stretch', 1]];
          startAct(pickWeighted(pool.filter(([n]) => n !== s.lastAct && !(s.onsen && (n === 'stretch' || n === 'graze')) && !(s.bird && n === 'stretch'))));
        }
      }
    }
    // Soaking is bliss, and so is being petted.
    if (s.onsen && !s.act && !s.asleep) a.lid = Math.max(a.lid, 0.45);
    if (s.hover && !s.act && s.gait === 'stand') { a.smile = 1; a.ear = 0.6; a.headY += 1; a.headRot -= 0.06; }

    s.earIn -= dt;
    if (s.earIn <= 0 && !s.asleep) { s.earUntil = s.t + 0.26; s.earIn = rand(2.5, 7); }
    if (s.t < s.earUntil && !s.act) a.ear = Math.sin((s.earUntil - s.t) * 48) * 1.1;

    // The butterfly is worth going cross-eyed for.
    if (s.fly && s.fly.phase === 'nose' && !s.asleep) { a.lid = 0; a.gazeX = 0.9; a.gazeY = 0.4; a.headRot = 0; }

    // Sleep: after a yawn and enough quiet, eyes close, zeds drift up and, in the spring, a bubble.
    if (!s.asleep && resting() && s.idle > SLEEP_AT && !s.act && !s.hover) s.asleep = true;
    if (s.asleep) {
      a.lid = 1;
      a.headY += s.onsen ? 0.5 : 3;
      a.headRot = s.onsen ? 0 : 0.09;
      a.ear = -0.5;
      const awakeLoop = s.idle < FREEZE_AT;
      if (awakeLoop && Math.random() < dt * 0.8) emit('zed', sx(46), 18 + drop() * 0.6, { vx: ahead(-4), vy: -8, wob: 0, life: 2.1 });
      if (s.onsen && awakeLoop) {
        s.bubbleT += dt;
        const c = s.bubbleT % 5.5;
        s.bubble = c < 3.6 ? 1.2 + (c / 3.6) * 4 + Math.sin(s.t * 1.6) * 0.4 : 0;
        if (c >= 3.6 && c - dt < 3.6) for (let i = 0; i < 6; i += 1) emit('drop', sx(91), 28 + drop(), { vx: rand(-20, 20), vy: rand(-20, 6), g: 40, life: 0.35 });
        return;
      }
    }
    s.bubble = ease(s.bubble, 0, 8, dt);
  };
  const startAct = (name) => { s.act = { name, t: 0 }; s.lastAct = name; };

  // The fruit: a damped spring that sways with turns, steps and stops, plus a spinning toss.
  const updateFruit = (dt) => {
    s.fruitV += (-s.fruitX * 90 - s.fruitV * 7) * dt;
    if (s.gait !== 'stand') s.fruitV += Math.cos(s.phase * TAU * 2) * (s.gait === 'run' ? 90 : 34) * dt;
    s.fruitX = clamp(s.fruitX + s.fruitV * dt, -2.6, 2.6);
    if (s.fruitY <= 0 && s.hopV === 0) return;
    s.hopV -= GRAVITY * dt;
    s.fruitY += s.hopV * dt;
    s.spin = Math.min(TAU, s.spin + s.spinV * dt);
    if (s.fruitY > 0) return;
    s.fruitY = 0;
    s.spin = 0;
    s.spinV = 0;
    if (s.hopV < -36) {
      s.hopV = -s.hopV * 0.32;
      s.fruitV += rand(-12, 12);
      s.pose.headY += 1.6; // the head gives a little under the catch
      for (let i = 0; i < 4; i += 1) emit('spark', sx(rand(56, 73)), 17 + drop(), { vy: -rand(14, 26), vx: rand(-16, 16), g: 60, life: 0.4 });
    } else s.hopV = 0;
  };

  // Birds hop along the back, peck and chirp, then leave. They mirror with the capybara.
  const updateBird = (dt) => {
    const b = s.bird;
    if (!b) return;
    const flapping = Math.sin(s.t * 34) * 0.5 + 0.5;
    b.flap = flapping;
    if (b.phase === 'in') {
      const landY = 23 + drop();
      b.x = ease(b.x, b.tx, 2.8, dt);
      b.y = ease(b.y, landY, 2.8, dt);
      if (Math.abs(b.x - b.tx) < 0.8 && Math.abs(b.y - landY) < 0.8) { b.phase = 'perch'; b.y = 23; b.frame = 'perch'; b.onBack = true; }
    } else if (b.phase === 'perch') {
      b.stay -= dt; b.next -= dt; b.hop = Math.max(0, b.hop - dt);
      b.x = ease(b.x, b.tx, 9, dt);
      b.y = 23 - Math.sin(Math.PI * clamp(b.hop / 0.26, 0, 1)) * 3.4;
      if (b.next <= 0) {
        b.next = rand(0.8, 1.8);
        const what = pickWeighted([['hop', 3], ['peck', 2], ['chirp', 2], ['rest', 2]]);
        b.frame = what === 'peck' ? 'peck' : 'perch';
        if (what === 'hop') { b.tx = clamp(b.tx + (Math.random() < 0.5 ? -6 : 6), 14, 36); b.hop = 0.26; }
        if (what === 'peck') later('peckOff', () => { if (s.bird && s.bird.frame === 'peck') s.bird.frame = 'perch'; }, 240);
        if (what === 'chirp') emit('note', sx(b.x + 9), 13 + drop(), { vx: ahead(5), vy: -9, wob: 0, life: 1 });
      }
      if (b.stay <= 0 || !resting()) { b.phase = 'out'; b.frame = 'fly'; b.onBack = false; b.y += drop(); }
    } else {
      b.x += 60 * dt; b.y -= 34 * dt;
      if (b.x > W + 30 || b.y < -24) { s.bird = null; s.visitIn = rand(8, 16); }
    }
  };

  // The butterfly flutters round the head, lands on the nose, then flies off.
  const updateFly = (dt) => {
    const f = s.fly;
    if (!f) return;
    f.t += dt;
    f.flap = Math.sin(s.t * (f.phase === 'nose' ? 5 : 26)) * 0.5 + 0.5;
    const noseX = 85, noseY = 17.5 + drop() + s.pose.headY;
    if (f.phase === 'in') {
      const near = Math.min(1, f.t / 0.8);
      f.x = noseX + Math.sin(f.t * 2.6) * 13; f.y = lerp(-20, noseY - 9 + Math.cos(f.t * 3.4) * 6, smooth(near));
      if (f.t > 3.5) f.phase = 'land';
    } else if (f.phase === 'land') {
      f.x = ease(f.x, noseX, 5, dt); f.y = ease(f.y, noseY, 5, dt);
      if (Math.abs(f.y - noseY) < 0.8 && Math.abs(f.x - noseX) < 0.8) { f.phase = 'nose'; f.t = 0; }
    } else if (f.phase === 'nose') {
      f.x = noseX; f.y = noseY;
      if (f.t > 2.2 || !resting()) {
        f.phase = 'out'; f.t = 0;
        if (resting() && !s.asleep) startAct('flap');
      }
    } else {
      f.x += (Math.sin(f.t * 6) * 40 + 14) * dt; f.y -= 24 * dt;
      if (f.y < -20) { s.fly = null; s.visitIn = rand(8, 16); }
    }
  };

  const frame = (now) => {
    s.raf = 0;
    const dt = clamp((now - (s.last || now)) / 1000, 0.001, 0.05);
    s.last = now;
    update(dt);
    root.style.transform = `translate3d(${s.x.toFixed(1)}px, 0, 0)`;
    root.classList.toggle('is-left', s.x + W + 160 > s.clearTo);
    root.classList.toggle('is-soaking', s.onsen);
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
    if (wasAsleep && how === 'hover') { s.popcorn = 1.1; toss(42); speak('wheek!!', 900); }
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
    // the logo or a control. Without a top bar it uses the whole width at the top. The run stops
    // short on the right, because the hot spring there is wider than the capybara.
    let lo = 0, hi = Math.max(0, vw - W - PAD.right);
    let rowTop = 2;
    s.clearTo = vw; // bubbles flip to the left before they reach this
    const bar = document.querySelector('.topbar');
    const brand = document.querySelector('.topbar .brand');
    const first = [...document.querySelectorAll('.topbar nav > *')].find((n) => n.offsetParent !== null);
    if (brand && first) {
      const a = brand.getBoundingClientRect().right + 4;
      const b = first.getBoundingClientRect().left - PAD.right - W;
      if (b - a >= 24) { lo = a; hi = b; if (b - a > 110) s.clearTo = b + W + PAD.right; }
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
      if (still) renderStill();
      else if (!atEnd && s.onsen) { s.onsen = false; s.shake = 0.9; speak('brrr', 900); }
    }
    kick();
  };

  // Reduced motion: one still frame, a loaf (or a soak at the bottom of the page).
  const renderStill = () => {
    s.pose = { ...REST, low: 1, smile: s.end ? 1 : 0 };
    s.lowTo = 1;
    s.onsen = s.end;
    s.water = s.end ? SPRING_Y : DRY_Y;
    render();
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
      emit('bang', sx(80), 10, { vy: -5, life: 0.8 });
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
    s.act = null;
    s.squeaking = 0.45;
    toss(60);
    s.fruitV += rand(-9, 9);
    emit('heart', sx(42), 14 + drop(), { vx: ahead(-6), vy: -13, life: 1 });
    if (s.bird && s.bird.phase === 'perch') s.bird.stay = 0;
    if (s.fly) { s.fly.phase = 'out'; s.fly.t = 0; }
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
    renderStill();
    return;
  }
  settle();
  later('loaf', () => { if (!s.end) { s.lowTo = 1; kick(); } }, 2400);
}
