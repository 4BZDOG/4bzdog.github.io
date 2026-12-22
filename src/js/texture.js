// Texture layer: animated film grain, scanlined plates and glitch bursts.
// Decoration only. If anything here throws, the page is unaffected.

const BURST_TARGETS = '.chapter-head h2, .about h2, .toybox-head h2, .log h2';

/** One tile of speckle: half black, half white, each with a random alpha. */
function makeGrain(size = 160) {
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
// rim and its paws hooked over it. The outline is the mascot's own, painted once by capybara.js
// and kept as an alpha mask with the eye, nostril and mouth cut out, so the eye glow and the
// pupil that follows the pointer show through. Decoration only: nothing here takes clicks.
const PEEK_GAGS = ['over', 'peer', 'lean', 'doze'];

async function peekCapybaras(reduced) {
  const { paint, REST, PAD, VIEW_W, VIEW_H } = await import('./capybara.js');
  const k = 14;
  const c = document.createElement('canvas');
  c.width = Math.round(VIEW_W * k);
  c.height = Math.round(VIEW_H * k);
  const g = c.getContext('2d');
  paint(g, { ...REST, fruit: 'rgb(255, 176, 64)' });
  g.setTransform(k, 0, 0, k, PAD.left * k, PAD.top * k);
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.ellipse(69.2, 26.6, 3.7, 3.7, 0, 0, Math.PI * 2); g.fill(); // eye socket
  g.beginPath(); g.ellipse(85.4, 25, 1.9, 2.2, -0.15, 0, Math.PI * 2); g.fill(); // nostril
  g.strokeStyle = '#000';
  g.lineWidth = 1;
  g.lineCap = 'round';
  g.beginPath(); // mouth
  g.moveTo(85.8, 27.6); g.quadraticCurveTo(84.6, 33, 81.5, 34); g.quadraticCurveTo(77.5, 35.2, 74.8, 32.8);
  g.stroke();
  document.documentElement.style.setProperty('--capy-mask', `url(${c.toDataURL('image/png')})`);

  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
  document.querySelectorAll('article.exhibit').forEach((card, i) => {
    const gag = PEEK_GAGS[i % PEEK_GAGS.length];
    const box = el('div', `peek peek-${gag}`);
    box.setAttribute('aria-hidden', 'true');
    const body = el('div', 'peek-body');
    body.append(el('div', 'peek-sil'), el('div', 'peek-eye'));
    box.append(body);
    card.prepend(box);
    if (gag === 'over' || gag === 'lean') {
      // The paws are not clipped by the room, so they sit in front of the card's top edge.
      const paws = el('div', `peek-paws peek-${gag}`);
      paws.setAttribute('aria-hidden', 'true');
      paws.append(el('div', 'peek-paw peek-paw-a'), el('div', 'peek-paw peek-paw-b'));
      card.prepend(paws);
    }
  });

  if (!reduced) trackGaze();
}

// The pupils look at the pointer. They rest looking down at the card.
function trackGaze() {
  let x = null;
  let y = null;
  let queued = false;
  const aim = () => {
    queued = false;
    for (const eye of document.querySelectorAll('.peek-eye')) {
      const r = eye.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 320);
      eye.style.setProperty('--gx', (((dx / d) * reach)).toFixed(3));
      eye.style.setProperty('--gy', (((dy / d) * reach)).toFixed(3));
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

  const layer = document.createElement('div');
  layer.className = 'fx-grain';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);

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
