// Ground: the page's backdrop, drawn in one full-screen WebGL shader. Replaces the tiled grain.
//
// Layers, back to front: a near-black ground, the engineering-paper grid (faded towards the
// foot of the page), two slow pools of light (one takes the accent of the project on screen),
// and grain. The grain is computed per device pixel, so it never repeats. Part of it is
// anchored to the page, so it scrolls with the content like paper tooth; the rest re-rolls
// on a film-like step. Near the pointer the grain parts, and a faint lamp lifts the light.
//
// Surprise: hold the pointer still for a while and the grain settles into a capybara's outline
// for a few seconds, then lets go. The outline is drawn from the mascot's own paths (capybara.js).
//
// Without WebGL, or if the context is lost, the canvas is never shown or is removed, and the page
// keeps its static backdrop from body::before. Under reduced motion the ground is drawn once and
// holds still.

import { paint, REST, PAD, VIEW_W, VIEW_H } from './capybara.js';

// The look, as knobs on one shader. Tuned against full-size screenshots: 'base' and 'near' are
// the grain's strength away from and at the pointer; 'reach' is the parting radius, in CSS px.
const P = { speed: 1, base: 1.0, near: 0.2, sparkle: 1, reach: 150, lift: 0.08, settle: true };

const FPS_BUSY = 30; // while the pointer, the light or the outline is moving
const FPS_IDLE = 12; // the light alone drifts so slowly that 12 frames a second is smooth
const GRAIN_FPS = 12; // film grain steps, rather than shimmering
const IDLE_MS = 8000; // still for this long, and the capybara settles in
const DEFAULT_ACCENT = [236, 230, 216];
const WARM = [185 / 255, 126 / 255, 82 / 255]; // the capybara's own brown
const PIXEL_BUDGET = 4.5e6; // device pixels, so very large screens stay light

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;        // canvas size, device px
uniform float uDpr;
uniform float uTime;      // seconds, already scaled by the preset's speed
uniform float uFrame;     // grain step
uniform float uScroll;    // page scroll, CSS px
uniform vec2 uPtr;        // smoothed pointer, CSS px
uniform float uPtrOn;     // 0..1: is the pointer on the page?
uniform vec3 uAccent;     // 0..1
uniform vec3 uWarm;
uniform float uSettle;    // 0..1: the capybara outline
uniform vec4 uShapeBox;   // where the outline sits, CSS px: x, y, w, h
uniform sampler2D uShape;
uniform float uBase;      // grain amplitude away from the pointer
uniform float uNear;      // grain amplitude at the pointer
uniform float uSparkle;   // 0 or 1: the film-step grain
uniform float uReach;     // radius of the pointer's effect, CSS px
uniform float uLift;      // how much the light lifts

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float pool(vec2 p, vec2 c, float r) {
  vec2 d = (p - c) / r;
  return exp(-dot(d, d));
}

void main() {
  vec2 size = uRes / uDpr;
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr; // CSS px, top-left origin
  vec2 uv = css / size;
  float aspect = size.x / size.y;
  vec2 p = vec2(uv.x * aspect, uv.y); // height units, so the light keeps its shape on any screen
  float t = uTime;

  // Ground and light. The two pools drift on slow, unequal orbits.
  vec3 col = vec3(11.0, 11.0, 12.0) / 255.0;
  vec2 cA = vec2(0.72 * aspect + 0.14 * aspect * sin(t * 0.021), 0.22 + 0.07 * sin(t * 0.034 + 1.1));
  vec2 cB = vec2(0.18 * aspect + 0.12 * aspect * cos(t * 0.017), 0.92 + 0.05 * cos(t * 0.027));
  col += uAccent * pool(p, cA, 0.8) * uLift;
  col += uWarm * pool(p, cB, 0.7) * uLift * 0.6;

  // Pointer: a lamp that lifts the light, and parts or reveals the grain.
  float d = length(css - uPtr);
  float near = uPtrOn * (1.0 - smoothstep(0.0, max(uReach, 1.0), d));
  col += uAccent * near * uLift * 0.7;

  // Grain. Tooth is anchored to the page (it scrolls with it); sparkle re-rolls each step.
  // Speckle is one device pixel, so it stays fine on every screen. A regular grid or tile would show
  // as a repeat, so there is no lattice anywhere in the ground.
  vec2 devPx = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float tooth = hash12(floor(devPx + vec2(0.0, uScroll * uDpr))) - 0.5;
  float spark = hash12(floor(gl_FragCoord.xy) + vec2(uFrame * 71.3, uFrame * 43.7)) - 0.5;
  float amt = mix(uBase, uNear, near);
  col += (tooth * 0.045 + spark * 0.055 * uSparkle) * amt;

  // The capybara's outline: the grain gathers into it.
  vec2 sp = (css - uShapeBox.xy) / uShapeBox.zw;
  if (uSettle > 0.0 && sp.x >= 0.0 && sp.x <= 1.0 && sp.y >= 0.0 && sp.y <= 1.0) {
    float m = texture2D(uShape, sp).a;
    col += m * uSettle * (0.08 + 0.05 * spark) * (uAccent * 0.8 + uWarm * 0.2);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/** Any CSS colour string to 0..1 RGB, using the browser's own parser. */
function parseColour(ctx, value) {
  ctx.fillStyle = '#000000';
  ctx.fillStyle = value;
  const s = String(ctx.fillStyle);
  const hex = s.match(/^#([\da-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255);
  const rgb = s.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/);
  if (rgb) return rgb.slice(1, 4).map((v) => Number(v) / 255);
  return null;
}

/** The capybara's body as a mask, from the mascot's own paths. Row 0 is the top. */
function outlineCanvas() {
  const k = 320 / VIEW_W;
  const c = Object.assign(document.createElement('canvas'), { width: 320, height: Math.round(VIEW_H * k) });
  const g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, PAD.left * k, PAD.top * k);
  paint(g, { ...REST, fruit: 'rgb(255, 176, 64)' });
  return c;
}

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

export default function ground({ reduced } = {}) {
  const isReduced = Boolean(reduced) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'ground';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return; // no WebGL: the static backdrop stays

  // Set up once the page is idle, so the shader work never holds up load or the first paint.
  const whenIdle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 400));
  const begin = () => setup(gl, canvas, isReduced);
  if (document.readyState === 'complete') whenIdle(begin);
  else addEventListener('load', () => whenIdle(begin), { once: true });
}

