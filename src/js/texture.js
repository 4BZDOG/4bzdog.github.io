// Texture layer: grain for the plates and capybara silhouettes, scanlined plates and glitch bursts.
// The page backdrop is ground.js. Decoration only. If anything here throws, the page is unaffected.

const BURST_TARGETS = '.chapter-head h2, .about h2, .toybox-head h2, .log h2';

/**
 * One tile of speckle: half black, half white, each with a random alpha. It now only feeds the
 * capybara silhouettes and the plates; the page backdrop is the WebGL ground (ground.js).
 */
function makeGrain(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 150;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function burst(el, cls, ms) {
  if (!el || el.classList.contains(cls)) return;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

const onScreen = (el) => {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
};

// Peeking capybaras: a giant head rises into the room above each project card, its chin on the
// rim and its paws hooked over it. Its outline is the mascot's own, painted by capybara.js and
// kept as alpha masks: the body (with the eye socket cut out, or not, for the sleeper), the yuzu
// and its leaf on their own layers, and the paws. Decoration only: nothing here takes clicks.
const PEEK_GAGS = ['over', 'peer', 'lean', 'doze'];
const YUZU = [64.5, 14.4]; // the yuzu's centre, in the drawing's own units
const YUZU_GAP = 6.6; // the body is cut back this far round the yuzu, leaving a thin dark gap

async function peekCapybaras(reduced) {
  const cards = [...document.querySelectorAll('article.exhibit')];
  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
  const eye = () => {
    const e = el('div', 'peek-eye');
    e.append(el('div', 'peek-pupil'), el('div', 'peek-glint'), el('div', 'peek-lid'));
    return e;
  };
  cards.forEach((card, i) => {
    const gag = PEEK_GAGS[i % PEEK_GAGS.length];
    const box = el('div', `peek peek-${gag}`);
    box.setAttribute('aria-hidden', 'true');
    const b = el('div', 'peek-body');
    b.append(el('div', 'peek-sil'), el('div', 'peek-fruit'), el('div', 'peek-leaf'));
    b.append(gag === 'doze' ? el('div', 'peek-shut') : eye());
    box.append(b);
    card.prepend(box);
    if (gag === 'over' || gag === 'lean') {
      // The paws are not clipped by the room, so they sit in front of the card's top edge.
      const paws = el('div', `peek-paws peek-${gag}`);
      paws.setAttribute('aria-hidden', 'true');
      paws.append(el('div', 'peek-paw peek-paw-a'), el('div', 'peek-paw peek-paw-b'));
      card.prepend(paws);
    }
  });

  // The masks are the heavy part (large canvases and PNG encoding), so they are made once, when a card
  // is about to come on screen, and never during first paint.
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    near.disconnect();
    buildMasks().catch((e) => console.warn('peeking capybara masks unavailable', e));
  }, { rootMargin: '200% 0px' });
  cards.forEach((c) => near.observe(c));

  if (!reduced) trackGaze();
}

