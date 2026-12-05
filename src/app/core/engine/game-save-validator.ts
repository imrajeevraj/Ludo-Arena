import { PersistedGameV1 } from '../models/persistence.models';
import {
  SaveValidationResult,
  validatePersistedGameV1
} from '../persistence/game-save-validator';

export type PersistedPhase = 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN' | 'GAME_OVER';
export type PersistedGame = PersistedGameV1;
export type { SaveValidationResult };

/**
 * Preserves Phase 01 import compatibility for `validatePersistedGame` while delegating to the
 * unified Phase 02 persistence validator (`src/app/core/persistence/game-save-validator.ts`).
 */
export function validatePersistedGame(value: unknown): SaveValidationResult<PersistedGame> {
  return validatePersistedGameV1(value);
}
