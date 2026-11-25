import { Injectable } from '@angular/core';
import { GameEngine } from '../engine/game-engine';

@Injectable({ providedIn: 'root' })
export class GameEngineService extends GameEngine {
  constructor() {
    super();
  }
}
