import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners
} from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { PlatformBootstrapService } from './core/platform/platform-bootstrap.service';
import { isNativeAndroidRuntime } from './core/platform/platform.service';
import { resolveServiceWorkerScriptUrl } from './core/platform/security/trusted-types-policy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => inject(PlatformBootstrapService).initializeApplication()),
    provideServiceWorker(resolveServiceWorkerScriptUrl(), {
      enabled: !isDevMode() && !isNativeAndroidRuntime(),
      registrationStrategy: 'registerWhenStable:30000'
    })
  ]
};
