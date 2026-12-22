// Light checks for pull requests, run after `npm run build:offline`. They guard what broke
// recently: the hero wordmark clipping, sideways scrolling, console errors and WCAG 2.1 AA
// problems that axe-core can see. Playwright and axe-core are installed by the CI job with
// --no-save, so the repository itself keeps no dependencies. Exits 1 on any failure.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const PORT = 8090;
const BASE = `http://localhost:${PORT}/`;
const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const AXE_WIDTHS = [390, 1440];
const MIN_EDGE = 8;      // CSS px the hero dots must keep clear of the canvas edges
const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`  FAIL ${msg}`); };

const server = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url)), String(PORT)], { stdio: 'ignore' });
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* not listening yet */ }
    if (i > 50) throw new Error(`no server on ${BASE}; run npm run build:offline first`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
  const browser = await chromium.launch();

  for (const w of WIDTHS) {
    console.log(`${w}px`);
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`script error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console error: ${m.text()}`); });

    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('.hero-stage.is-live', { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    // Scroll the whole page so every plate mounts and runs its first frame.
    const total = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < total; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(120); }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);

    // 1. The hero wordmark: every dot must sit inside the canvas, clear of its edges.
    const hero = await page.evaluate(() => {
      const cv = document.querySelector('.hero-canvas');
      const cr = cv.getBoundingClientRect();
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      const dpr = cv.width / cr.width;
      let minX = Infinity, maxX = -1, n = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
        if (d[(y * cv.width + x) * 4 + 3] > 0) { n++; if (x < minX) minX = x; if (x > maxX) maxX = x; }
      }
      return { n, left: minX / dpr, right: (maxX + 1) / dpr, width: cr.width };
    });
    if (hero.n < 1000) fail(`hero wordmark not drawn (${hero.n} dots)`);
    else if (hero.left < MIN_EDGE || hero.width - hero.right < MIN_EDGE) {
      fail(`hero wordmark clipped: dots run ${hero.left.toFixed(1)} to ${hero.right.toFixed(1)} in a ${hero.width.toFixed(0)}px canvas`);
    } else console.log(`  hero ok: dots ${hero.left.toFixed(0)} to ${hero.right.toFixed(0)} of ${hero.width.toFixed(0)}px`);

    // 2. No sideways scrolling, and nothing visible poking past the viewport.
    const side = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const offenders = [];
      // Horizontal span of the pixels a canvas paints, in CSS px. A canvas can be larger than
      // what it paints (the capybara has a transparent margin), so its box alone is not enough.
      const paintedSpan = (c, r) => {
        try {
          const w = c.width, h = c.height, ctx = c.getContext('2d');
          if (!ctx) return { left: r.left, right: r.right };
          const d = ctx.getImageData(0, 0, w, h).data;
          let x0 = w, x1 = -1;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
          }
          if (x1 < 0) return null;
          const sx = r.width / w;
          return { left: r.left + x0 * sx, right: r.left + (x1 + 1) * sx };
        } catch { return { left: r.left, right: r.right }; }
      };
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || (r.right <= vw + 1 && r.left >= -1)) continue;
        // Clipped by a scrolling or clipping ancestor is fine (the marquee, for one).
        let clipped = false;
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          if (getComputedStyle(a).overflowX !== 'visible') { clipped = true; break; }
        }
        if (clipped) continue;
        if (el.tagName === 'CANVAS') {
          const p = paintedSpan(el, r);
          if (!p || (p.right <= vw + 1 && p.left >= -1)) continue;
        }
        offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'}`);
      }
      return { doc: document.documentElement.scrollWidth - vw, offenders };
    });
    if (side.doc > 0) fail(`page scrolls sideways by ${side.doc}px`);
    if (side.offenders.length) fail(`elements past the viewport edge: ${side.offenders.slice(0, 5).join(', ')}`);

    // 3. No errors while the page loads and the plates run.
    if (errors.length) errors.slice(0, 5).forEach((e) => fail(`${e}`));

    // 4. axe-core, WCAG 2.0 and 2.1 A and AA, with the plates on screen.
    if (AXE_WIDTHS.includes(w)) {
      await page.addScriptTag({ content: AXE });
      const violations = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return r.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0].target.join(' ')}`);
      });
      if (violations.length) violations.forEach((v) => fail(`axe ${v}`));
      else console.log('  axe ok: no WCAG 2.1 AA violations');
    }
    await ctx.close();
  }
  await browser.close();
} finally {
  server.kill();
}

if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nAll site checks passed');
