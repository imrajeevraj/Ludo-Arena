import { InjectionToken, inject } from '@angular/core';
import { StorageAdapter } from '../models/storage.models';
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
 * Angular DI token for the primary durable platform storage adapter (P02.1 §1 & P02.8 §6).
 * Defaults to `BrowserStorageAdapter` on Web/PWA and can be overridden with a native
 * Capacitor/Android storage adapter in Phase 06 without changing engine or session code.
 */
export const PRIMARY_STORAGE_ADAPTER = new InjectionToken<StorageAdapter>(
  'PRIMARY_STORAGE_ADAPTER',
  {
    providedIn: 'root',
    factory: () => inject(BrowserStorageAdapter)
  }
);
