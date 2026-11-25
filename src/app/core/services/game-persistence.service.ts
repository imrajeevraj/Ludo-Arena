import { Injectable } from '@angular/core';

const STORAGE_KEY = 'ludo-arena-save';

@Injectable({ providedIn: 'root' })
export class GamePersistenceService {
  load(): unknown | null {
    const serialized = localStorage.getItem(STORAGE_KEY);
    if (serialized === null) return null;
    try {
      return JSON.parse(serialized) as unknown;
    } catch (error) {
      throw new Error('Saved game data is not valid JSON', { cause: error });
    }
  }

  save(state: unknown): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  clear(): void {
    localStorage.removeItem(STORAGE_KEY);
  }
}
