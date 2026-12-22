// Takes pictures of the dev build: node scripts/shot.mjs <out dir> <WxH> [touch] judul 60 460 ... hasil
// A number is a place on the river. Needs `npm run dev -- --port 5317` next to it.
import { chromium } from 'playwright-core';
const [out, size, ...rest] = process.argv.slice(2);
const touch = rest[0] === 'touch' && rest.shift();
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch, deviceScaleFactor: touch ? 2 : 1 });
page.on('console', (m) => { if (!/vite|DevTools/.test(m.text())) console.log(m.type(), m.text().slice(0, 900)); });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5317/', { waitUntil: 'load' });
await page.waitForSelector('.siap', { timeout: 30000 });
// Jumping along the river leaves old hints on the screen: HINT=0 hides them.
if (process.env.HINT === '0') await page.addStyleTag({ content: '.petunjuk { display: none }' });
let started = false;
for (const s of rest) {
  if (s !== 'judul') {
    if (!started) { await page.click('#tombol-mulai'); started = true; await page.waitForTimeout(1300); }
    if (s === 'mulai') await page.waitForTimeout(500);
    else await page.evaluate(async (to) => {
      const { drive, makeRival } = await import('/src/sim/rival.ts');
      const r = dev.race;
      const me = (globalThis.me ??= makeRival(r.player, 0, 0.1, 0.9, 5));
      let n = 0;
      while (r.player.s < to && n++ < 20000) {
        dev.stage.keep();
        if (r.phase === 'jalan') drive(me, r.obstacles, r.boats, r.time, 1 / 60);
        r.step();
        const e = r.take();
        if (r.player.s > to - 22) { dev.handle(e); dev.stage.frame(1 / 60, 1); }
        else if (n % 30 === 0) dev.stage.frame(1 / 4, 1);
      }
    }, s === 'hasil' ? 1243 : Number(s));
    if (s === 'hasil') await page.waitForTimeout(6800);
  } else await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${size}-${s}.jpg`, type: 'jpeg', quality: 86 });
}
await browser.close();
