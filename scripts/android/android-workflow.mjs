import { execFileSync, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * Reproducible Cross-Platform Android Build, Sync & Artifact Verification Runner (`P06.1` & `P06.13`).
 *
 * Guarantees:
 * - Always builds fresh Angular production assets (`ng build`) before `cap sync` so stale JS is never packaged.
 * - Resolves `JAVA_HOME` (JDK 21) and `ANDROID_HOME` / `ANDROID_SDK_ROOT` deterministically on Windows/Linux/macOS.
 * - Writes gitignored `android/local.properties` when needed.
 * - Supports `sync`, `open`, `run`, `build:debug`, `build:release`, `bundle`, and `package-all`.
 * - Never logs or writes signing secrets (`LUDO_UPLOAD_STORE_PASSWORD`, `LUDO_UPLOAD_KEY_PASSWORD`).
 */

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const action = process.argv[2] || 'sync';
const edition = action === 'package-all' ? process.argv[3] : undefined;
const artifactFolder = action === 'package-all' ? process.argv[4] ?? 'android-artifacts' : 'android-artifacts';
if (edition && !['personal', 'commercial'].includes(edition)) {
  throw new Error('Expected the personal or commercial build edition');
}
if (!/^[a-z0-9][a-z0-9-]*$/.test(artifactFolder)) {
  throw new Error('Expected an artifact folder name under dist');
}
const signingVariables = [
  'LUDO_UPLOAD_STORE_FILE', 'LUDO_UPLOAD_STORE_PASSWORD',
  'LUDO_UPLOAD_KEY_ALIAS', 'LUDO_UPLOAD_KEY_PASSWORD'
];
const signingRequested = signingVariables.some(name => process.env[name]);
if (process.env.LUDO_REQUIRE_UNSIGNED_RELEASE === '1' && signingRequested) {
  throw new Error('Signing configuration is forbidden in an unsigned packaging environment.');
}
const buildsRelease = ['build:release', 'bundle', 'package-all'].includes(action);
if (buildsRelease && signingRequested &&
    (!signingVariables.every(name => process.env[name]) || !fs.existsSync(process.env.LUDO_UPLOAD_STORE_FILE))) {
  throw new Error('Release signing configuration is incomplete or its keystore is unavailable.');
}

function resolveJdk21() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin'))) {
    return process.env.JAVA_HOME;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Java\\jdk-21.0.10',
          'C:\\Program Files\\Java\\jdk-21',
          'C:\\Program Files\\Eclipse Adoptium\\jdk-21',
          'C:\\Program Files\\Android\\Android Studio\\jbr'
        ]
      : ['/usr/lib/jvm/temurin-21-jdk-amd64', '/usr/lib/jvm/java-21-openjdk-amd64'];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  if (process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Java')) {
    for (const entry of fs.readdirSync('C:\\Program Files\\Java')) {
      if (entry.startsWith('jdk-21')) return path.join('C:\\Program Files\\Java', entry);
    }
  }
  return undefined;
}

