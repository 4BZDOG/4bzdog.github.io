import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit, firefox } from 'playwright';
mkdirSync('shots', { recursive: true });
const servers = [['before', 'base', 8101], ['after', '.', 8102]].map(([name, dir, port]) => ({ name, port,
  proc: spawn('node', ['scripts/serve.mjs', String(port)], { cwd: dir, stdio: 'ignore' }) }));
await new Promise((r) => setTimeout(r, 1500));
const report = [];
const sizes = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
for (const [engine, type] of [['chromium', chromium], ['webkit', webkit], ['firefox', firefox]]) {
  const browser = await type.launch(engine === 'chromium' ? { channel: 'chromium' } : {});
  for (const [size, base] of Object.entries(sizes)) {
    for (const { name, port } of servers) {
      if (engine !== 'chromium' && name === 'before') continue;
      const opts = { ...base, reducedMotion: 'reduce' };
      if (engine === 'firefox') delete opts.isMobile;
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
      await page.goto(`http://localhost:${port}/`);
      await page.waitForSelector('.nv-pill', { state: 'attached' });
      await page.waitForTimeout(2500);
      const tag = `${engine}-${size}-${name}`;
      const shot = (n) => page.screenshot({ path: `shots/${tag}-${n}.png` });
      await shot('1-top');
      for (const [n, id, off] of [['2-maths', 'p-maths', 420], ['3-first', 'work', 500]]) {
        const found = await page.evaluate(([id, off]) => {
          const el = document.getElementById(id) || [...document.querySelectorAll('[id^="p-"]')].find((e) => e.id.toLowerCase().includes(id.slice(2)));
          if (!el) return false;
          document.documentElement.style.scrollBehavior = 'auto';
          window.scrollTo(0, el.getBoundingClientRect().top + scrollY + off);
          return true;
        }, [id, off]);
        await page.waitForTimeout(1400);
        await page.evaluate(() => window.scrollBy(0, 2));
        await page.waitForTimeout(500);
        if (found) await shot(n);
      }
      await page.keyboard.press('/');
      await page.waitForTimeout(1200);
      await shot('4-fetch');
      const info = await page.evaluate(() => ({ glass: document.documentElement.classList.contains('glass'),
        pill: getComputedStyle(document.querySelector('.nv-pill')).backdropFilter, lensed: document.querySelector('.nv-pill').style.backdropFilter.includes('url'), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
      report.push({ tag, ...info, errors: errors.slice(0, 6) });
      await ctx.close();
    }
  }
  if (engine === 'chromium') {
    // Reduced transparency must leave the solid surfaces; scrolling cost on a slowed CPU.
    for (const { name, port } of servers) {
      for (const [transparency, device] of [['no-preference', 'phone'], ['no-preference', 'desktop']]) {
        const ctx = await browser.newContext(sizes[device]);
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: transparency }] });
        await page.goto(`http://localhost:${port}/`);
        await page.waitForTimeout(3000);
        const glass = await page.evaluate(() => document.documentElement.classList.contains('glass'));
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const runs = [];
        for (let i = 0; i < 3; i++) runs.push(await page.evaluate(() => new Promise((done) => {
          document.documentElement.style.scrollBehavior = 'auto';
          scrollTo(0, 3000);
          let n = 0, last = performance.now(); const gaps = [];
          const step = (t) => { gaps.push(t - last); last = t; scrollBy(0, 12); if (++n < 150) requestAnimationFrame(step); else { gaps.sort((a, b) => a - b); done({ median: +gaps[75].toFixed(1), p95: +gaps[142].toFixed(1) }); } };
          requestAnimationFrame(step);
        })));
        report.push({ scroll: name, device, glass, runs });
        await ctx.close();
      }
    }
    // Reduced transparency must leave the solid surfaces.
    const ctx = await browser.newContext(sizes.desktop);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await page.goto('http://localhost:8102/');
    await page.waitForTimeout(3000);
    report.push({ reducedTransparencyGlass: await page.evaluate(() => document.documentElement.classList.contains('glass')) });
    await ctx.close();
  }
  await browser.close();
}
writeFileSync('shots/report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
servers.forEach((s) => s.proc.kill());
