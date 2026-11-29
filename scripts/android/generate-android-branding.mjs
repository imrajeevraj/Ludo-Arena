import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

/**
 * Deterministic Zero-Dependency Android Branding, Adaptive Icon & Splash Generator (`P06.7`).
 *
 * Generates:
 * 1. Android Adaptive Launcher Icons (`mipmap-anydpi-v26/ic_launcher.xml` & `ic_launcher_round.xml`)
 *    - Background (`@color/ic_launcher_background` = `#0C1528` Midnight Arena)
 *    - Foreground (`@drawable/ic_launcher_foreground` = 108dp vector with artwork inside safe 66dp circle)
 *    - Monochrome (`@drawable/ic_launcher_monochrome` = Android 13+ themed icon silhouette)
 * 2. Legacy density-specific PNG icons (`mdpi` 48, `hdpi` 72, `xhdpi` 96, `xxhdpi` 144, `xxxhdpi` 192)
 *    for `ic_launcher.png`, `ic_launcher_round.png`, and `ic_launcher_foreground.png`.
 * 3. Android 12+ SplashScreen API vector icon (`@drawable/splash_brand_icon`) + legacy `@drawable/splash`
 *    with `#0C1528` Midnight Arena background so cold/warm launches never flash white.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, typeBytes, data, crc]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width) return;
  const idx = (y * width + x) * 4;
  if (idx < 0 || idx + 3 >= buf.length) return;
  const srcA = Math.max(0, Math.min(1, a / 255));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function renderLauncherPng(size, mode) {
  // mode: 'square' | 'round' | 'foreground'
  const buf = Buffer.alloc(size * size * 4, 0);
  const center = (size - 1) / 2;
  const scale = mode === 'foreground' ? 0.56 : 0.78;
  const boardHalf = (size * scale) / 2;
  const boardRadius = boardHalf * 0.24;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Background container for legacy square/round icons
      if (mode !== 'foreground') {
        let bgDist = -10;
        if (mode === 'round') {
          bgDist = Math.hypot(x - center, y - center) - size * 0.475;
        } else {
          bgDist = sdRoundedBox(x, y, center, center, size * 0.46, size * 0.46, size * 0.2);
        }
        if (bgDist <= 0.75) {
          const cov = Math.max(0, Math.min(1, 0.5 - bgDist));
          // Midnight Arena radial gradient (#1A2D4E -> #0C1528)
          const t = Math.min(1, Math.hypot(x - center, y - center) / (size * 0.5));
          const r = Math.round(26 * (1 - t) + 12 * t);
          const g = Math.round(45 * (1 - t) + 21 * t);
          const b = Math.round(78 * (1 - t) + 40 * t);
          blendPixel(buf, size, x, y, r, g, b, Math.round(cov * 255));
        }
      }

      // Gold outer crest frame
      const frameDist = sdRoundedBox(x, y, center, center, boardHalf, boardHalf, boardRadius);
      if (frameDist <= 0.75) {
        const cov = Math.max(0, Math.min(1, 0.5 - frameDist));
        blendPixel(buf, size, x, y, 243, 197, 108, Math.round(cov * 255));
      }

      // Inner dark slate board surface
      const innerHalf = boardHalf * 0.88;
      const innerDist = sdRoundedBox(x, y, center, center, innerHalf, innerHalf, boardRadius * 0.82);
      if (innerDist <= 0.75) {
        const cov = Math.max(0, Math.min(1, 0.5 - innerDist));
        blendPixel(buf, size, x, y, 15, 27, 51, Math.round(cov * 255));
      }

      // Four quadrant Ludo yards (Red TL, Green TR, Blue BL, Yellow BR)
      const qOffset = innerHalf * 0.48;
      const qHalf = innerHalf * 0.34;
      const qRad = qHalf * 0.32;
      const quadrants = [
        [-qOffset, -qOffset, 225, 85, 85],    // Red
        [qOffset, -qOffset, 56, 174, 118],    // Green
        [-qOffset, qOffset, 64, 139, 229],    // Blue
        [qOffset, qOffset, 226, 185, 73]      // Yellow
      ];
      for (const [dx, dy, qr, qg, qb] of quadrants) {
        const qd = sdRoundedBox(x, y, center + dx, center + dy, qHalf, qHalf, qRad);
        if (qd <= 0.75) {
          const cov = Math.max(0, Math.min(1, 0.5 - qd));
          blendPixel(buf, size, x, y, qr, qg, qb, Math.round(cov * 255));
        }
        // Crisp white inner token pip
        const pipD = Math.hypot(x - (center + dx), y - (center + dy)) - qHalf * 0.38;
        if (pipD <= 0.75) {
          const cov = Math.max(0, Math.min(1, 0.5 - pipD));
          blendPixel(buf, size, x, y, 255, 255, 255, Math.round(cov * 242));
        }
      }

      // Central gold diamond crown
      const diamondDist = (Math.abs(x - center) + Math.abs(y - center)) / Math.SQRT2 - innerHalf * 0.22;
      if (diamondDist <= 0.75) {
        const cov = Math.max(0, Math.min(1, 0.5 - diamondDist));
        blendPixel(buf, size, x, y, 243, 197, 108, Math.round(cov * 255));
      }
    }
  }

  return encodeRgbaPng(size, size, buf);
}

const resRoot = path.resolve('android/app/src/main/res');
if (!fs.existsSync(resRoot)) {
  console.error('android/app/src/main/res does not exist yet; run npx cap add android first.');
  process.exit(1);
}

// 1. Colors & Splash/App Theme XML
const valuesDir = path.join(resRoot, 'values');
fs.mkdirSync(valuesDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0C1528</color>
    <color name="splash_background">#0C1528</color>
</resources>
`
);

// 2. Adaptive Icon Vector Drawables (108x108dp, artwork strictly within safe 66dp circle [21..87])
const drawableDir = path.join(resRoot, 'drawable');
fs.mkdirSync(drawableDir, { recursive: true });

const foregroundVectorXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <!-- Outer warm-gold Ludo Arena crest inside 66dp safe zone (24..84) -->
    <path
        android:fillColor="#F3C56C"
        android:pathData="M34,24L74,24A10,10 0 0,1 84,34L84,74A10,10 0 0,1 74,84L34,84A10,10 0 0,1 24,74L24,34A10,10 0 0,1 34,24Z" />
    <!-- Inner Midnight Arena board field (27..81) -->
    <path
        android:fillColor="#0F1B33"
        android:pathData="M35,27L73,27A8,8 0 0,1 81,35L81,73A8,8 0 0,1 73,81L35,81A8,8 0 0,1 27,73L27,35A8,8 0 0,1 35,27Z" />
    <!-- Red Yard (TL) -->
    <path
        android:fillColor="#E15555"
        android:pathData="M35,31L46,31A4,4 0 0,1 50,35L50,46A4,4 0 0,1 46,50L35,50A4,4 0 0,1 31,46L31,35A4,4 0 0,1 35,31Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M40.5,40.5m-3.6,0a3.6,3.6 0 1,0 7.2,0a3.6,3.6 0 1,0 -7.2,0" />
    <!-- Green Yard (TR) -->
    <path
        android:fillColor="#38AE76"
        android:pathData="M62,31L73,31A4,4 0 0,1 77,35L77,46A4,4 0 0,1 73,50L62,50A4,4 0 0,1 58,46L58,35A4,4 0 0,1 62,31Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M67.5,40.5m-3.6,0a3.6,3.6 0 1,0 7.2,0a3.6,3.6 0 1,0 -7.2,0" />
    <!-- Blue Yard (BL) -->
    <path
        android:fillColor="#408BE5"
        android:pathData="M35,58L46,58A4,4 0 0,1 50,62L50,73A4,4 0 0,1 46,77L35,77A4,4 0 0,1 31,73L31,62A4,4 0 0,1 35,58Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M40.5,67.5m-3.6,0a3.6,3.6 0 1,0 7.2,0a3.6,3.6 0 1,0 -7.2,0" />
    <!-- Yellow Yard (BR) -->
    <path
        android:fillColor="#E2B949"
        android:pathData="M62,58L73,58A4,4 0 0,1 77,62L77,73A4,4 0 0,1 73,77L62,77A4,4 0 0,1 58,73L58,62A4,4 0 0,1 62,58Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M67.5,67.5m-3.6,0a3.6,3.6 0 1,0 7.2,0a3.6,3.6 0 1,0 -7.2,0" />
    <!-- Central Home Diamond -->
    <path
        android:fillColor="#F3C56C"
        android:pathData="M54,46L62,54L54,62L46,54Z" />
</vector>
`;

const monochromeVectorXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFFFFF"
        android:fillType="evenOdd"
        android:pathData="M34,25L74,25A9,9 0 0,1 83,34L83,74A9,9 0 0,1 74,83L34,83A9,9 0 0,1 25,74L25,34A9,9 0 0,1 34,25ZM35,29L73,29A6,6 0 0,1 79,35L79,73A6,6 0 0,1 73,79L35,79A6,6 0 0,1 29,73L29,35A6,6 0 0,1 35,29Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M35,33L46,33A3,3 0 0,1 49,36L49,47A3,3 0 0,1 46,50L35,50A3,3 0 0,1 32,47L32,36A3,3 0 0,1 35,33Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M62,33L73,33A3,3 0 0,1 76,36L76,47A3,3 0 0,1 73,50L62,50A3,3 0 0,1 59,47L59,36A3,3 0 0,1 62,33Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M35,58L46,58A3,3 0 0,1 49,61L49,72A3,3 0 0,1 46,75L35,75A3,3 0 0,1 32,72L32,61A3,3 0 0,1 35,58Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M62,58L73,58A3,3 0 0,1 76,61L76,72A3,3 0 0,1 73,75L62,75A3,3 0 0,1 59,72L59,61A3,3 0 0,1 62,58Z" />
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M54,47L61,54L54,61L47,54Z" />
</vector>
`;

fs.writeFileSync(path.join(drawableDir, 'ic_launcher_foreground.xml'), foregroundVectorXml);
fs.writeFileSync(path.join(drawableDir, 'ic_launcher_monochrome.xml'), monochromeVectorXml);
fs.writeFileSync(path.join(drawableDir, 'splash_brand_icon.xml'), foregroundVectorXml);

// Replace Capacitor default raster splash PNGs with clean vector layer-list splash (#0C1528 + centered crest)
for (const entry of fs.readdirSync(resRoot)) {
  if (entry.startsWith('drawable-port-') || entry.startsWith('drawable-land-')) {
    const splashPng = path.join(resRoot, entry, 'splash.png');
    if (fs.existsSync(splashPng)) fs.unlinkSync(splashPng);
  }
}
const rootSplashPng = path.join(drawableDir, 'splash.png');
if (fs.existsSync(rootSplashPng)) fs.unlinkSync(rootSplashPng);

fs.writeFileSync(
  path.join(drawableDir, 'splash.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/splash_background" />
    <item
        android:width="144dp"
        android:height="144dp"
        android:drawable="@drawable/splash_brand_icon"
        android:gravity="center" />
</layer-list>
`
);

// 3. Adaptive Icon XMLs (`mipmap-anydpi-v26`)
const anyDpiDir = path.join(resRoot, 'mipmap-anydpi-v26');
fs.mkdirSync(anyDpiDir, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), adaptiveXml);
fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), adaptiveXml);

// 4. Density-Specific Legacy Launcher PNGs
const densities = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432]
];

const generatedFiles = [
  'values/ic_launcher_background.xml',
  'drawable/ic_launcher_foreground.xml',
  'drawable/ic_launcher_monochrome.xml',
  'drawable/splash_brand_icon.xml',
  'drawable/splash.xml',
  'mipmap-anydpi-v26/ic_launcher.xml',
  'mipmap-anydpi-v26/ic_launcher_round.xml'
];

for (const [folder, legacySize, fgSize] of densities) {
  const dir = path.join(resRoot, folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderLauncherPng(legacySize, 'square'));
  fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderLauncherPng(legacySize, 'round'));
  fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderLauncherPng(fgSize, 'foreground'));
  generatedFiles.push(
    `${folder}/ic_launcher.png`,
    `${folder}/ic_launcher_round.png`,
    `${folder}/ic_launcher_foreground.png`
  );
}

// 5. Update styles.xml so cold launch & SplashScreen API use Midnight Arena #0C1528 without white flash
const stylesXmlPath = path.join(valuesDir, 'styles.xml');
fs.writeFileSync(
  stylesXmlPath,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">#0C1528</item>
        <item name="colorPrimaryDark">#0C1528</item>
        <item name="colorAccent">#F3C56C</item>
        <item name="android:windowBackground">@color/splash_background</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">@color/splash_background</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">@color/splash_background</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_brand_icon</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:background">@drawable/splash</item>
    </style>
</resources>
`
);
generatedFiles.push('values/styles.xml');

console.log(`Generated ${generatedFiles.length} Android branding & splash resources successfully.`);
