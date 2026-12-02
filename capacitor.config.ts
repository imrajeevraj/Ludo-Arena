import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Ludo Arena — Production Capacitor Configuration (`P06.1` / `REC-032`).
 *
 * Security & Offline Guarantees:
 * - Loads strictly locally packaged Angular production assets from `dist/ludo-arena/browser`.
 * - Uses `https://localhost` scheme (`cleartext: false`, `allowMixedContent: false`).
 * - Never loads a remote hosted website (`server.url` intentionally omitted).
 * - Restricts native bridge navigation exclusively to `localhost`.
 * - Disables WebView remote debugging in production (`webContentsDebuggingEnabled: false`;
 *   debug builds enable it conditionally via `BuildConfig.DEBUG` in `MainActivity.java`).
 */
const config: CapacitorConfig = {
  appId: 'com.smvmsoftware.ludoarena',
  appName: 'Ludo Arena',
  webDir: 'dist/ludo-arena/browser',
  backgroundColor: '#0C1528',
  includePlugins: [
    '@capacitor/app',
    '@capacitor/haptics',
    '@capacitor/splash-screen',
    '@capacitor/status-bar'
  ],
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
    cleartext: false
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#0C1528'
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      launchShowDuration: 0,
      backgroundColor: '#0C1528',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE',
      splashFullScreen: false,
      splashImmersive: false
    }
  }
};

export default config;
