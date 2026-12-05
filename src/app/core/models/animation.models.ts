import { PlayerColor } from './game.models';

export const PIP_PATTERNS: Readonly<Record<number, readonly number[]>> = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9]
};

export type AnimationLifecyclePhase =
  | 'IDLE'
  | 'ROLL_REQUESTED'
  | 'DICE_ROLLING'
  | 'DICE_SETTLED'
  | 'MOVES_AVAILABLE'
  | 'TOKEN_SELECTED'
  | 'TOKEN_MOVING'
  | 'MOVE_RESOLVED'
  | 'TURN_COMPLETED';

export type TokenVisualState =
  | 'HOME'
  | 'IDLE'
  | 'SELECTABLE'
  | 'SELECTED'
  | 'JUMPING'
  | 'LANDING'
  | 'STACKED'
  | 'CAPTURED'
  | 'ENTERING_HOME'
  | 'FINISHED';

export type DiceRollStage =
  | 'IDLE'
  | 'PRESSING'
  | 'LIFTING'
  | 'TUMBLING'
  | 'ALIGNING'
  | 'SETTLING';

export interface Dice3DRotation {
  x: number;
  y: number;
  z: number;
}

export interface DiceAnimationSnapshot {
  playerId: number | null;
  stage: DiceRollStage;
  targetValue: number;
  visibleValue: number;
  rotation: Dice3DRotation;
  scale: number;
  liftPx: number;
  shadowScale: number;
  shadowBlurPx: number;
  shadowOpacity: number;
}

export interface BoardBounds {
  width: number;
  height: number;
}

export interface CellCenter {
  row: number;
  col: number;
  xPercent: number;
  yPercent: number;
  xPx: number;
  yPx: number;
  cellSizePx: number;
}

export type TokenHopPhase =
  | 'ANTICIPATING'
  | 'TAKEOFF'
  | 'MIDAIR'
  | 'LANDING'
  | 'SETTLING'
  | 'RELEASING';

export interface ActiveTokenMotion {
  playerId: number;
  tokenIndex: number;
  color: PlayerColor;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  displayRow: number;
  displayCol: number;
  /** Vertical elevation in cell-size units (negative = lifted upward) */
  liftCells: number;
  scaleX: number;
  scaleY: number;
  shadowScale: number;
  shadowOpacity: number;
  phase: TokenHopPhase;
  stepIndex: number;
  totalSteps: number;
  isHomeRelease: boolean;
  isEnteringHomeLane: boolean;
}

export interface CapturedTokenMotion {
  key: string;
  playerId: number;
  tokenIndex: number;
  color: PlayerColor;
  displayRow: number;
  displayCol: number;
  liftCells: number;
  scale: number;
  rotationDeg: number;
  phase: 'REACTING' | 'RETURNING';
}

export interface TrailEffect {
  id: number;
  row: number;
  col: number;
  color: PlayerColor;
  createdAt: number;
}

export interface LandingPulseEffect {
  id: number;
  row: number;
  col: number;
  color: PlayerColor;
  kind: 'step' | 'final' | 'release' | 'safe-star' | 'home-entry' | 'finish';
}

export interface CaptureBurstEffect {
  id: number;
  row: number;
  col: number;
  attackerColor: PlayerColor;
  victimColor: PlayerColor;
}

export interface UnderGlowEffect {
  row: number;
  col: number;
  color: PlayerColor;
  intensity: number;
}

export interface HomeCompletionEffect {
  id: number;
  row: number;
  col: number;
  color: PlayerColor;
  playerId: number;
  tokenIndex: number;
  finishedCount: number;
  durationMs: number;
}
