import { Injectable } from '@angular/core';
import { PlatformService } from '../platform.service';

export interface ServiceWorkerContainerLike {
  getRegistrations?: () => Promise<readonly { unregister(): Promise<boolean> }[]>;
}

/**
 * Native Android vs. Web PWA Service-Worker Isolation Service (`P06.9`).
 *
 * Ensures Angular's Service Worker (`ngsw-worker.js`) remains active on Web/PWA builds while
 * never registering or retaining stale app-shell caches inside the native Android APK WebView.
 */
@Injectable({ providedIn: 'root' })
export class PlatformPwaIsolationService {
  constructor(private readonly platform: PlatformService) {}

  shouldEnableServiceWorker(isDev: boolean): boolean {
    return !isDev && this.platform.shouldRegisterServiceWorker();
  }

  async enforceNativeServiceWorkerCleanup(
    swContainer: ServiceWorkerContainerLike | undefined = typeof navigator !== 'undefined'
      ? (navigator as { serviceWorker?: ServiceWorkerContainerLike }).serviceWorker
      : undefined
  ): Promise<number> {
    if (!this.platform.isAndroidNative()) {
      return 0;
    }
    if (!swContainer || typeof swContainer.getRegistrations !== 'function') {
      return 0;
    }
    try {
      const regs = await swContainer.getRegistrations();
      let unregistered = 0;
      for (const reg of regs) {
        const ok = await reg.unregister().catch(() => false);
        if (ok) unregistered++;
      }
      return unregistered;
    } catch {
      return 0;
    }
  }
}
