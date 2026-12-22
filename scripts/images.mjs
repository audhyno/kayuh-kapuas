// Draws the pictures that are made from the game itself: link preview and app icons.
// Needs `npm run dev -- --port 5317` next to it.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.goto('http://localhost:5317/');
await card.waitForSelector('.siap', { timeout: 40000 });
await card.addStyleTag({ content: '.mulai, .suara { display: none !important }' });
await card.waitForTimeout(1800);
await card.screenshot({ path: 'public/kartu.jpg', type: 'jpeg', quality: 84 });

const icon = readFileSync('public/ikon.svg', 'utf8');
for (const size of [180, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
  await page.screenshot({ path: `public/ikon-${size}.png` });
}
await browser.close();
