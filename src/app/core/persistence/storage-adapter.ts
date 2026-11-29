import { InjectionToken, inject } from '@angular/core';
import { StorageAdapter } from '../models/storage.models';
import { PlatformService } from '../platform/platform.service';
import { NativeStorageAdapter } from '../platform/storage/native-storage.adapter';
import { BrowserStorageAdapter } from './browser-storage.adapter';

export {
  STORAGE_UNAVAILABLE_WARNING,
  type StorageAdapter,
  type StorageErrorCode,
  type StorageHealth,
  type StorageMode,
  type StorageOperationResult
} from '../models/storage.models';

/**
 * Angular DI token for the primary durable platform storage adapter (`P02.1` & `P06.3`).
 * Resolves to `NativeStorageAdapter` on `ANDROID_NATIVE` and `BrowserStorageAdapter` on `WEB` / `PWA`.
 */
export const PRIMARY_STORAGE_ADAPTER = new InjectionToken<StorageAdapter>(
  'PRIMARY_STORAGE_ADAPTER',
  {
    providedIn: 'root',
    factory: () => {
      const platform = inject(PlatformService);
      return platform.isAndroidNative()
        ? inject(NativeStorageAdapter)
        : inject(BrowserStorageAdapter);
    }
  }
);
