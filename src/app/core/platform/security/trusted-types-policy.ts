/**
 * Narrowly scoped Trusted Types policy for Angular Service Worker registration (`P08.04`).
 *
 * Security invariants:
 * - Never creates a `default` policy.
 * - Never implements `createHTML` or `createScript`.
 * - `createScriptURL` permits ONLY the exact local Service Worker entry `'ngsw-worker.js'`.
 */

export const SERVICE_WORKER_SCRIPT_PATH = 'ngsw-worker.js';
export const SERVICE_WORKER_TRUSTED_POLICY_NAME = 'ludo-arena#sw';

export interface TrustedTypesPolicyLike {
  createScriptURL(input: string): unknown;
}

export interface TrustedTypesFactoryLike {
  createPolicy(
    name: string,
    rules: {
      createScriptURL: (input: string) => string;
    }
  ): TrustedTypesPolicyLike;
}

let cachedSwPolicy: TrustedTypesPolicyLike | null = null;

export function validateServiceWorkerScriptUrl(input: string): string {
  if (input === SERVICE_WORKER_SCRIPT_PATH || input === `/${SERVICE_WORKER_SCRIPT_PATH}`) {
    return SERVICE_WORKER_SCRIPT_PATH;
  }
  throw new TypeError('Disallowed Service Worker script URL');
}

export function resolveServiceWorkerScriptUrl(
  factory: TrustedTypesFactoryLike | undefined = (
    globalThis as { trustedTypes?: TrustedTypesFactoryLike }
  ).trustedTypes
): string {
  if (!factory || typeof factory.createPolicy !== 'function') {
    return SERVICE_WORKER_SCRIPT_PATH;
  }
  if (!cachedSwPolicy) {
    cachedSwPolicy = factory.createPolicy(SERVICE_WORKER_TRUSTED_POLICY_NAME, {
      createScriptURL: validateServiceWorkerScriptUrl
    });
  }
  return cachedSwPolicy.createScriptURL(SERVICE_WORKER_SCRIPT_PATH) as string;
}

/**
 * Canonical Content Security Policy builder (`P08.03` & `P08.04`).
 * Tree-shaken out of the production runtime bundle unless imported by tests/verifiers.
 */
export function buildContentSecurityPolicy(
  environment: 'hosted-web' | 'installed-pwa' | 'android-webview-meta' | 'development'
): string {
  if (environment === 'development') {
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self' ws: wss:",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "media-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      "frame-src 'none'"
    ].join('; ');
  }

  const directives = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "style-src-elem 'self' 'unsafe-inline'",
    "style-src-attr 'none'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-src 'none'"
  ];

  // W3C CSP3 §3.2.1: `frame-ancestors` is enforced via HTTP response headers on Hosted Web & PWA,
  // and omitted from `<meta http-equiv="Content-Security-Policy">` where browsers ignore and warn on it.
  if (environment !== 'android-webview-meta') {
    directives.push("frame-ancestors 'none'");
  }

  directives.push(
    "require-trusted-types-for 'script'",
    "trusted-types angular angular#bundler ludo-arena#sw"
  );

  return directives.join('; ');
}
