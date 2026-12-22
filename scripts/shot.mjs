// Takes pictures of the dev build. Needs `npm run dev -- --port 5317` next to it.
//
//   node scripts/shot.mjs <out dir> <WxH>[t] <steps...>      a "t" after the size means a phone
//
//   tab:jelajah        opens a tab: balap, jelajah, bareng, juara, sampan
//   click:SELECTOR     clicks something
//   start:2/3/1        starts a race: river / weather / level
//   play:420           paddles by itself to this metre; without a number to the finish
//   wait:800  js:CODE  shot:NAME
//
// SAVE='{"v":2,...}' starts with this saved game. URL=... looks at another address (without play and start).
import { chromium } from 'playwright-core';

const TABS = ['balap', 'jelajah', 'bareng', 'juara', 'sampan'];
const [out, size, ...steps] = process.argv.slice(2);
const touch = size.endsWith('t');
const [width, height] = size.replace('t', '').split('x').map(Number);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
page.setDefaultTimeout(8000);
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 600)));
page.on('pageerror', (e) => console.log('ERR', e.message));
if (process.env.SAVE) await page.addInitScript((s) => localStorage.setItem('kayuh-kapuas', s), process.env.SAVE);
await page.goto(process.env.URL ?? 'http://localhost:5317/');
await page.waitForSelector('.siap', { timeout: 40000 });
await page.waitForTimeout(1200);
for (const step of steps) {
  const [, what, value] = /^(\w+):?(.*)$/s.exec(step);
  if (what === 'tab') {
    await page.click(`.menu button:nth-child(${TABS.indexOf(value) + 1})`);
    await page.waitForTimeout(1300);
  } else if (what === 'click') {
    await page.click(value);
    await page.waitForTimeout(400);
  } else if (what === 'start') {
    const [course, weather, level] = value.split('/').map(Number);
    await page.evaluate((setup) => dev.start({ mode: 'bebas', setup }), { course, weather, level });
    await page.waitForTimeout(2200);
  } else if (what === 'play') {
    await page.evaluate(async (until) => {
      const { Hands } = await import('/tests/hands.ts');
      const race = dev.race;
      const hands = new Hands(race);
      while (race.phase !== 'selesai' && race.player.s < until && race.time < 300) {
        hands.step();
        race.step();
      }
    }, value ? Number(value) : 1e9);
    await page.waitForTimeout(value ? 700 : 5400);
  } else if (what === 'wait') await page.waitForTimeout(Number(value));
  else if (what === 'js') console.log(JSON.stringify(await page.evaluate(value)));
  else if (what === 'shot') await page.screenshot({ path: `${out}/${value}.jpg`, type: 'jpeg', quality: 86 });
}
await browser.close();
