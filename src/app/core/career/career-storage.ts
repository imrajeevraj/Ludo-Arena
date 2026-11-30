import type { CareerEdition } from '../models/session.models';
import type { NativeKeyValueDriver } from '../platform/platform.models';

export interface CareerTransaction<T> {
  result: T;
  write?: string;
}

export interface CareerBackend {
  transact<T>(operation: (raw: string | null) => CareerTransaction<T>): Promise<T>;
}

export async function browserCareerBackend(edition: CareerEdition): Promise<CareerBackend> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ludo-arena-career-' + edition, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('career');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Another window is blocking local statistics.'));
    request.onsuccess = () => resolve(request.result);
  });
  return {
    transact<T>(operation: (raw: string | null) => CareerTransaction<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const tx = database.transaction('career', 'readwrite', { durability: 'strict' });
        const store = tx.objectStore('career');
        const request = store.get('ledger');
        let result: T;
        let failure: unknown;
        request.onsuccess = () => {
          try {
            const update = operation(request.result ?? null);
            result = update.result;
            if (update.write !== undefined) store.put(update.write, 'ledger');
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Statistics transaction aborted.'));
        tx.oncomplete = () => resolve(result);
      });
    }
  };
}

export function nativeCareerBackend(edition: CareerEdition, driver: NativeKeyValueDriver): CareerBackend {
  const key = 'ludo-arena-career-' + edition;
  let queue = Promise.resolve();
  return {
    transact<T>(operation: (raw: string | null) => CareerTransaction<T>): Promise<T> {
      const task = queue.then(async () => {
        const update = operation(await driver.getItem(key));
        if (update.write !== undefined) await driver.setItem(key, update.write);
        return update.result;
      });
      queue = task.then(() => undefined, () => undefined);
      return task;
    }
  };
}
