/**
 * Native Android Manifest, WebView & Permission Security Validator (`P06.11`).
 *
 * Enforces Ludo Arena's zero-telemetry, zero-dangerous-permission, local-only `https://localhost`
 * trust boundary across both automated unit tests and build-time manifest verification.
 */

export const EXPECTED_ANDROID_APP_ID = 'com.smvmsoftware.ludoarena';
export const EXPECTED_MIN_SDK = 26;
export const EXPECTED_TARGET_SDK = 36;

export const ALLOWED_NORMAL_PERMISSIONS = new Set<string>([
  'android.permission.VIBRATE',
  'com.smvmsoftware.ludoarena.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
]);

export const FORBIDDEN_PERMISSIONS = [
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.READ_CONTACTS',
  'android.permission.WRITE_CONTACTS',
  'android.permission.READ_SMS',
  'android.permission.SEND_SMS',
  'android.permission.READ_CALL_LOG',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.MANAGE_EXTERNAL_STORAGE',
  'com.google.android.gms.permission.AD_ID'
] as const;

export interface AndroidSecurityCheckInput {
  readonly appId: string;
  readonly minSdk: number;
  readonly targetSdk: number;
  readonly compileSdk: number;
  readonly usesCleartextTraffic: boolean;
  readonly serverUrl?: string;
  readonly androidScheme: string;
  readonly allowMixedContent: boolean;
  readonly webContentsDebuggingEnabledInRelease: boolean;
  readonly allowNavigationHosts: readonly string[];
  readonly requestedPermissions: readonly string[];
}

export interface AndroidSecurityValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

export function validateAndroidSecurityConfiguration(
  input: AndroidSecurityCheckInput
): AndroidSecurityValidationResult {
  const violations: string[] = [];

  if (input.appId !== EXPECTED_ANDROID_APP_ID) {
    violations.push(`Unexpected applicationId: ${input.appId}`);
  }
  if (input.minSdk < EXPECTED_MIN_SDK) {
    violations.push(`minSdk (${input.minSdk}) must be >= ${EXPECTED_MIN_SDK}`);
  }
  if (input.targetSdk < EXPECTED_TARGET_SDK || input.compileSdk < EXPECTED_TARGET_SDK) {
    violations.push(
      `targetSdk (${input.targetSdk}) and compileSdk (${input.compileSdk}) must be >= ${EXPECTED_TARGET_SDK}`
    );
  }
  if (input.usesCleartextTraffic) {
    violations.push('Cleartext HTTP traffic must be disabled in production');
  }
  if (input.serverUrl !== undefined && input.serverUrl.trim().length > 0) {
    violations.push(`Production Android app must not load remote server.url (${input.serverUrl})`);
  }
  if (input.androidScheme !== 'https') {
    violations.push(`androidScheme must be 'https' (got '${input.androidScheme}')`);
  }
  if (input.allowMixedContent) {
    violations.push('Mixed content must be disabled');
  }
  if (input.webContentsDebuggingEnabledInRelease) {
    violations.push('WebView debugging must be disabled in release builds');
  }
  for (const host of input.allowNavigationHosts) {
    if (host !== 'localhost') {
      violations.push(`Untrusted navigation host permitted in native bridge: ${host}`);
    }
  }
  for (const perm of input.requestedPermissions) {
    if ((FORBIDDEN_PERMISSIONS as readonly string[]).includes(perm)) {
      violations.push(`Forbidden dangerous/tracking permission requested: ${perm}`);
    } else if (!ALLOWED_NORMAL_PERMISSIONS.has(perm)) {
      violations.push(`Unapproved permission present in manifest: ${perm}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations
  };
}