function setup(gl, canvas, isReduced) {
  const prog = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  // Where the driver compiles in parallel, poll for completion rather than block the main thread on it.
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const deadline = performance.now() + 5000;
  const ready = () => !par || gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR);
  const poll = () => {
    if (ready()) {
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) || !gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
        console.warn('ground shader unavailable', gl.getProgramInfoLog(prog) || gl.getShaderInfoLog(fs));
        return;
      }
      run(gl, canvas, prog, isReduced);
      return;
    }
    if (performance.now() > deadline) { console.warn('ground shader still compiling; static backdrop kept'); return; }
    requestAnimationFrame(poll);
  };
  poll();
}

function run(gl, canvas, prog, isReduced) {
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const names = ['uRes', 'uDpr', 'uTime', 'uFrame', 'uScroll', 'uPtr', 'uPtrOn', 'uAccent', 'uWarm', 'uSettle', 'uShapeBox', 'uShape', 'uBase', 'uNear', 'uSparkle', 'uReach', 'uLift'];
  const U = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));

  // The outline's texture is uploaded the first time the capybara settles, not at load.
  const tex = gl.createTexture();
  let shapeReady = false;
  const ensureShape = () => {
    if (shapeReady) return;
    shapeReady = true;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, outlineCanvas());
  };
  gl.uniform1i(U.uShape, 0);
  gl.uniform3fv(U.uWarm, WARM);
  gl.uniform1f(U.uBase, P.base);
  gl.uniform1f(U.uNear, P.near);
  gl.uniform1f(U.uSparkle, P.sparkle);
  gl.uniform1f(U.uReach, P.reach);
  gl.uniform1f(U.uLift, P.lift);

  const colourCtx = document.createElement('canvas').getContext('2d');
  const toUnit = (c) => c.map((v) => v / 255);
  const state = {
    accent: toUnit(DEFAULT_ACCENT), // where the light is heading
    shown: toUnit(DEFAULT_ACCENT), // where it is now
    ptr: { x: 0, y: 0, on: 0, tx: 0, ty: 0, tOn: 0 },
    lastMove: performance.now(),
    settleStart: null, // when the outline started to rise, or null while waiting
    settled: false, // the outline has had its turn since the pointer last moved
    settle: 0,
    t0: performance.now(),
    last: 0,
    raf: 0,
    rate: FPS_BUSY,
  };

  const draw = (now) => {
    const sec = (now - state.t0) / 1000;
    const still = isReduced;
    gl.uniform1f(U.uTime, still ? 0 : sec * P.speed);
    gl.uniform1f(U.uFrame, still ? 0 : Math.floor(sec * GRAIN_FPS));
    gl.uniform1f(U.uScroll, still ? 0 : scrollY);
    gl.uniform2f(U.uPtr, state.ptr.x, state.ptr.y);
    gl.uniform1f(U.uPtrOn, still ? 0 : state.ptr.on);
    gl.uniform3fv(U.uAccent, state.shown);
    gl.uniform1f(U.uSettle, state.settle);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // The project on screen takes the light: the card nearest the middle of the window. Above the
  // first card, the hero keeps the cream of the default accent.
  let accentQueued = false;
  const pickAccent = () => {
    accentQueued = false;
    const mid = innerHeight / 2;
    let best = null;
    let bestD = Infinity;
    for (const card of document.querySelectorAll('article.exhibit')) {
      const r = card.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bestD) { bestD = d; best = card; }
    }
    const raw = best ? getComputedStyle(best).getPropertyValue('--accent').trim() : '';
    const rgb = (raw && parseColour(colourCtx, raw)) || toUnit(DEFAULT_ACCENT);
    if (rgb.some((v, i) => Math.abs(v - state.accent[i]) > 1e-3)) {
      state.accent = rgb;
      if (isReduced) { state.shown = rgb.slice(); draw(performance.now()); }
    }
  };
  const queueAccent = () => {
    if (accentQueued) return;
    accentQueued = true;
    requestAnimationFrame(pickAccent);
  };

  const layout = () => {
    const w = Math.max(1, innerWidth);
    const h = Math.max(1, innerHeight);
    const dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(PIXEL_BUDGET / (w * h)));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uDpr, dpr);
    // The outline sits in the lower right, a little smaller on phones.
    const sw = Math.min(w * (w < 640 ? 0.7 : 0.4), 620);
    const sh = sw * (VIEW_H / VIEW_W);
    gl.uniform4f(U.uShapeBox, w - sw - w * 0.06, h - sh * 0.92 - h * 0.05, sw, sh);
  };

  const step = (now) => {
    const dt = Math.min(0.2, (now - (state.last || now)) / 1000);
    state.last = now;
    // Ease the colour, the pointer and the outline towards their targets.
    const a = 1 - Math.exp(-dt / 1.2);
    let easing = false;
    for (let i = 0; i < 3; i++) {
      const diff = state.accent[i] - state.shown[i];
      if (Math.abs(diff) > 1e-3) easing = true;
      state.shown[i] += diff * a;
    }
    const q = 1 - Math.exp(-dt / 0.12);
    state.ptr.x += (state.ptr.tx - state.ptr.x) * q;
    state.ptr.y += (state.ptr.ty - state.ptr.y) * q;
    state.ptr.on += (state.ptr.tOn - state.ptr.on) * (1 - Math.exp(-dt / 0.4));

    // The outline: after 8s with no pointer, rise over 2.5s, hold 4s, then let go over 2.5s.
    if (P.settle && !state.settled) {
      if (state.settleStart === null && now - state.lastMove > IDLE_MS) { state.settleStart = now; ensureShape(); }
      if (state.settleStart !== null) {
        const s = (now - state.settleStart) / 1000;
        const env = s < 2.5 ? s / 2.5 : s < 6.5 ? 1 : s < 9 ? 1 - (s - 6.5) / 2.5 : 0;
        state.settle = env * env * (3 - 2 * env);
        if (s >= 9) { state.settle = 0; state.settled = true; }
      }
    }
    const busy = easing || state.ptr.on > 0.01 || state.settle > 0 || now - state.lastMove < 1000;
    state.rate = busy ? FPS_BUSY : FPS_IDLE;
    draw(now);
  };

  const frame = (now) => {
    state.raf = 0;
    if (document.hidden) return;
    if (now - state.last >= 1000 / state.rate - 2) step(now);
    state.raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (isReduced || state.raf || document.hidden) return;
    state.raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  };

  // Any movement, scroll or touch counts as activity, so the outline only comes when the page is still.
  const activity = () => {
    state.lastMove = performance.now();
    state.settled = false;
    state.settleStart = null;
    state.settle = 0;
  };

  // Pointer: the lamp follows it, and any movement wakes the page up.
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (state.ptr.tOn === 0) { state.ptr.x = e.clientX; state.ptr.y = e.clientY; }
    state.ptr.tx = e.clientX;
    state.ptr.ty = e.clientY;
    state.ptr.tOn = 1;
    activity();
    start();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { state.ptr.tOn = 0; });
  addEventListener('pointerdown', activity, { passive: true });

  addEventListener('scroll', () => { activity(); queueAccent(); }, { passive: true });
  addEventListener('resize', () => { layout(); queueAccent(); if (isReduced) draw(performance.now()); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    stop();
    canvas.remove(); // the static backdrop takes over
  });

  // Draw the first frame while the canvas is still detached, so nothing black is ever shown,
  // then attach it.
  layout();
  pickAccent();
  draw(performance.now());
  document.body.prepend(canvas);
  start();
}
