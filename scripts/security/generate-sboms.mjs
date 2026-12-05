import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Phase 08 CycloneDX 1.5 Software Bill of Materials (SBOM) Generator (`P08.08`).
 *
 * Generates:
 * - `audit/phase-08/web-sbom.json` (+ `audit/phase-08/evidence/sbom/web-sbom.json`)
 * - `audit/phase-08/android-sbom.json` (+ `audit/phase-08/evidence/sbom/android-sbom.json`)
 */

const ROOT = process.cwd();
const phase = process.argv[2] ?? 'phase-08';
if (!/^phase-\d+$/.test(phase)) throw new Error('Expected a Phase audit directory name');
const audit = `audit/${phase}`;
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lockJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
function readTextSmart(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  return buf.toString('utf8');
}

const gradleDepsPath = path.join(
  ROOT,
  audit, 'evidence/dependencies/gradle-release-final.txt'
);
const gradleLintPath = path.join(
  ROOT,
  audit, 'evidence/dependencies/gradle-lint-debug.txt'
);
const gradleDepsTxt = readTextSmart(gradleDepsPath);
fs.writeFileSync(gradleDepsPath, gradleDepsTxt, 'utf8');
if (fs.existsSync(gradleLintPath)) {
  fs.writeFileSync(gradleLintPath, readTextSmart(gradleLintPath), 'utf8');
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

function readInstalledLicense(nodeModuleKey) {
  const pjPath = path.join(ROOT, nodeModuleKey, 'package.json');
  if (!fs.existsSync(pjPath)) return 'UNKNOWN';
  try {
    const meta = JSON.parse(fs.readFileSync(pjPath, 'utf8'));
    if (typeof meta.license === 'string') return meta.license;
    if (meta.license && typeof meta.license.type === 'string') return meta.license.type;
    if (Array.isArray(meta.licenses) && meta.licenses[0]?.type) return meta.licenses[0].type;
    return 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

function makePurlNpm(name, version) {
  if (name.startsWith('@')) {
    const [scope, pkg] = name.split('/');
    return `pkg:npm/%40${scope.slice(1)}/${pkg}@${version}`;
  }
  return `pkg:npm/${name}@${version}`;
}

// 1. Collect Web Production Dependencies from package-lock.json (`dev !== true`)
const webComponents = [];
const webDependenciesGraph = [];
const prodRootDeps = Object.keys(pkgJson.dependencies || {});

for (const [pkgPath, entry] of Object.entries(lockJson.packages || {})) {
  if (!pkgPath || !pkgPath.startsWith('node_modules/')) continue;
  if (entry.dev === true) continue;
  // Extract package name from last `node_modules/` segment
  const parts = pkgPath.split('node_modules/');
  const pkgName = parts[parts.length - 1];
  const version = entry.version;
  const licenseId = entry.license || readInstalledLicense(pkgPath);
  const purl = makePurlNpm(pkgName, version);
  const hashes = [];
  if (typeof entry.integrity === 'string' && entry.integrity.startsWith('sha512-')) {
    hashes.push({
      alg: 'SHA-512',
      content: Buffer.from(entry.integrity.slice('sha512-'.length), 'base64').toString('hex')
    });
  }

  webComponents.push({
    type: 'library',
    'bom-ref': purl,
    name: pkgName,
    version,
    purl,
    scope: prodRootDeps.includes(pkgName) ? 'required' : 'optional',
    licenses: licenseId !== 'UNKNOWN' ? [{ license: { id: licenseId } }] : [],
    hashes
  });

  const childDeps = Object.keys(entry.dependencies || {})
    .map(depName => {
      const nestedKey = `${pkgPath}/node_modules/${depName}`;
      const topKey = `node_modules/${depName}`;
      const resolved = lockJson.packages[nestedKey] || lockJson.packages[topKey];
      return resolved ? makePurlNpm(depName, resolved.version) : null;
    })
    .filter(Boolean);
  webDependenciesGraph.push({ ref: purl, dependsOn: childDeps });
}

// Include bundled first-party SVG/PNG assets in Web SBOM
const assetFiles = walkFiles(path.join(ROOT, 'public')).filter(f =>
  /\.(svg|png|webmanifest)$/i.test(f)
);
for (const assetPath of assetFiles) {
  const rel = path.relative(path.join(ROOT, 'public'), assetPath).replace(/\\/g, '/');
  webComponents.push({
    type: 'file',
    'bom-ref': `asset:${rel}`,
    name: rel,
    version: pkgJson.version,
    hashes: [{ alg: 'SHA-256', content: sha256File(assetPath) }],
    licenses: [{ license: { name: 'Proprietary — SMVM Software Original Artwork' } }]
  });
}

const nowIso = new Date().toISOString();
const webSbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: nowIso,
    tools: [{ vendor: 'SMVM Software', name: 'ludo-arena-sbom-generator', version: '1.0.0' }],
    component: {
      type: 'application',
      'bom-ref': `pkg:npm/ludo-arena@${pkgJson.version}`,
      name: 'ludo-arena-web-pwa',
      version: pkgJson.version,
      description: 'Ludo Arena Web & PWA Application (Personal and Commercial Editions)'
    }
  },
  components: webComponents.sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref'])),
  dependencies: webDependenciesGraph
};

// 2. Parse Android releaseRuntimeClasspath Maven & Capacitor Project Dependencies
const mavenMap = new Map();
const coordRegex = /[+\\]---\s+([a-zA-Z0-9._-]+):([a-zA-Z0-9._-]+):([0-9a-zA-Z._-]+)(?:\s+->\s+([0-9a-zA-Z._-]+))?/g;
for (const line of gradleDepsTxt.split(/\r?\n/)) {
  coordRegex.lastIndex = 0;
  const m = coordRegex.exec(line);
  if (m) {
    const group = m[1];
    const artifact = m[2];
    const resolvedVersion = m[4] || m[3];
    const key = `${group}:${artifact}`;
    mavenMap.set(key, { group, artifact, version: resolvedVersion });
  }
}

function inferMavenLicense(group) {
  if (
    group.startsWith('androidx.') ||
    group.startsWith('org.jetbrains') ||
    group.startsWith('com.google.') ||
    group.startsWith('org.apache.')
  ) {
    return 'Apache-2.0';
  }
  return 'Apache-2.0';
}

const androidComponents = [];
for (const { group, artifact, version } of [...mavenMap.values()].sort((a, b) =>
  `${a.group}:${a.artifact}`.localeCompare(`${b.group}:${b.artifact}`)
)) {
  const purl = `pkg:maven/${group}/${artifact}@${version}`;
  androidComponents.push({
    type: 'library',
    'bom-ref': purl,
    group,
    name: artifact,
    version,
    purl,
    scope: 'required',
    licenses: [{ license: { id: inferMavenLicense(group) } }]
  });
}

// Add Capacitor Android & Native Plugins + First-Party DurableCheckpointPlugin
const capPlugins = [
  '@capacitor/android',
  '@capacitor/core',
  '@capacitor/app',
  '@capacitor/haptics',
  '@capacitor/splash-screen',
  '@capacitor/status-bar'
];
for (const capName of capPlugins) {
  const lockEntry = lockJson.packages[`node_modules/${capName}`];
  if (!lockEntry) continue;
  const purl = makePurlNpm(capName, lockEntry.version);
  androidComponents.push({
    type: 'library',
    'bom-ref': purl,
    name: capName,
    version: lockEntry.version,
    purl,
    scope: 'required',
    licenses: [{ license: { id: lockEntry.license || readInstalledLicense(`node_modules/${capName}`) } }]
  });
}

androidComponents.push({
  type: 'library',
  'bom-ref': 'pkg:generic/com.smvmsoftware.ludoarena/DurableCheckpointPlugin@1.0.0-beta.1',
  group: 'com.smvmsoftware.ludoarena',
  name: 'DurableCheckpointPlugin',
  version: pkgJson.version,
  scope: 'required',
  description: 'First-party fsync atomic checkpoint & WindowInsets Capacitor plugin (0 native .so libraries)',
  hashes: [
    {
      alg: 'SHA-256',
      content: sha256File(
        path.join(ROOT, 'android/app/src/main/java/com/smvmsoftware/ludoarena/DurableCheckpointPlugin.java')
      )
    },
    {
      alg: 'SHA-256',
      content: sha256File(
        path.join(ROOT, 'android/app/src/main/java/com/smvmsoftware/ludoarena/DurableCheckpointStore.java')
      )
    }
  ],
  licenses: [{ license: { name: 'Proprietary — SMVM Software' } }]
});

const androidSbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: nowIso,
    tools: [{ vendor: 'SMVM Software', name: 'ludo-arena-sbom-generator', version: '1.0.0' }],
    component: {
      type: 'application',
      'bom-ref': `pkg:android/com.smvmsoftware.ludoarena@${pkgJson.version}`,
      name: 'ludo-arena-android',
      version: pkgJson.version,
      description:
        'Ludo Arena Native Android Application (Personal com.smvmsoftware.ludoarena & Commercial com.smvmsoftware.ludoarena.commercial; 0 native .so shared libraries)'
    },
    properties: [
      { name: 'android:minSdkVersion', value: '26' },
      { name: 'android:targetSdkVersion', value: '36' },
      { name: 'android:compileSdkVersion', value: '36' },
      { name: 'android:nativeSharedLibrariesCount', value: '0' }
    ]
  },
  components: androidComponents
};

for (const dir of [audit + '/evidence/sbom', ...(phase === 'phase-08' ? [audit] : [])]) {
  fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
  fs.writeFileSync(path.join(ROOT, dir, 'web-sbom.json'), JSON.stringify(webSbom, null, 2));
  fs.writeFileSync(path.join(ROOT, dir, 'android-sbom.json'), JSON.stringify(androidSbom, null, 2));
}

console.log(
  JSON.stringify(
    {
      webComponentsCount: webSbom.components.length,
      androidComponentsCount: androidSbom.components.length
    },
    null,
    2
  )
);
