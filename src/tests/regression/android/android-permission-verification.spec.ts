import { describe, expect, it } from 'vitest';
import {
  EXPECTED_ANDROID_APP_ID,
  EXPECTED_MIN_SDK,
  EXPECTED_TARGET_SDK,
  FORBIDDEN_PERMISSIONS,
  validateAndroidSecurityConfiguration
} from '../../../app/core/platform/security/android-security-policy';

describe('P06.11 — Android Native Permission, Cleartext, Bridge & SDK Security Policy', () => {
  it('accepts Ludo Arena hardened Android API 36 configuration and rejects dangerous permissions, cleartext HTTP, remote URLs, or release debugging', () => {
    const productionBaseline = validateAndroidSecurityConfiguration({
      appId: EXPECTED_ANDROID_APP_ID,
      minSdk: EXPECTED_MIN_SDK,
      targetSdk: EXPECTED_TARGET_SDK,
      compileSdk: EXPECTED_TARGET_SDK,
      usesCleartextTraffic: false,
      serverUrl: undefined,
      androidScheme: 'https',
      allowMixedContent: false,
      webContentsDebuggingEnabledInRelease: false,
      allowNavigationHosts: ['localhost'],
      requestedPermissions: [
        'android.permission.VIBRATE',
        'com.smvmsoftware.ludoarena.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
      ]
    });
    expect(productionBaseline.valid).toBe(true);
    expect(productionBaseline.violations).toEqual([]);

    for (const forbidden of FORBIDDEN_PERMISSIONS) {
      const check = validateAndroidSecurityConfiguration({
        appId: EXPECTED_ANDROID_APP_ID,
        minSdk: 26,
        targetSdk: 36,
        compileSdk: 36,
        usesCleartextTraffic: false,
        androidScheme: 'https',
        allowMixedContent: false,
        webContentsDebuggingEnabledInRelease: false,
        allowNavigationHosts: ['localhost'],
        requestedPermissions: [forbidden]
      });
      expect(check.valid).toBe(false);
      expect(check.violations[0]).toContain(forbidden);
    }

    const misconfigured = validateAndroidSecurityConfiguration({
      appId: 'com.wrong.app',
      minSdk: 21,
      targetSdk: 34,
      compileSdk: 34,
      usesCleartextTraffic: true,
      serverUrl: 'https://external.example.com',
      androidScheme: 'http',
      allowMixedContent: true,
      webContentsDebuggingEnabledInRelease: true,
      allowNavigationHosts: ['localhost', '*.evil.example'],
      requestedPermissions: ['android.permission.INTERNET']
    });
    expect(misconfigured.valid).toBe(false);
    expect(misconfigured.violations.length).toBeGreaterThanOrEqual(8);
  });
});
