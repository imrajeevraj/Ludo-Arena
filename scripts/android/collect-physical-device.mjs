import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [serial, apk, output] = process.argv.slice(2);
assert.ok(serial && apk && output, 'Expected explicit physical serial, APK path and output path');
assert.doesNotMatch(serial, /^emulator-/);
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  (process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null);
const adb = sdk ? path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb') : 'adb';
const shell = (...args) => execFileSync(adb, ['-s', serial, 'shell', ...args], {
  encoding: 'utf8', timeout: 15_000
}).trim();
const prop = key => shell('getprop', key);
assert.notEqual(prop('ro.kernel.qemu'), '1');
assert.notEqual(prop('ro.boot.qemu'), '1');
const select = (service, re) => shell('dumpsys', service).split(/\r?\n/).find(line => re.test(line))?.trim() ?? null;
const result = {
  observedAt: new Date().toISOString(),
  scope: 'Read-only environment inventory before human qualification.',
  manufacturer: prop('ro.product.manufacturer'),
  model: prop('ro.product.model'),
  android: prop('ro.build.version.release'),
  apiLevel: Number(prop('ro.build.version.sdk')),
  hardware: prop('ro.hardware'),
  processor: prop('ro.soc.model'),
  memory: shell('cat', '/proc/meminfo').split(/\r?\n/)[0],
  gpu: select('SurfaceFlinger', /GLES:/),
  resolution: shell('wm', 'size'),
  refreshRate: select('display', /renderFrameRate [\d.]+/)?.match(/renderFrameRate ([\d.]+)/)?.[1] ?? null,
  webview: select('webviewupdate', /Current WebView package/),
  thermal: select('thermalservice', /Thermal Status/),
  apkName: path.basename(apk),
  apkSha256: createHash('sha256').update(readFileSync(apk)).digest('hex')
};
mkdirSync(path.dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