function resolveAndroidSdk() {
  const fromEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const home = os.homedir();
  const candidates =
    process.platform === 'win32'
      ? [path.join(home, 'AppData', 'Local', 'Android', 'Sdk'), 'C:\\Android\\Sdk']
      : [path.join(home, 'Android', 'Sdk'), path.join(home, 'Library', 'Android', 'sdk')];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function buildEnv() {
  const env = { ...process.env };
  const javaHome = resolveJdk21();
  const androidSdk = resolveAndroidSdk();
  const pathSep = process.platform === 'win32' ? ';' : ':';
  const extraPaths = [];

  if (javaHome) {
    env.JAVA_HOME = javaHome;
    extraPaths.push(path.join(javaHome, 'bin'));
  }
  if (androidSdk) {
    env.ANDROID_HOME = androidSdk;
    env.ANDROID_SDK_ROOT = androidSdk;
    extraPaths.push(path.join(androidSdk, 'platform-tools'), path.join(androidSdk, 'emulator'));
    if (fs.existsSync(ANDROID_DIR)) {
      const localProps = path.join(ANDROID_DIR, 'local.properties');
      const escapedSdk = androidSdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
      fs.writeFileSync(localProps, `sdk.dir=${escapedSdk}\n`, 'utf8');
    }
  }
  if (extraPaths.length > 0) {
    env.PATH = [...extraPaths, env.PATH || ''].join(pathSep);
  }
  return env;
}

function runCmd(cmd, args, cwd = ROOT, env = buildEnv()) {
  const isWinCmd = process.platform === 'win32' && (cmd.endsWith('.cmd') || cmd.endsWith('.bat') || cmd === 'npx' || cmd === 'npm');
  const res = spawnSync(cmd, args, {
    cwd,
    env,
    stdio: 'inherit',
    shell: isWinCmd
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function runAngularBuildAndCapSync(env) {
  console.log('[1/2] Building fresh Angular production bundle (dist/ludo-arena/browser)...');
  runCmd('npm', ['run', edition ? 'build:' + edition : 'build'], ROOT, env);
  console.log('[2/2] Synchronizing production web assets & Capacitor plugins to Android...');
  runCmd('npx', ['cap', 'sync', 'android'], ROOT, env);
}

function runGradle(tasks, env) {
  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const editionProperty = edition === 'commercial' ? ['-PludoCommercialEdition=true'] : [];
  runCmd(gradlew, [...tasks, ...editionProperty], ANDROID_DIR, env);
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function exportDistributionArtifacts(buildTypes) {
  const outDir = path.join(ROOT, 'dist', artifactFolder, ...(edition ? [edition] : []));
  fs.mkdirSync(outDir, { recursive: true });
  const versionName = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const hasReleaseSigning = buildsRelease && signingRequested;

  const candidates = [
    {
      src: path.join(ANDROID_DIR, 'app/build/outputs/apk/debug/app-debug.apk'),
      destName: `LudoArena-${versionName}-debug.apk`,
      buildType: 'debug',
      signingStatus: 'DEBUG_SIGNED'
    },
    {
      src: path.join(
        ANDROID_DIR,
        hasReleaseSigning
          ? 'app/build/outputs/apk/release/app-release.apk'
          : 'app/build/outputs/apk/release/app-release-unsigned.apk'
      ),
      destName: hasReleaseSigning
        ? `LudoArena-${versionName}-release-signed.apk`
        : `LudoArena-${versionName}-release-unsigned.apk`,
      buildType: 'release-apk',
      signingStatus: hasReleaseSigning ? 'RELEASE_SIGNED' : 'UNSIGNED_NOT_DISTRIBUTABLE'
    },
    {
      src: path.join(ANDROID_DIR, 'app/build/outputs/bundle/release/app-release.aab'),
      destName: `LudoArena-${versionName}-release.aab`,
      buildType: 'release-aab',
      signingStatus: hasReleaseSigning ? 'UPLOAD_KEY_SIGNED' : 'UNSIGNED_REQUIRES_UPLOAD_KEY'
    }
  ];

  const commitSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const workingTreeDirty = Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim());
  const builtAt = new Date().toISOString();
  const exported = [];
  const checksumLines = [];

  for (const item of candidates.filter(candidate => buildTypes.includes(candidate.buildType))) {
    if (!fs.existsSync(item.src)) throw new Error('Missing Gradle output: ' + item.src);
    {
      const dst = path.join(outDir, item.destName);
      fs.copyFileSync(item.src, dst);
      const sizeBytes = fs.statSync(dst).size;
      const sha256 = sha256File(dst);
      checksumLines.push(`${sha256}  ${item.destName}`);
      exported.push({
        artifactName: item.destName,
        gradleOutputPath: path.relative(ROOT, item.src).replace(/\\/g, '/'),
        distributionPath: path.relative(ROOT, dst).replace(/\\/g, '/'),
        buildType: item.buildType,
        signingStatus: item.signingStatus,
        sizeBytes,
        sizeMB: Number((sizeBytes / (1024 * 1024)).toFixed(2)),
        sha256,
        checkoutHead: commitSha,
        workingTreeDirty,
        builtAt
      });
    }
  }

  if (checksumLines.length > 0) {
    const sumsContent = checksumLines.join('\n') + '\n';
    fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), sumsContent, 'utf8');
    if (action === 'package-all') {
      fs.writeFileSync(path.join(outDir, 'build-provenance.json'), JSON.stringify({
        edition: edition ?? 'personal',
        version: versionName,
        checkoutHead: commitSha,
        workingTreeDirty,
        node: process.version,
        lockfileSha256: sha256File(path.join(ROOT, 'package-lock.json')),
        artifacts: exported
      }, null, 2) + '\n', 'utf8');
    }
    const auditBuildDir = path.join(ROOT, 'audit/phase-06/evidence/android-build');
    if (!edition && fs.existsSync(auditBuildDir)) {
      fs.writeFileSync(path.join(auditBuildDir, 'SHA256SUMS.txt'), sumsContent, 'utf8');
    }
  }

  return exported;
}

const env = buildEnv();

switch (action) {
  case 'sync':
    runAngularBuildAndCapSync(env);
    break;
  case 'open':
    runCmd('npx', ['cap', 'open', 'android'], ROOT, env);
    break;
  case 'run':
    runAngularBuildAndCapSync(env);
    runCmd('npx', ['cap', 'run', 'android', ...process.argv.slice(3)], ROOT, env);
    break;
  case 'build:debug':
    runAngularBuildAndCapSync(env);
    runGradle([':app:assembleDebug'], env);
    exportDistributionArtifacts(['debug']);
    break;
  case 'build:release':
    runAngularBuildAndCapSync(env);
    runGradle([':app:assembleRelease'], env);
    exportDistributionArtifacts(['release-apk']);
    break;
  case 'bundle':
    runAngularBuildAndCapSync(env);
    runGradle([':app:bundleRelease'], env);
    exportDistributionArtifacts(['release-aab']);
    break;
  case 'package-all':
    runAngularBuildAndCapSync(env);
    runGradle([':app:assembleDebug', ':app:assembleRelease', ':app:bundleRelease'], env);
    console.log(JSON.stringify(exportDistributionArtifacts(['debug', 'release-apk', 'release-aab']), null, 2));
    break;
  default:
    console.error(`Unknown android-workflow action: ${action}`);
    process.exit(1);
}
