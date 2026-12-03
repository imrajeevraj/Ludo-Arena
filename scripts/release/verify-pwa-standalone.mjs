import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [edition, site, output] = process.argv.slice(2);
assert.ok(['personal', 'commercial'].includes(edition));
const directory = path.resolve(site);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(directory, '.' + (name === '/' ? '/index.html' : name));
  if (!file.startsWith(directory + path.sep)) return res.writeHead(404).end();
  try {
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch { res.destroy(); }
});
let port = edition === 'personal' ? 49168 : 49169;
for (;;) {
  const result = await new Promise(resolve => {
    server.once('error', resolve);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', resolve); resolve(null); });
  });
  if (!result) break;
  if (result.code !== 'EADDRINUSE') throw result;
  port += 2;
}
const origin = 'http://127.0.0.1:' + server.address().port + '/';
const manifest = JSON.parse(readFileSync(path.join(directory, 'manifest.webmanifest')));
const manifestId = new URL(manifest.id, origin).href;
const report = { edition, status: 'NOT VERIFIED', browser: 'Google Chrome persistent isolated headless profile' };
let context;
let cdp;
let installed = false;
try {
  context = await chromium.launchPersistentContext(mkdtempSync('dist/phase09-tools/pwa-profile-'), {
    channel: 'chrome', headless: true, viewport: { width: 430, height: 932 }
  });
  const page = context.pages()[0];
  await page.goto(origin);
  await page.locator('.home-screen').waitFor();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 60000 });
  cdp = await context.newCDPSession(page);
  await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: origin });
  installed = true;
  report.installSucceeded = true;
  await cdp.send('PWA.getOsAppState', { manifestId });
  await cdp.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' });
  const [app] = await Promise.all([
    context.waitForEvent('page', { timeout: 25000 }),
    cdp.send('PWA.launch', { manifestId })
  ]);
  await app.locator('.home-screen').waitFor();
  assert.equal(new URL(app.url()).origin, new URL(origin).origin);
  report.launchedInstalledOrigin = true;
  assert.ok(await app.evaluate(() => matchMedia('(display-mode: standalone)').matches));
  await cdp.send('PWA.uninstall', { manifestId });
  installed = false;
  report.standaloneDisplayMode = true;
  report.uninstalledAfterCheck = true;
  report.status = 'PASS';
} catch (error) {
  report.error = error.message;
  process.exitCode = 1;
} finally {
  if (installed) {
    try {
      await cdp.send('PWA.uninstall', { manifestId });
      report.uninstalledAfterCheck = true;
    } catch (error) {
      report.cleanupError = error.message;
    }
  }
  await context?.close();
  server.close();
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}
