import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:9841';
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.qaDevelopmentViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
      window.qaDevelopmentViolations.push(event.effectiveDirective);
    });
  });
  await page.goto(origin);
  await page.waitForSelector('.home-screen h1');
  await page.locator('.home-actions > button').first().click();
  await page.waitForSelector('.setup-screen');
  const data = await page.evaluate(() => ({
    policy: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content,
    violations: window.qaDevelopmentViolations,
    serviceWorkerControlled: Boolean(navigator.serviceWorker.controller)
  }));
  assert.match(data.policy, /connect-src 'self' ws: wss:/);
  assert.deepEqual(data.violations, []);
  assert.deepEqual(errors, []);
  assert.equal(data.serviceWorkerControlled, false);
  writeFileSync('audit/phase-08/evidence/csp/development.json', JSON.stringify({ status: 'PASS', origin, ...data, errors }, null, 2) + '\n');
} finally {
  await browser.close();
}
