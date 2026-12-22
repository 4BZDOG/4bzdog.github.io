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

// Peeking capybaras: a giant silhouette behind each project card, its head over the top edge.
// The outline is the mascot's own, painted once by capybara.js and kept as an alpha mask, so the
// silhouette is made of the grain (texture.css) and matches the character on the logo.
const PEEK_GAGS = ['over', 'peer', 'lean', 'doze'];

async function peekCapybaras() {
  const { paint, REST, VIEW_W, VIEW_H } = await import('./capybara.js');
  const k = 6;
  const c = document.createElement('canvas');
  c.width = Math.round(VIEW_W * k);
  c.height = Math.round(VIEW_H * k);
  paint(c.getContext('2d'), { ...REST, fruit: 'rgb(255, 176, 64)' });
  document.documentElement.style.setProperty('--capy-mask', `url(${c.toDataURL('image/png')})`);

  document.querySelectorAll('article.exhibit').forEach((card, i) => {
    const peek = document.createElement('div');
    peek.className = `peek peek-${PEEK_GAGS[i % PEEK_GAGS.length]}`;
    peek.setAttribute('aria-hidden', 'true');
    const fig = document.createElement('div');
    fig.className = 'peek-fig';
    peek.append(fig);
    card.prepend(peek);
  });
}

export default function texture({ reduced } = {}) {
  const isReduced = Boolean(reduced) || matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.documentElement.style.setProperty('--fx-grain', `url(${makeGrain()})`);
  peekCapybaras().catch((e) => console.warn('peeking capybaras unavailable', e));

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
