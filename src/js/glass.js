// Liquid Glass on the floating navigation only: the top bar's two capsules, the now-viewing
// pill, the round Fetch button and the Fetch palette. Content stays solid.
//
// The lens is glascii (MIT, see vendor/glascii). Chromium refracts the page behind each
// surface; Safari and Firefox get a frosted pane with a curved, lit edge. Without
// backdrop-filter, or when the visitor asks for less transparency or more contrast,
// nothing mounts and the page keeps its solid surfaces.

import { mountGlassLens } from './vendor/glascii/mount.js';

const PLAIN = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'];

// The tints are dark enough to hold text at AA over the white worksheet plates.
const SMALL = { depth: 14, refraction: 0.9, dispersion: 0.45, frost: 8, saturation: 1.5, tint: 'rgba(18, 18, 22, 0.66)' };
const SURFACES = [
  { selector: '.topbar .brand', options: SMALL },
  { selector: '.topbar nav', options: SMALL },
  { selector: '.nv-pill', options: SMALL },
  { selector: '.nv-fab', options: SMALL },
  // A large pane of text: thicker frost and a darker tint. Refraction only, because
  // the Safari fallback draws with ::before, which the phone sheet's grab handle uses.
  { selector: '.nv-dialog', refractionOnly: true, options: { ...SMALL, depth: 22, frost: 18, tint: 'rgba(18, 18, 22, 0.8)' } },
];

export default function glass() {
  const supported = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
  if (!supported) return;

  const queries = PLAIN.map((q) => window.matchMedia(q));
  let lenses = [];

  const remove = () => {
    lenses.forEach((lens) => lens.dispose());
    lenses = [];
    document.documentElement.classList.remove('glass');
  };

  const add = () => {
    document.documentElement.classList.add('glass');
    const refracts = CSS.supports('backdrop-filter', 'url(#x)') && Boolean(window.chrome);
    for (const { selector, options, refractionOnly } of SURFACES) {
      const node = document.querySelector(selector);
      if (!node || (refractionOnly && !refracts)) continue;
      try {
        lenses.push(mountGlassLens(node, { preset: 'clear', sliceMaps: true, ...options }));
      } catch (err) {
        console.warn(`glass: ${selector} left solid`, err);
      }
    }
  };

  const apply = () => {
    remove();
    if (!queries.some((q) => q.matches)) add();
  };
  queries.forEach((q) => q.addEventListener?.('change', apply));
  apply();
}
