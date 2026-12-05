import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-07e-final/evidence';
const obscured = process.argv.includes('--obscured');
const folder = obscured ? 'dist/phase07ef-obscured-recordings' : root + '/recordings';
const sampleFolder = process.env.LUDO_QA_PLAYBACK_FRAMES ?? 'dist/phase07ef-recording-playback';
const expectedRecordings = Number(process.env.LUDO_QA_RECORDINGS ?? 4);
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const digest = data => createHash('sha256').update(data).digest('hex');
mkdirSync(sampleFolder, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const recordings = [];
try {
  const page = await browser.newPage({ viewport: { width: 550, height: 980 } });
  const suffix = obscured ? '-uninterrupted.mp4' : '-release-uninterrupted.mp4';
  for (const name of readdirSync(folder).filter(file => file.endsWith(suffix)).sort()) {
    const file = folder + '/' + name;
    await page.goto(pathToFileURL(path.resolve(file)).href);
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    const video = page.locator('video');
    const media = await video.evaluate(element => {
      element.pause();
      return { durationSeconds: element.duration, width: element.videoWidth, height: element.videoHeight };
    });
    assert.ok(media.durationSeconds > 0 && media.width === 540 && media.height === 960);
    const frames = [];
    for (const [label, at] of [['opening', .4], ['terminal', media.durationSeconds - .15]]) {
      await video.evaluate((element, seconds) => new Promise((resolve, reject) => {
        element.addEventListener('seeked', resolve, { once: true });
        element.addEventListener('error', reject, { once: true });
        element.currentTime = seconds;
      }), at);
      const screenshot = await video.screenshot({ path: sampleFolder + '/' + name.slice(0, -4) + '-' + label + '.png' });
      frames.push({ label, at, sha256: digest(screenshot) });
    }
    assert.notEqual(frames[0].sha256, frames[1].sha256);
    recordings.push({ file, sha256: digest(readFileSync(file)), ...media, frames });
    console.log(name, media);
  }
  assert.equal(recordings.length, expectedRecordings);
  writeFileSync(root + '/android/' + (obscured ? 'obscured' : 'clean') + '-recording-playback.json',
    JSON.stringify({ browser: browser.version(), recordings }, null, 2) + '\n');
} finally {
  await browser.close();
}
