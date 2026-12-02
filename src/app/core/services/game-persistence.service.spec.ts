import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_STORED_MATCH_CHARACTERS } from '../persistence/bounded-json';
import { MemoryStorageAdapter } from '../persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';
import { GamePersistenceService } from './game-persistence.service';

describe('GamePersistenceService', () => {
  const persistence = new GamePersistenceService();

  beforeEach(() => {
    persistence.clear();
  });

  it('saves, restores, and clears a versioned state', () => {
    const state = { version:1, activePlayer:2, positions:[0,-1,18,57] };
    persistence.save(state);
    expect(persistence.load()).toEqual(state);
    persistence.clear();
    expect(persistence.load()).toBeNull();
  });

  it('reports malformed saved JSON instead of silently ignoring it', () => {
    localStorage.setItem('ludo-arena-save', '{invalid');
    expect(() => persistence.load()).toThrow('Saved game data is not valid JSON');
  });

  it('ignores an oversized storage record during inspection and discards it on explicit recovery', () => {
    const storage = new MemoryStorageAdapter(1, MAX_STORED_MATCH_CHARACTERS + 2);
    const service = new GamePersistenceService(new ResilientStorageAdapter(storage));
    expect(storage.setItem('ludo-arena-save', ' '.repeat(MAX_STORED_MATCH_CHARACTERS) + '{}').ok).toBe(true);
    expect(service.inspectStoredSnapshot()).toEqual({
      resumable: null, completedSnapshot: null, unsupportedVersion: null
    });
    expect(service.loadValidatedSession().status).toBe('CORRUPT_DISCARDED');
    expect(service.load()).toBeNull();
  });
});
