// Liquid Glass on the floating navigation only: the top bar's two capsules, the now-viewing
// pill, the round Fetch button and the Fetch palette. Content stays solid.
//
// glass.css draws a frosted pane with a lit edge everywhere backdrop-filter works. On top of
// that, Chromium with a mouse or trackpad gets real refraction from glascii (MIT, see
// vendor/glascii). Phones skip it: an SVG filter over scrolling content costs too many frames,
// and they never download the library. When the visitor asks for less transparency or more
// contrast, or without backdrop-filter, the page keeps its solid surfaces.

const PLAIN = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'];
const REFRACT = '(hover: hover) and (pointer: fine)';

// The tint is dark enough to hold text at AA over the white worksheet plates.
const LENS = { preset: 'clear', sliceMaps: true, depth: 14, refraction: 0.9, dispersion: 0.45, frost: 14, saturation: 1.5, tint: 'rgba(18, 18, 22, 0.66)' };
const SURFACES = ['.topbar .brand', '.topbar nav', '.nv-pill', '.nv-fab'];

export default function glass() {
  const supported = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
  if (!supported) return;

  const plain = PLAIN.map((q) => window.matchMedia(q));
  const pointer = window.matchMedia(REFRACT);
  // Safari and Firefox accept url() in the syntax test but do not draw it, hence userAgentData, which only Chromium has.
  const canRefract = CSS.supports('backdrop-filter', 'url(#x)') && Boolean(navigator.userAgentData);
  let lenses = [];
  let run = 0;

  const apply = async () => {
    const mine = ++run;
    lenses.forEach((lens) => lens.dispose());
    lenses = [];
    const on = !plain.some((q) => q.matches);
    document.documentElement.classList.toggle('glass', on);
    if (!on || !canRefract || !pointer.matches) return;

    try {
      const { mountGlassLens } = await import('./vendor/glascii/mount.js');
      if (mine !== run) return; // a preference changed while the library was loading
      for (const selector of SURFACES) {
        const node = document.querySelector(selector);
        if (node) lenses.push(mountGlassLens(node, LENS));
      }
    } catch (err) {
      console.warn('glass: refraction unavailable', err);
    }
  };

  [...plain, pointer].forEach((q) => q.addEventListener?.('change', apply));
  apply();
}