// The mascot's outline, as alpha masks: the body (with the eye socket cut out, or not, for the sleeper),
// the yuzu and its leaf on their own layers. Scale matches --s in texture.css, so the masks are only as
// fine as the screen can show.
async function buildMasks() {
  const { paint, paintFruitOnly, REST, PAD, VIEW_W, VIEW_H } = await import('./capybara.js');
  const unit = Math.min(13, Math.max(5.2, 0.0085 * innerWidth));
  const k = Math.min(14, Math.ceil(unit * (devicePixelRatio || 1)));
  const w = Math.round(VIEW_W * k);
  const h = Math.round(VIEW_H * k);
  const canvas = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const inView = (g) => g.setTransform(k, 0, 0, k, PAD.left * k, PAD.top * k);
  const root = document.documentElement.style;

  // The yuzu and leaf, alone; then split by colour: green is the leaf, the rest is the yuzu. Only a box
  // around them is split (drawing units 54 to 75 across, 3 to 23 down, which holds both with margin).
  const fruit = canvas();
  paintFruitOnly(fruit.getContext('2d'), { ...REST, fruit: 'rgb(255, 176, 64)' });
  const leaf = canvas();
  const yuzu = canvas();
  const bx = Math.floor((54 + PAD.left) * k);
  const by = Math.floor((3 + PAD.top) * k);
  const bw = Math.ceil((75 + PAD.left) * k) - bx;
  const bh = Math.ceil((23 + PAD.top) * k) - by;
  const src = fruit.getContext('2d').getImageData(bx, by, bw, bh).data;
  const leafPx = new ImageData(bw, bh);
  const yuzuPx = new ImageData(bw, bh);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (!a) continue;
    const green = src[i + 1] > src[i] + 18 && src[i + 1] > src[i + 2] + 18;
    const out = green ? leafPx.data : yuzuPx.data;
    out[i] = out[i + 1] = out[i + 2] = 255;
    out[i + 3] = a;
  }
  leaf.getContext('2d').putImageData(leafPx, bx, by);
  yuzu.getContext('2d').putImageData(yuzuPx, bx, by);

  // The body. Its three small whisker spots are painted at a part alpha, which reads as a notch
  // in the silhouette, so they are made solid. The yuzu leaves the body; the eye and nostril are
  // holes, and the mouth is a cut line. The sleeper keeps its eye socket.
  const body = (cutSocket) => {
    const c = canvas();
    const g = c.getContext('2d');
    paint(g, { ...REST, fruit: 'rgb(255, 176, 64)' });
    inView(g);
    g.fillStyle = '#000';
    g.globalCompositeOperation = 'source-over';
    for (const [x, y] of [[80, 29.2], [78, 31], [81.2, 31.4]]) g.fillRect(x, y, 0.9, 0.9);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(YUZU[0], YUZU[1], YUZU_GAP, 0, Math.PI * 2); g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(yuzu, 0, 0);
    g.drawImage(leaf, 0, 0);
    inView(g);
    g.beginPath(); g.arc(YUZU[0], YUZU[1], YUZU_GAP, 0, Math.PI * 2); g.fill();
    if (cutSocket) { g.beginPath(); g.ellipse(69.2, 26.6, 3.7, 3.7, 0, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.ellipse(85.4, 25, 1.9, 2.2, -0.15, 0, Math.PI * 2); g.fill(); // nostril
    g.strokeStyle = '#000';
    g.lineWidth = 1;
    g.lineCap = 'round';
    g.beginPath(); // mouth
    g.moveTo(85.8, 27.6); g.quadraticCurveTo(84.6, 33, 81.5, 34); g.quadraticCurveTo(77.5, 35.2, 74.8, 32.8);
    g.stroke();
    return c;
  };

  // Encoded off the main thread, as blobs, rather than as synchronous data URLs.
  const url = (c) => new Promise((ok, bad) => c.toBlob((b) => (b ? ok(`url(${URL.createObjectURL(b)})`) : bad(new Error('png encode failed'))), 'image/png'));
  const [leafUrl, fruitUrl, maskUrl, shutUrl] = await Promise.all([url(leaf), url(yuzu), url(body(true)), url(body(false))]);
  root.setProperty('--capy-leaf', leafUrl);
  root.setProperty('--capy-fruit', fruitUrl);
  root.setProperty('--capy-mask', maskUrl);
  root.setProperty('--capy-mask-shut', shutUrl);
}

// The pupils look at the pointer. They rest looking down at the card. Only eyes near the screen are
// aimed, and all their positions are read before any is written, so the page lays out once a frame.
function trackGaze() {
  let x = null;
  let y = null;
  let queued = false;
  const near = new Set();
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) (e.isIntersecting ? near.add(e.target) : near.delete(e.target));
  }, { rootMargin: '120px 0px' });
  document.querySelectorAll('.peek-eye').forEach((e) => watch.observe(e));
  const aim = () => {
    queued = false;
    const spots = [];
    for (const eye of near) {
      const r = eye.getBoundingClientRect();
      spots.push([eye, r.left + r.width / 2, r.top + r.height / 2]);
    }
    for (const [eye, cx, cy] of spots) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 320);
      eye.style.setProperty('--gx', ((dx / d) * reach).toFixed(3));
      eye.style.setProperty('--gy', ((dy / d) * reach).toFixed(3));
    }
  };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    x = e.clientX;
    y = e.clientY;
    if (!queued) { queued = true; requestAnimationFrame(aim); }
  }, { passive: true });
}

export default function texture({ reduced } = {}) {
  const isReduced = Boolean(reduced) || matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.documentElement.style.setProperty('--fx-grain', `url(${makeGrain()})`);
  peekCapybaras(isReduced).catch((e) => console.warn('peeking capybaras unavailable', e));

  for (const frame of document.querySelectorAll('.plate-frame')) {
    const o = document.createElement('div');
    o.className = 'fx-plate';
    o.setAttribute('aria-hidden', 'true');
    frame.insertBefore(o, frame.querySelector('.sheen'));
  }

  if (isReduced) return;

  // A flicker when the pointer first crosses a plate.
  for (const scene of document.querySelectorAll('.plate-frame .scene')) {
    scene.parentElement.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') burst(scene, 'fx-split-plate', 320);
    });
  }

  // Clicking the hero scatters the dots, and splits them red and cyan as they go.
  const heroCanvas = document.querySelector('.hero-canvas');
  document.querySelector('.hero-stage')?.addEventListener('pointerdown', () => burst(heroCanvas, 'fx-split-dots', 320));

  // Every so often one headline on screen glitches.
  const targets = [...document.querySelectorAll(BURST_TARGETS)];
  const tick = () => {
    if (!document.hidden) {
      const live = targets.filter(onScreen);
      if (live.length) burst(live[Math.floor(Math.random() * live.length)], 'fx-glitch', 480);
    }
    setTimeout(tick, 5500 + Math.random() * 5500);
  };
  setTimeout(tick, 3500);
}
