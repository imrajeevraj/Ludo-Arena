import { chromium } from 'playwright-core';
import * as fs from 'node:fs';
import * as path from 'node:path';

const CANDIDATE_BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

const executablePath = CANDIDATE_BROWSERS.find(p => p && fs.existsSync(p));
if (!executablePath) {
  console.error('No Chrome or Edge executable found.');
  process.exit(2);
}

const masterSvg = fs.readFileSync(path.resolve('public/assets/pwa/icon-master.svg'), 'utf8');
const maskableSvg = fs.readFileSync(path.resolve('public/assets/pwa/icon-maskable.svg'), 'utf8');
const iconsDir = path.resolve('public/icons');
fs.mkdirSync(iconsDir, { recursive: true });

// Keep public/icons/ludo-arena.svg updated with the cohesive master vector icon
fs.writeFileSync(path.join(iconsDir, 'ludo-arena.svg'), masterSvg);

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });

try {
  const targets = [
    { file: 'icon-192x192.png', size: 192, svg: masterSvg, omitBackground: true },
    { file: 'icon-512x512.png', size: 512, svg: masterSvg, omitBackground: true },
    { file: 'icon-maskable-192x192.png', size: 192, svg: maskableSvg, omitBackground: false },
    { file: 'icon-maskable-512x512.png', size: 512, svg: maskableSvg, omitBackground: false },
    { file: 'apple-touch-icon.png', size: 180, svg: maskableSvg, omitBackground: false },
    { file: 'favicon-32x32.png', size: 32, svg: masterSvg, omitBackground: true }
  ];

  for (const t of targets) {
    const ctx = await browser.newContext({
      viewport: { width: t.size, height: t.size },
      deviceScaleFactor: 1
    });
    const page = await ctx.newPage();
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:${t.size}px;height:${t.size}px;overflow:hidden;background:transparent}svg{display:block;width:${t.size}px;height:${t.size}px}</style></head><body>${t.svg}</body></html>`
    );
    const outFile = path.join(iconsDir, t.file);
    await page.screenshot({ path: outFile, omitBackground: t.omitBackground });
    const stat = fs.statSync(outFile);
    console.log(`Generated ${t.file} (${t.size}x${t.size}, ${stat.size} bytes)`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
