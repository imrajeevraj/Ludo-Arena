/**
 * Native Android Manifest, WebView & Permission Security Validator (`P06.11`, `P08.06`, `P08.07`).
 *
 * Enforces Ludo Arena's zero-telemetry, zero-dangerous-permission, local-only `https://localhost`
 * trust boundary across both Personal (`com.smvmsoftware.ludoarena`) and Commercial
 * (`com.smvmsoftware.ludoarena.commercial`) editions.
 */

export const EXPECTED_ANDROID_APP_ID = 'com.smvmsoftware.ludoarena';
export const EXPECTED_COMMERCIAL_ANDROID_APP_ID = 'com.smvmsoftware.ludoarena.commercial';
export const SUPPORTED_ANDROID_APP_IDS = new Set<string>([
  EXPECTED_ANDROID_APP_ID,
  EXPECTED_COMMERCIAL_ANDROID_APP_ID
]);

export const EXPECTED_MIN_SDK = 26;
export const EXPECTED_TARGET_SDK = 36;

export const ALLOWED_NORMAL_PERMISSIONS = new Set<string>([
  'android.permission.VIBRATE',
  'com.smvmsoftware.ludoarena.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
  'com.smvmsoftware.ludoarena.commercial.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
]);

export function allowedPermissionsForAppId(appId: string): ReadonlySet<string> {
  if (appId === EXPECTED_COMMERCIAL_ANDROID_APP_ID) {
    return new Set<string>([
      'android.permission.VIBRATE',
      'com.smvmsoftware.ludoarena.commercial.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
    ]);
  }
  return new Set<string>([
    'android.permission.VIBRATE',
    'com.smvmsoftware.ludoarena.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
  ]);
}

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
  readonly allowFileAccess?: boolean;
  readonly allowContentAccess?: boolean;
  readonly allowFileAccessFromFileURLs?: boolean;
  readonly allowUniversalAccessFromFileURLs?: boolean;
  readonly supportMultipleWindows?: boolean;
  readonly javaScriptCanOpenWindowsAutomatically?: boolean;
}

export interface AndroidSecurityValidationResult {
  readonly valid: boolean;
  readonly violations: readonly string[];
}

export function validateAndroidSecurityConfiguration(
  input: AndroidSecurityCheckInput
): AndroidSecurityValidationResult {
  const violations: string[] = [];

  if (!SUPPORTED_ANDROID_APP_IDS.has(input.appId)) {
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
  if (input.allowFileAccess) {
    violations.push('WebView allowFileAccess must be disabled');
  }
  if (input.allowContentAccess) {
    violations.push('WebView allowContentAccess must be disabled');
  }
  if (input.allowFileAccessFromFileURLs) {
    violations.push('WebView allowFileAccessFromFileURLs must be disabled');
  }
  if (input.allowUniversalAccessFromFileURLs) {
    violations.push('WebView allowUniversalAccessFromFileURLs must be disabled');
  }
  if (input.supportMultipleWindows || input.javaScriptCanOpenWindowsAutomatically) {
    violations.push('WebView popup/multi-window creation must be disabled');
  }

  for (const host of input.allowNavigationHosts) {
    if (host !== 'localhost') {
      violations.push(`Untrusted navigation host permitted in native bridge: ${host}`);
    }
  }

  const editionAllowedPerms = allowedPermissionsForAppId(input.appId);
  for (const perm of input.requestedPermissions) {
    if ((FORBIDDEN_PERMISSIONS as readonly string[]).includes(perm)) {
      violations.push(`Forbidden dangerous/tracking permission requested: ${perm}`);
    } else if (!editionAllowedPerms.has(perm)) {
      violations.push(`Unapproved permission present in manifest: ${perm}`);
    }
  }

  return {
    valid: violations.length === 0,
    violations
  };
}
