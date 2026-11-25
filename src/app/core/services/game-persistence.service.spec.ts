import { beforeEach, describe, expect, it } from 'vitest';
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
});
