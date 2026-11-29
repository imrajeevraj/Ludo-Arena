var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i = decorators.length - 1, decorator; i >= 0; i--)
    if (decorator = decorators[i])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};
var __decorateParam = (index, decorator) => (target, key) => decorator(target, key, index);

// src/app/core/models/game.models.ts
var VALID_PLAYER_COLORS, VALID_DICE_FACES;
var init_game_models = __esm({
  "src/app/core/models/game.models.ts"() {
    "use strict";
    VALID_PLAYER_COLORS = ["red", "green", "yellow", "blue"];
    VALID_DICE_FACES = [1, 2, 3, 4, 5, 6];
  }
});

// src/app/core/engine/ring-buffer.ts
var MAX_DICE_HISTORY, MAX_TURN_HISTORY, BoundedRingBuffer;
var init_ring_buffer = __esm({
  "src/app/core/engine/ring-buffer.ts"() {
    "use strict";
    MAX_DICE_HISTORY = 250;
    MAX_TURN_HISTORY = 250;
    BoundedRingBuffer = class {
      constructor(capacity) {
        this.capacity = capacity;
        if (!Number.isInteger(capacity) || capacity <= 0) {
          throw new RangeError("BoundedRingBuffer capacity must be a positive integer");
        }
        this.buffer = new Array(capacity);
      }
      capacity;
      buffer;
      head = 0;
      count = 0;
      cachedSnapshot = [];
      get length() {
        return this.count;
      }
      push(item) {
        if (this.count < this.capacity) {
          const writeIdx = (this.head + this.count) % this.capacity;
          this.buffer[writeIdx] = item;
          this.count++;
        } else {
          this.buffer[this.head] = item;
          this.head = (this.head + 1) % this.capacity;
        }
        this.cachedSnapshot = null;
      }
      clear() {
        if (this.count === 0) return;
        this.buffer.fill(void 0);
        this.head = 0;
        this.count = 0;
        this.cachedSnapshot = [];
      }
      replaceAll(items) {
        this.buffer.fill(void 0);
        this.head = 0;
        this.count = 0;
        if (!Array.isArray(items) || items.length === 0) {
          this.cachedSnapshot = [];
          return;
        }
        const startIdx = Math.max(0, items.length - this.capacity);
        for (let i = startIdx; i < items.length; i++) {
          this.buffer[this.count++] = items[i];
        }
        this.cachedSnapshot = null;
      }
      toArray() {
        if (this.cachedSnapshot !== null) {
          return this.cachedSnapshot;
        }
        const out = new Array(this.count);
        for (let i = 0; i < this.count; i++) {
          out[i] = this.buffer[(this.head + i) % this.capacity];
        }
        this.cachedSnapshot = out;
        return out;
      }
    };
  }
});

// src/app/core/engine/game-engine.ts
function isValidDiceValue(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6;
}
function isValidTokenPosition(position) {
  return typeof position === "number" && Number.isInteger(position) && position >= -1 && position <= 57;
}
function isValidTokenIndex(index) {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index <= 3;
}
var COMMON_PATH, START_OFFSETS, SAFE_SQUARES, COLOR_SET, HOME_PATHS, GameEngine;
var init_game_engine = __esm({
  "src/app/core/engine/game-engine.ts"() {
    "use strict";
    init_game_models();
    init_ring_buffer();
    COMMON_PATH = [
      [6, 1],
      [6, 2],
      [6, 3],
      [6, 4],
      [6, 5],
      [5, 6],
      [4, 6],
      [3, 6],
      [2, 6],
      [1, 6],
      [0, 6],
      [0, 7],
      [0, 8],
      [1, 8],
      [2, 8],
      [3, 8],
      [4, 8],
      [5, 8],
      [6, 9],
      [6, 10],
      [6, 11],
      [6, 12],
      [6, 13],
      [6, 14],
      [7, 14],
      [8, 14],
      [8, 13],
      [8, 12],
      [8, 11],
      [8, 10],
      [8, 9],
      [9, 8],
      [10, 8],
      [11, 8],
      [12, 8],
      [13, 8],
      [14, 8],
      [14, 7],
      [14, 6],
      [13, 6],
      [12, 6],
      [11, 6],
      [10, 6],
      [9, 6],
      [8, 5],
      [8, 4],
      [8, 3],
      [8, 2],
      [8, 1],
      [8, 0],
      [7, 0],
      [6, 0]
    ];
    START_OFFSETS = { red: 0, green: 13, yellow: 26, blue: 39 };
    SAFE_SQUARES = /* @__PURE__ */ new Set(["6,1", "2,6", "1,8", "6,12", "8,13", "12,8", "13,6", "8,2"]);
    COLOR_SET = new Set(VALID_PLAYER_COLORS);
    HOME_PATHS = {
      red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
      green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
      yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
      blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
    };
    GameEngine = class {
      constructor(maxConsecutiveSixes = 3, extraTurnOnCapture = true) {
        this.maxConsecutiveSixes = maxConsecutiveSixes;
        this.extraTurnOnCapture = extraTurnOnCapture;
      }
      maxConsecutiveSixes;
      extraTurnOnCapture;
      players = [];
      currentPlayerIndex = 0;
      dice = null;
      historyBuffer = new BoundedRingBuffer(MAX_TURN_HISTORY);
      phase = "WAITING_FOR_ROLL";
      consecutiveSixes = 0;
      ranking = [];
      stats = {
        totalRolls: 0,
        totalMoves: 0,
        totalCaptures: 0,
        totalSixes: 0
      };
      get history() {
        return this.historyBuffer.toArray();
      }
      set history(entries) {
        this.historyBuffer.replaceAll(Array.isArray(entries) ? entries : []);
      }
      resetHistory() {
        this.historyBuffer.clear();
      }
      /**
       * Atomically validates player configuration before mutating any session state (P01.1 / REC-023).
       */
      start(players) {
        if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
          throw new RangeError("Ludo requires between 2 and 4 players");
        }
        const seenIds = /* @__PURE__ */ new Set();
        const seenColors = /* @__PURE__ */ new Set();
        const validatedPlayers = [];
        for (const player of players) {
          if (!player || typeof player !== "object") {
            throw new TypeError("Invalid player entry");
          }
          if (typeof player.id !== "number" || !Number.isInteger(player.id) || player.id <= 0) {
            throw new RangeError("Each player must have a positive integer ID");
          }
          if (seenIds.has(player.id)) {
            throw new Error(`Duplicate player ID: ${player.id}`);
          }
          if (!COLOR_SET.has(player.color)) {
            throw new RangeError(`Invalid player color: ${String(player.color)}`);
          }
          if (seenColors.has(player.color)) {
            throw new Error(`Duplicate player color: ${player.color}`);
          }
          if (player.type !== "human" && player.type !== "computer") {
            throw new RangeError(`Invalid player type: ${String(player.type)}`);
          }
          const trimmedName = typeof player.name === "string" ? player.name.trim() : "";
          if (!trimmedName || trimmedName.length > 40) {
            throw new RangeError("Each player name must be between 1 and 40 non-whitespace characters");
          }
          seenIds.add(player.id);
          seenColors.add(player.color);
          validatedPlayers.push({
            ...player,
            name: trimmedName,
            tokens: [-1, -1, -1, -1],
            finished: 0,
            captured: 0
          });
        }
        this.players = validatedPlayers;
        this.currentPlayerIndex = 0;
        this.dice = null;
        this.historyBuffer.clear();
        this.ranking = [];
        this.consecutiveSixes = 0;
        this.stats = {
          totalRolls: 0,
          totalMoves: 0,
          totalCaptures: 0,
          totalSixes: 0
        };
        this.phase = "WAITING_FOR_ROLL";
      }
      get currentPlayer() {
        return this.players[this.currentPlayerIndex];
      }
      isValidDice(value) {
        return isValidDiceValue(value);
      }
      /**
       * Checks whether rolling `dice` triggers the configured consecutive-sixes turn limit (P01.2 / REC-015 / REC-024a).
       */
      wouldExceedConsecutiveSixes(dice) {
        if (!isValidDiceValue(dice)) return false;
        return dice === 6 && this.maxConsecutiveSixes > 0 && this.consecutiveSixes >= this.maxConsecutiveSixes - 1;
      }
      getCoordinate(color, position) {
        if (!COLOR_SET.has(color) || !isValidTokenPosition(position) || position < 0) return null;
        if (position >= 52) {
          const homeOffset = position - 52;
          return HOME_PATHS[color][homeOffset] ?? null;
        }
        return COMMON_PATH[(START_OFFSETS[color] + position) % 52] ?? null;
      }
      getStepPositions(fromPosition, dice) {
        if (!isValidDiceValue(dice) || !isValidTokenPosition(fromPosition) || fromPosition === 57) {
          return [];
        }
        if (fromPosition < 0) {
          return dice === 6 ? [0] : [];
        }
        if (fromPosition + dice > 57) return [];
        const steps = [];
        for (let step = 1; step <= dice; step++) {
          steps.push(fromPosition + step);
        }
        return steps;
      }
      getStepCoordinates(color, fromPosition, dice) {
        return this.getStepPositions(fromPosition, dice).map((pos) => this.getCoordinate(color, pos)).filter((coord) => coord !== null);
      }
      previewCaptures(tokenIndex, dice = this.dice ?? Number.NaN, player = this.currentPlayer) {
        if (!isValidTokenIndex(tokenIndex) || !isValidDiceValue(dice) || !player) return [];
        if (!this.legalMoves(dice, player).includes(tokenIndex)) return [];
        const old = player.tokens[tokenIndex];
        const next = old < 0 ? 0 : old + dice;
        if (next >= 52) return [];
        const coord = this.getCoordinate(player.color, next);
        if (!coord) return [];
        const [row, col] = coord;
        if (SAFE_SQUARES.has(`${row},${col}`)) return [];
        const captured = [];
        for (const opponent of this.players) {
          if (opponent.id === player.id) continue;
          for (let i = 0; i < opponent.tokens.length; i++) {
            const oppPos = opponent.tokens[i];
            if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
            const oppCell = this.getCoordinate(opponent.color, oppPos);
            if (oppCell && oppCell[0] === row && oppCell[1] === col) {
              captured.push({
                playerId: opponent.id,
                tokenIndex: i,
                color: opponent.color,
                position: oppPos,
                coordinate: [row, col]
              });
            }
          }
        }
        return captured;
      }
      legalMoves(dice = this.dice ?? Number.NaN, player = this.currentPlayer) {
        if (!isValidDiceValue(dice) || !player || !Array.isArray(player.tokens) || player.tokens.length !== 4) {
          return [];
        }
        if (player.finished >= 4 || this.ranking.includes(player.id)) {
          return [];
        }
        const legal = [];
        for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
          const position = player.tokens[tokenIndex];
          if (!isValidTokenPosition(position) || position === 57) continue;
          if (position < 0) {
            if (dice === 6) legal.push(tokenIndex);
          } else if (position + dice <= 57) {
            legal.push(tokenIndex);
          }
        }
        return legal;
      }
      /**
       * Evaluates an authoritative dice roll from WAITING_FOR_ROLL or ROLLING, enforcing
       * finished-player guards, consecutive-sixes forfeiture, and no-legal-move resolution (P01.2).
       */
      evaluateRoll(dice) {
        if (this.phase !== "WAITING_FOR_ROLL" && this.phase !== "ROLLING") {
          throw new Error(`Cannot evaluate roll in phase ${this.phase}`);
        }
        if (!isValidDiceValue(dice)) {
          throw new RangeError("Dice roll must be an integer between 1 and 6");
        }
        const player = this.currentPlayer;
        if (!player || player.finished >= 4 || this.ranking.includes(player.id)) {
          this.nextTurn();
          return "NO_LEGAL_MOVES";
        }
        this.dice = dice;
        if (this.wouldExceedConsecutiveSixes(dice)) {
          this.phase = "RESOLVING_TURN";
          this.resolveTurn(dice, 0, false);
          return "CONSECUTIVE_SIXES_FORFEIT";
        }
        const moves = this.legalMoves(dice, player);
        if (moves.length === 0) {
          this.phase = "RESOLVING_TURN";
          this.resolveTurn(dice, 0, false);
          return "NO_LEGAL_MOVES";
        }
        this.phase = "SELECTING_TOKEN";
        return "SELECTING_TOKEN";
      }
      /**
       * Atomically validates and executes a token move using the authoritative stored dice value (P01.1 / REC-002).
       */
      move(tokenIndex, dice = this.dice) {
        if (this.phase !== "SELECTING_TOKEN") {
          throw new Error("A token cannot be moved now");
        }
        if (!isValidDiceValue(this.dice)) {
          throw new RangeError("No valid authoritative dice roll is active");
        }
        if (!isValidDiceValue(dice) || dice !== this.dice) {
          throw new RangeError("Requested move dice does not match the authoritative dice roll");
        }
        if (!isValidTokenIndex(tokenIndex)) {
          throw new RangeError("Token index must be an integer between 0 and 3");
        }
        const player = this.currentPlayer;
        if (!player || player.finished >= 4 || this.ranking.includes(player.id)) {
          throw new Error("Current player is not eligible to move");
        }
        if (!this.legalMoves(dice, player).includes(tokenIndex)) {
          throw new Error("Illegal move");
        }
        const old = player.tokens[tokenIndex];
        const next = old < 0 ? 0 : old + dice;
        const destinationCoord = this.getCoordinate(player.color, next);
        if (!destinationCoord) {
          throw new Error("Invalid destination coordinate");
        }
        player.tokens[tokenIndex] = next;
        player.finished = player.tokens.filter((pos) => pos === 57).length;
        let captures = 0;
        if (next < 52) {
          const [row, col] = destinationCoord;
          if (!SAFE_SQUARES.has(`${row},${col}`)) {
            for (const opponent of this.players) {
              if (opponent.id === player.id) continue;
              for (let i = 0; i < opponent.tokens.length; i++) {
                const oppPos = opponent.tokens[i];
                if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
                const opponentCell = this.getCoordinate(opponent.color, oppPos);
                if (opponentCell && opponentCell[0] === row && opponentCell[1] === col) {
                  opponent.tokens[i] = -1;
                  captures++;
                }
              }
            }
            player.captured += captures;
          }
        }
        this.historyBuffer.push({ playerId: player.id, dice, captures, timestamp: Date.now() });
        this.stats.totalMoves = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalMoves + 1);
        this.stats.totalCaptures = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalCaptures + captures);
        if (player.finished === 4 && !this.ranking.includes(player.id)) {
          this.ranking.push(player.id);
        }
        this.phase = "RESOLVING_TURN";
        return { captures, finished: next === 57 };
      }
      /**
       * Resolves turn precedence deterministically (P01.2 / REC-005 / REC-015 / REC-024a):
       * 1. Validate dice & current state
       * 2. Reconcile player completion & rankings
       * 3. Check match completion -> immediate GAME_OVER
       * 4. Isolate finished current player (never grant bonus turn)
       * 5. Apply consecutive-sixes limit (>= maxConsecutiveSixes)
       * 6. Evaluate eligible bonus turn (rolling 6 or capture)
       * 7. Advance to next eligible player
       */
      resolveTurn(dice, captures, _reachedHome) {
        if (this.phase === "GAME_OVER") {
          this.dice = null;
          return;
        }
        if (!isValidDiceValue(dice)) {
          throw new RangeError("Cannot resolve turn with an invalid dice value");
        }
        if (!Number.isInteger(captures) || captures < 0) {
          throw new RangeError("Captures count must be a non-negative integer");
        }
        this.stats.totalRolls = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalRolls + 1);
        if (dice === 6) {
          this.stats.totalSixes = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalSixes + 1);
        }
        const player = this.currentPlayer;
        if (player) {
          player.finished = player.tokens.filter((pos) => pos === 57).length;
          if (player.finished === 4 && !this.ranking.includes(player.id)) {
            this.ranking.push(player.id);
          }
        }
        if (this.isMatchComplete() || !player || player.finished >= 4 || this.ranking.includes(player.id)) {
          this.consecutiveSixes = 0;
          this.nextTurn();
          return;
        }
        if (dice === 6) {
          this.consecutiveSixes = Math.min(Number.MAX_SAFE_INTEGER, this.consecutiveSixes + 1);
        } else {
          this.consecutiveSixes = 0;
        }
        if (this.maxConsecutiveSixes > 0 && this.consecutiveSixes >= this.maxConsecutiveSixes) {
          this.consecutiveSixes = 0;
          this.nextTurn();
          return;
        }
        const extra = dice === 6 || this.extraTurnOnCapture && captures > 0;
        if (extra) {
          this.phase = "WAITING_FOR_ROLL";
          this.dice = null;
          return;
        }
        this.nextTurn();
      }
      /**
       * Bounded next-player traversal (P01.1 / REC-007): inspects at most `players.length` candidates.
       */
      nextTurn() {
        const count = this.players.length;
        if (count < 2) {
          throw new Error("Cannot advance turn without at least 2 players");
        }
        const validIds = new Set(this.players.map((p) => p.id));
        const dedupedRanking = [];
        for (const id of this.ranking) {
          if (validIds.has(id) && !dedupedRanking.includes(id)) {
            dedupedRanking.push(id);
          }
        }
        for (const p of this.players) {
          p.finished = p.tokens.filter((pos) => pos === 57).length;
          if (p.finished === 4 && !dedupedRanking.includes(p.id)) {
            dedupedRanking.push(p.id);
          }
        }
        this.ranking = dedupedRanking;
        if (this.isMatchComplete()) {
          this.finalizeGameOver();
          return;
        }
        const baseIndex = Number.isInteger(this.currentPlayerIndex) && this.currentPlayerIndex >= 0 && this.currentPlayerIndex < count ? this.currentPlayerIndex : 0;
        let nextIndex = -1;
        for (let offset = 1; offset <= count; offset++) {
          const candidateIdx = (baseIndex + offset) % count;
          const candidate = this.players[candidateIdx];
          if (candidate && candidate.finished < 4 && !this.ranking.includes(candidate.id)) {
            nextIndex = candidateIdx;
            break;
          }
        }
        if (nextIndex === -1) {
          this.finalizeGameOver();
          return;
        }
        this.currentPlayerIndex = nextIndex;
        this.consecutiveSixes = 0;
        this.phase = "WAITING_FOR_ROLL";
        this.dice = null;
      }
      rollNoMove(dice) {
        if (!isValidDiceValue(dice)) {
          throw new RangeError("Dice roll must be an integer between 1 and 6");
        }
        this.dice = dice;
        if (this.legalMoves(dice).length === 0) {
          this.resolveTurn(dice, 0, false);
        }
      }
      isMatchComplete() {
        if (this.players.length < 2) return false;
        if (this.ranking.length >= this.players.length - 1) return true;
        const activeEligible = this.players.filter((p) => p.finished < 4 && !this.ranking.includes(p.id));
        return activeEligible.length <= 1;
      }
      finalizeGameOver() {
        for (const p of this.players) {
          if (!this.ranking.includes(p.id)) {
            this.ranking.push(p.id);
          }
        }
        this.consecutiveSixes = 0;
        this.dice = null;
        this.phase = "GAME_OVER";
      }
    };
  }
});

// stub:angular-core-stub
function signal(initial) {
  let current = initial;
  const fn = () => current;
  fn.set = (next) => {
    current = next;
  };
  fn.update = (updater) => {
    current = updater(current);
  };
  fn.asReadonly = () => fn;
  return fn;
}
var Injectable, Optional;
var init_angular_core_stub = __esm({
  "stub:angular-core-stub"() {
    Injectable = () => (target) => target;
    Optional = () => () => {
    };
  }
});

// src/app/core/services/dice.service.ts
function isValidCustomSixPercent(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 99;
}
var VALID_COLORS, PROBABILITY_TOLERANCE, DiceProbabilityService;
var init_dice_service = __esm({
  "src/app/core/services/dice.service.ts"() {
    "use strict";
    init_angular_core_stub();
    init_ring_buffer();
    init_game_models();
    VALID_COLORS = new Set(VALID_PLAYER_COLORS);
    PROBABILITY_TOLERANCE = 1e-9;
    DiceProbabilityService = class {
      locked = false;
      randomSource = null;
      presets = {
        fair: {
          name: "fair",
          advantage: false,
          blueGreen: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
          redYellow: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
          smartBoost: 0
        },
        mild: {
          name: "mild",
          advantage: true,
          blueGreen: { 1: 0.15, 2: 0.15, 3: 0.15, 4: 0.15, 5: 0.15, 6: 0.25 },
          redYellow: { 1: 0.18, 2: 0.18, 3: 0.18, 4: 0.18, 5: 0.18, 6: 0.1 },
          smartBoost: 0
        },
        strong: {
          name: "strong",
          advantage: true,
          blueGreen: { 1: 0.13, 2: 0.13, 3: 0.13, 4: 0.13, 5: 0.13, 6: 0.35 },
          redYellow: { 1: 0.184, 2: 0.184, 3: 0.184, 4: 0.184, 5: 0.184, 6: 0.08 },
          smartBoost: 0
        }
      };
      config = this.cloneConfig(this.presets.strong);
      historyBuffer = new BoundedRingBuffer(MAX_DICE_HISTORY);
      totalRolls = 0;
      get history() {
        return this.historyBuffer.toArray();
      }
      set history(entries) {
        this.historyBuffer.replaceAll(Array.isArray(entries) ? entries : []);
      }
      resetHistory() {
        this.historyBuffer.clear();
        this.totalRolls = 0;
      }
      setPreset(name) {
        if (!Object.prototype.hasOwnProperty.call(this.presets, name)) {
          throw new RangeError(`Unknown dice preset: ${String(name)}`);
        }
        this.config = this.cloneConfig(this.presets[name]);
      }
      setCustom(blueGreen, redYellow, smartBoost = 0) {
        if (typeof smartBoost !== "number" || !Number.isFinite(smartBoost) || smartBoost < 0 || smartBoost > 1) {
          throw new RangeError("smartBoost must be a finite number between 0 and 1");
        }
        const normalizedBlueGreen = this.normalize(blueGreen);
        const normalizedRedYellow = this.normalize(redYellow);
        this.config = {
          name: "custom",
          advantage: true,
          blueGreen: normalizedBlueGreen,
          redYellow: normalizedRedYellow,
          smartBoost
        };
      }
      setCustomSixPercentages(blueGreenSixPct, redYellowSixPct, smartBoost = 0) {
        if (!isValidCustomSixPercent(blueGreenSixPct) || !isValidCustomSixPercent(redYellowSixPct)) {
          throw new RangeError("Custom six probabilities must be finite numbers between 1 and 99");
        }
        const blueSix = blueGreenSixPct / 100;
        const redSix = redYellowSixPct / 100;
        const blueOther = (1 - blueSix) / 5;
        const redOther = (1 - redSix) / 5;
        this.setCustom(
          { 1: blueOther, 2: blueOther, 3: blueOther, 4: blueOther, 5: blueOther, 6: blueSix },
          { 1: redOther, 2: redOther, 3: redOther, 4: redOther, 5: redOther, 6: redSix },
          smartBoost
        );
      }
      setRandomSource(source) {
        this.randomSource = source;
      }
      releaseLock() {
        this.locked = false;
      }
      roll(color, strategicBonus) {
        if (!VALID_COLORS.has(color)) {
          throw new RangeError(`Invalid player color: ${String(color)}`);
        }
        if (this.locked) throw new Error("Dice is already rolling");
        this.locked = true;
        try {
          let probabilities;
          if (!this.config.advantage || this.config.name === "fair") {
            probabilities = this.presets.fair.blueGreen;
          } else {
            const advantages = color === "blue" || color === "green";
            probabilities = advantages ? this.config.blueGreen : this.config.redYellow;
            if (strategicBonus?.length) {
              if (strategicBonus.some((value) => !Number.isInteger(value) || value < 1 || value > 6)) {
                throw new RangeError("Strategic dice outcomes must be between 1 and 6");
              }
              if (this.config.smartBoost > 0) {
                const boosted = { ...probabilities };
                for (const value of strategicBonus) {
                  boosted[value] = Math.max(
                    Number.EPSILON,
                    (boosted[value] ?? 0) + (advantages ? this.config.smartBoost : -this.config.smartBoost * 0.25)
                  );
                }
                probabilities = this.normalize(boosted);
              }
            }
          }
          const source = this.randomSource?.() ?? (typeof crypto !== "undefined" && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 : Math.random());
          if (!Number.isFinite(source) || source < 0 || source >= 1) {
            throw new RangeError("Random source must return a value in [0, 1)");
          }
          let cumulative = 0;
          let result = 6;
          for (let value = 1; value <= 6; value++) {
            cumulative += probabilities[value];
            if (source < cumulative) {
              result = value;
              break;
            }
          }
          this.historyBuffer.push(result);
          this.totalRolls = Math.min(Number.MAX_SAFE_INTEGER, this.totalRolls + 1);
          return result;
        } finally {
          this.locked = false;
        }
      }
      isLocked() {
        return this.locked;
      }
      cloneConfig(preset) {
        return {
          ...preset,
          blueGreen: { ...preset.blueGreen },
          redYellow: { ...preset.redYellow }
        };
      }
      normalize(values) {
        if (!values || typeof values !== "object") {
          throw new TypeError("Dice probability map is required");
        }
        const weights = [1, 2, 3, 4, 5, 6].map((value) => values[value]);
        if (weights.some((weight) => typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0)) {
          throw new RangeError("Each dice probability must be a positive finite number");
        }
        const sum = weights.reduce((total, weight) => total + weight, 0);
        if (!Number.isFinite(sum) || sum <= 0) {
          throw new RangeError("Dice probabilities must have a positive total");
        }
        const normalized = Object.fromEntries(weights.map((weight, index) => [index + 1, weight / sum]));
        const normalizedTotal = [1, 2, 3, 4, 5, 6].reduce((acc, face) => acc + normalized[face], 0);
        if (Math.abs(normalizedTotal - 1) > PROBABILITY_TOLERANCE) {
          throw new RangeError("Normalized dice probabilities must sum to 1");
        }
        return normalized;
      }
    };
    DiceProbabilityService = __decorateClass([
      Injectable({ providedIn: "root" })
    ], DiceProbabilityService);
  }
});

// src/app/core/persistence/game-save-validator.ts
function hasDangerousPrototypeKeys(value, maxDepth = 12) {
  if (maxDepth < 0) return true;
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && typeof item === "object" && hasDangerousPrototypeKeys(item, maxDepth - 1)) {
        return true;
      }
    }
    return false;
  }
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    const child = value[key];
    if (child && typeof child === "object" && hasDangerousPrototypeKeys(child, maxDepth - 1)) {
      return true;
    }
  }
  return false;
}
function validatePlayersAndCrossFieldInvariants(rawPlayers, rawCurrentPlayerIndex, rawPhase, rawRanking, rawDice, rawConsecutiveSixes) {
  if (!Array.isArray(rawPlayers) || rawPlayers.length < 2 || rawPlayers.length > 4) {
    return { valid: false, reason: "INVALID_PLAYER_COUNT" };
  }
  const playerIds = /* @__PURE__ */ new Set();
  const playerColors = /* @__PURE__ */ new Set();
  const playersById = /* @__PURE__ */ new Map();
  const sanitizedPlayers = [];
  for (const player of rawPlayers) {
    if (!player || typeof player !== "object" || Array.isArray(player)) {
      return { valid: false, reason: "INVALID_PLAYER_OBJECT" };
    }
    const p = player;
    if (typeof p.id !== "number" || !Number.isSafeInteger(p.id) || p.id <= 0) {
      return { valid: false, reason: "INVALID_PLAYER_ID" };
    }
    if (playerIds.has(p.id)) {
      return { valid: false, reason: "DUPLICATE_PLAYER_ID" };
    }
    if (typeof p.name !== "string" || p.name.trim().length < 1 || p.name.trim().length > 40) {
      return { valid: false, reason: "INVALID_PLAYER_NAME" };
    }
    if (p.type !== "human" && p.type !== "computer") {
      return { valid: false, reason: "INVALID_PLAYER_TYPE" };
    }
    if (typeof p.color !== "string" || !COLOR_SET2.has(p.color)) {
      return { valid: false, reason: "INVALID_PLAYER_COLOR" };
    }
    if (playerColors.has(p.color)) {
      return { valid: false, reason: "DUPLICATE_PLAYER_COLOR" };
    }
    if (!Array.isArray(p.tokens) || p.tokens.length !== 4 || p.tokens.some((position) => !isValidTokenPosition(position))) {
      return { valid: false, reason: "INVALID_PLAYER_TOKENS" };
    }
    if (typeof p.finished !== "number" || !Number.isInteger(p.finished) || p.finished < 0 || p.finished > 4) {
      return { valid: false, reason: "INVALID_FINISHED_COUNTER" };
    }
    const tokensAtFinish = p.tokens.filter((pos) => pos === 57).length;
    if (p.finished !== tokensAtFinish) {
      return { valid: false, reason: "FINISHED_COUNT_MISMATCH" };
    }
    if (p.captured !== void 0 && (typeof p.captured !== "number" || !Number.isSafeInteger(p.captured) || p.captured < 0)) {
      return { valid: false, reason: "INVALID_CAPTURED_COUNTER" };
    }
    const cleanPlayer = {
      id: p.id,
      name: p.name.trim(),
      color: p.color,
      type: p.type,
      tokens: [p.tokens[0], p.tokens[1], p.tokens[2], p.tokens[3]],
      finished: p.finished,
      captured: p.captured ?? 0
    };
    playerIds.add(cleanPlayer.id);
    playerColors.add(cleanPlayer.color);
    playersById.set(cleanPlayer.id, cleanPlayer);
    sanitizedPlayers.push(cleanPlayer);
  }
  if (typeof rawCurrentPlayerIndex !== "number" || !Number.isInteger(rawCurrentPlayerIndex) || rawCurrentPlayerIndex < 0 || rawCurrentPlayerIndex >= sanitizedPlayers.length) {
    return { valid: false, reason: "CURRENT_PLAYER_INDEX_OUT_OF_BOUNDS" };
  }
  if (typeof rawPhase !== "string" || !PERSISTED_PHASES.has(rawPhase)) {
    return { valid: false, reason: "INVALID_PHASE" };
  }
  const phase = rawPhase;
  const rankingInput = rawRanking ?? [];
  if (!Array.isArray(rankingInput)) {
    return { valid: false, reason: "INVALID_RANKING_TYPE" };
  }
  if (new Set(rankingInput).size !== rankingInput.length) {
    return { valid: false, reason: "DUPLICATE_RANKING_IDS" };
  }
  if (rankingInput.some((id) => typeof id !== "number" || !playerIds.has(id))) {
    return { valid: false, reason: "UNKNOWN_RANKING_ID" };
  }
  const ranking = rankingInput.slice();
  const finishedPlayers = sanitizedPlayers.filter((p) => p.finished === 4);
  const playerCount = sanitizedPlayers.length;
  if (phase === "GAME_OVER") {
    if (finishedPlayers.length < playerCount - 1) {
      return { valid: false, reason: "GAME_OVER_INSUFFICIENT_FINISHED_PLAYERS" };
    }
    if (ranking.length < playerCount - 1 || ranking.length > playerCount) {
      return { valid: false, reason: "GAME_OVER_INCOMPLETE_RANKING" };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: "GAME_OVER_MISSING_FINISHED_PLAYER_IN_RANKING" };
      }
    }
    for (let i = 0; i < ranking.length; i++) {
      const rankedPlayer = playersById.get(ranking[i]);
      if (rankedPlayer.finished < 4 && i !== ranking.length - 1) {
        return { valid: false, reason: "GAME_OVER_UNFINISHED_PLAYER_RANKED_AHEAD_OF_FINISHED" };
      }
    }
  } else {
    if (finishedPlayers.length >= playerCount - 1 || ranking.length >= playerCount - 1) {
      return { valid: false, reason: "ACTIVE_PHASE_MATCH_ALREADY_COMPLETE" };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: "UNRANKED_FINISHED_PLAYER" };
      }
    }
    for (const id of ranking) {
      const rankedPlayer = playersById.get(id);
      if (rankedPlayer.finished !== 4) {
        return { valid: false, reason: "RANKED_UNFINISHED_PLAYER_IN_ACTIVE_MATCH" };
      }
    }
    const activePlayer = sanitizedPlayers[rawCurrentPlayerIndex];
    if (activePlayer.finished >= 4 || ranking.includes(activePlayer.id)) {
      return { valid: false, reason: "INELIGIBLE_ACTIVE_PLAYER" };
    }
  }
  if (rawDice !== null && rawDice !== void 0 && !isValidDiceValue(rawDice)) {
    return { valid: false, reason: "INVALID_DICE_VALUE" };
  }
  if (phase === "SELECTING_TOKEN") {
    if (!isValidDiceValue(rawDice)) {
      return { valid: false, reason: "SELECTING_TOKEN_MISSING_DICE" };
    }
    const probeEngine = new GameEngine();
    probeEngine.players = sanitizedPlayers.map((p) => ({ ...p, tokens: [...p.tokens] }));
    probeEngine.currentPlayerIndex = rawCurrentPlayerIndex;
    probeEngine.ranking = [...ranking];
    const moves = probeEngine.legalMoves(rawDice, probeEngine.currentPlayer);
    if (moves.length === 0) {
      return { valid: false, reason: "SELECTING_TOKEN_NO_LEGAL_MOVES" };
    }
  }
  const consecutiveSixes = rawConsecutiveSixes ?? 0;
  if (typeof consecutiveSixes !== "number" || !Number.isSafeInteger(consecutiveSixes) || consecutiveSixes < 0) {
    return { valid: false, reason: "INVALID_CONSECUTIVE_SIXES" };
  }
  return {
    valid: true,
    state: {
      players: sanitizedPlayers,
      playerIds,
      currentPlayerIndex: rawCurrentPlayerIndex,
      phase,
      dice: phase === "SELECTING_TOKEN" ? rawDice : null,
      consecutiveSixes,
      ranking
    }
  };
}
function validateHistoryEntries(rawHistory, playerIds, maxEntries) {
  if (rawHistory === void 0) {
    return { valid: true, state: [] };
  }
  if (!Array.isArray(rawHistory)) {
    return { valid: false, reason: "INVALID_HISTORY_ENTRIES" };
  }
  if (rawHistory.length > maxEntries) {
    return { valid: false, reason: "HISTORY_EXCEEDS_CAPACITY" };
  }
  const cleanHistory = [];
  for (const entry of rawHistory) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.playerId !== "number" || !Number.isSafeInteger(entry.playerId) || !playerIds.has(entry.playerId) || !isValidDiceValue(entry.dice) || typeof entry.captures !== "number" || !Number.isSafeInteger(entry.captures) || entry.captures < 0 || typeof entry.timestamp !== "number" || !Number.isFinite(entry.timestamp)) {
      return { valid: false, reason: "INVALID_HISTORY_ENTRIES" };
    }
    const e = entry;
    cleanHistory.push({
      playerId: e.playerId,
      dice: e.dice,
      captures: e.captures,
      timestamp: e.timestamp
    });
  }
  return { valid: true, state: cleanHistory };
}
function validateDiceDisplayMap(rawDisplay, playerIds) {
  if (rawDisplay === void 0) {
    return { valid: true, state: [] };
  }
  if (!Array.isArray(rawDisplay) || rawDisplay.length > 16) {
    return { valid: false, reason: "INVALID_DICE_DISPLAY_MAP" };
  }
  const deduped = /* @__PURE__ */ new Map();
  for (const pair of rawDisplay) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "number" || !playerIds.has(pair[0]) || !isValidDiceValue(pair[1])) {
      return { valid: false, reason: "INVALID_DICE_DISPLAY_MAP" };
    }
    deduped.set(pair[0], pair[1]);
  }
  return { valid: true, state: [...deduped.entries()] };
}
function validatePersistedGameV2(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { valid: false, reason: "SNAPSHOT_NOT_OBJECT" };
  }
  if (hasDangerousPrototypeKeys(value)) {
    return { valid: false, reason: "DANGEROUS_OBJECT_KEYS" };
  }
  const raw = value;
  if (raw.version !== 2) {
    return { valid: false, reason: "UNSUPPORTED_SCHEMA_VERSION" };
  }
  if (typeof raw.sessionId !== "string" || !SESSION_ID_PATTERN.test(raw.sessionId)) {
    return { valid: false, reason: "INVALID_SESSION_ID" };
  }
  if (typeof raw.revision !== "number" || !Number.isSafeInteger(raw.revision) || raw.revision < 1) {
    return { valid: false, reason: "INVALID_REVISION" };
  }
  if (raw.lastWriterTabId !== void 0 && (typeof raw.lastWriterTabId !== "string" || !SESSION_ID_PATTERN.test(raw.lastWriterTabId))) {
    return { valid: false, reason: "INVALID_WRITER_TAB_ID" };
  }
  if (!raw.metadata || typeof raw.metadata !== "object" || Array.isArray(raw.metadata)) {
    return { valid: false, reason: "INVALID_METADATA" };
  }
  const { createdAt, updatedAt, completedAt } = raw.metadata;
  if (typeof createdAt !== "number" || !Number.isSafeInteger(createdAt) || createdAt < 0 || typeof updatedAt !== "number" || !Number.isSafeInteger(updatedAt) || updatedAt < createdAt) {
    return { valid: false, reason: "INVALID_METADATA_TIMESTAMPS" };
  }
  if (completedAt !== void 0 && (typeof completedAt !== "number" || !Number.isSafeInteger(completedAt) || completedAt < createdAt)) {
    return { valid: false, reason: "INVALID_COMPLETED_TIMESTAMP" };
  }
  if (!raw.engine || typeof raw.engine !== "object" || Array.isArray(raw.engine)) {
    return { valid: false, reason: "INVALID_ENGINE_CONTAINER" };
  }
  const core = validatePlayersAndCrossFieldInvariants(
    raw.engine.players,
    raw.engine.currentPlayerIndex,
    raw.engine.phase,
    raw.engine.ranking,
    raw.engine.dice,
    raw.engine.consecutiveSixes
  );
  if (!core.valid) {
    return core;
  }
  const hist = validateHistoryEntries(raw.engine.history, core.state.playerIds, MAX_TURN_HISTORY);
  if (!hist.valid) {
    return hist;
  }
  let cleanPendingRoll = null;
  if (raw.engine.pendingRoll !== void 0 && raw.engine.pendingRoll !== null) {
    const pr = raw.engine.pendingRoll;
    const activePlayer = core.state.players[core.state.currentPlayerIndex];
    if (core.state.phase !== "WAITING_FOR_ROLL" || !pr || typeof pr !== "object" || Array.isArray(pr) || pr.playerId !== activePlayer.id || !isValidDiceValue(pr.dice)) {
      return { valid: false, reason: "INVALID_PENDING_ROLL_CHECKPOINT" };
    }
    cleanPendingRoll = { playerId: pr.playerId, dice: pr.dice };
  }
  let cleanStats;
  if (raw.engine.stats !== void 0) {
    const st = raw.engine.stats;
    if (!st || typeof st !== "object" || Array.isArray(st) || typeof st.totalRolls !== "number" || !Number.isSafeInteger(st.totalRolls) || st.totalRolls < 0 || typeof st.totalMoves !== "number" || !Number.isSafeInteger(st.totalMoves) || st.totalMoves < 0 || typeof st.totalCaptures !== "number" || !Number.isSafeInteger(st.totalCaptures) || st.totalCaptures < 0 || typeof st.totalSixes !== "number" || !Number.isSafeInteger(st.totalSixes) || st.totalSixes < 0) {
      return { valid: false, reason: "INVALID_AGGREGATE_STATS" };
    }
    cleanStats = {
      totalRolls: st.totalRolls,
      totalMoves: st.totalMoves,
      totalCaptures: st.totalCaptures,
      totalSixes: st.totalSixes
    };
  }
  if (!raw.configuration || typeof raw.configuration !== "object" || Array.isArray(raw.configuration)) {
    return { valid: false, reason: "INVALID_CONFIGURATION" };
  }
  const cfg = raw.configuration;
  if (!Array.isArray(cfg.players) || cfg.players.length !== core.state.players.length) {
    return { valid: false, reason: "CONFIGURATION_PLAYERS_MISMATCH" };
  }
  const cleanDescriptors = [];
  for (let i = 0; i < cfg.players.length; i++) {
    const desc = cfg.players[i];
    const engPlayer = core.state.players[i];
    if (!desc || typeof desc !== "object" || desc.id !== engPlayer.id || typeof desc.name !== "string" || desc.name.trim() !== engPlayer.name || desc.color !== engPlayer.color || desc.type !== engPlayer.type) {
      return { valid: false, reason: "CONFIGURATION_PLAYERS_MISMATCH" };
    }
    cleanDescriptors.push({
      id: engPlayer.id,
      name: engPlayer.name,
      color: engPlayer.color,
      type: engPlayer.type
    });
  }
  if (cfg.gameMode !== "classic" && cfg.gameMode !== "advantage") {
    return { valid: false, reason: "INVALID_GAME_MODE" };
  }
  if (cfg.advantagePreset !== "mild" && cfg.advantagePreset !== "strong" && cfg.advantagePreset !== "custom") {
    return { valid: false, reason: "INVALID_ADVANTAGE_PRESET" };
  }
  if (cfg.difficulty !== "easy" && cfg.difficulty !== "medium" && cfg.difficulty !== "hard") {
    return { valid: false, reason: "INVALID_DIFFICULTY" };
  }
  if (typeof cfg.maxConsecutiveSixes !== "number" || !Number.isInteger(cfg.maxConsecutiveSixes) || cfg.maxConsecutiveSixes < 0 || cfg.maxConsecutiveSixes > 6) {
    return { valid: false, reason: "INVALID_MAX_CONSECUTIVE_SIXES" };
  }
  if (typeof cfg.extraTurnOnCapture !== "boolean") {
    return { valid: false, reason: "INVALID_EXTRA_TURN_ON_CAPTURE" };
  }
  let cleanCustomProbabilities;
  if (cfg.customProbabilities !== void 0) {
    const cp = cfg.customProbabilities;
    if (!cp || typeof cp !== "object" || Array.isArray(cp) || !isValidCustomSixPercent(cp.blueGreenSixPercent) || !isValidCustomSixPercent(cp.redYellowSixPercent)) {
      return { valid: false, reason: "INVALID_CUSTOM_PROBABILITIES" };
    }
    cleanCustomProbabilities = {
      blueGreenSixPercent: cp.blueGreenSixPercent,
      redYellowSixPercent: cp.redYellowSixPercent
    };
  } else if (cfg.gameMode === "advantage" && cfg.advantagePreset === "custom") {
    return { valid: false, reason: "MISSING_CUSTOM_PROBABILITIES" };
  }
  if (!raw.presentation || typeof raw.presentation !== "object" || Array.isArray(raw.presentation)) {
    return { valid: false, reason: "INVALID_PRESENTATION" };
  }
  const display = validateDiceDisplayMap(raw.presentation.diceDisplayByPlayer, core.state.playerIds);
  if (!display.valid) {
    return display;
  }
  const cleanSnapshot = {
    version: 2,
    sessionId: raw.sessionId,
    revision: raw.revision,
    ...raw.lastWriterTabId ? { lastWriterTabId: raw.lastWriterTabId } : {},
    metadata: {
      createdAt,
      updatedAt,
      ...completedAt !== void 0 ? { completedAt } : {}
    },
    configuration: {
      players: cleanDescriptors,
      gameMode: cfg.gameMode,
      advantagePreset: cfg.advantagePreset,
      difficulty: cfg.difficulty,
      maxConsecutiveSixes: cfg.maxConsecutiveSixes,
      extraTurnOnCapture: cfg.extraTurnOnCapture,
      ...cleanCustomProbabilities ? { customProbabilities: cleanCustomProbabilities } : {}
    },
    engine: {
      players: core.state.players,
      currentPlayerIndex: core.state.currentPlayerIndex,
      phase: core.state.phase,
      dice: core.state.dice,
      consecutiveSixes: core.state.consecutiveSixes,
      ranking: core.state.ranking,
      history: hist.state,
      ...cleanPendingRoll ? { pendingRoll: cleanPendingRoll } : {},
      ...cleanStats ? { stats: cleanStats } : {}
    },
    presentation: {
      diceDisplayByPlayer: display.state
    }
  };
  return { valid: true, state: cleanSnapshot };
}
var COLOR_SET2, PERSISTED_PHASES, DANGEROUS_KEYS, SESSION_ID_PATTERN;
var init_game_save_validator = __esm({
  "src/app/core/persistence/game-save-validator.ts"() {
    "use strict";
    init_game_engine();
    init_ring_buffer();
    init_game_models();
    init_dice_service();
    COLOR_SET2 = new Set(VALID_PLAYER_COLORS);
    PERSISTED_PHASES = /* @__PURE__ */ new Set(["WAITING_FOR_ROLL", "SELECTING_TOKEN", "GAME_OVER"]);
    DANGEROUS_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
    SESSION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
  }
});

// src/app/core/ai/models/ai-configuration.models.ts
var DEFAULT_THREAT_THRESHOLDS, DEFAULT_STRATEGIC_WEIGHTS, HARD_STRATEGIC_WEIGHTS, MEDIUM_TACTICAL_WEIGHTS, DEFAULT_SEARCH_BUDGETS;
var init_ai_configuration_models = __esm({
  "src/app/core/ai/models/ai-configuration.models.ts"() {
    "use strict";
    DEFAULT_THREAT_THRESHOLDS = Object.freeze({
      lowRiskMax: 0.17,
      moderateRiskMax: 0.34
    });
    DEFAULT_STRATEGIC_WEIGHTS = Object.freeze({
      matchWinningMove: 5e3,
      finishToken: 155,
      captureOpponentBase: 95,
      captureProgressMultiplier: 1.55,
      captureLeadingOpponentBonus: 25,
      escapeImmediateDanger: 42,
      releaseNewTokenBase: 36,
      releaseEarlyGameBonus: 28,
      reachProtectedSquare: 24,
      enterHomeLane: 58,
      improveMobility: 12,
      advancePerStep: 2.9,
      lateTrackProgressMultiplier: 1.05,
      followUpOpportunity: 14,
      captureExposurePenalty: 28,
      vacateSafeIntoDangerPenalty: 10,
      homeLaneOverAdvancePenalty: 18,
      friendlyStackExposurePenalty: 6,
      wasteTacticalOpportunityPenalty: 18
    });
    HARD_STRATEGIC_WEIGHTS = Object.freeze({
      matchWinningMove: 4500,
      finishToken: 145,
      captureOpponentBase: 88,
      captureProgressMultiplier: 1.45,
      captureLeadingOpponentBonus: 20,
      escapeImmediateDanger: 95,
      releaseNewTokenBase: 68,
      releaseEarlyGameBonus: 46,
      reachProtectedSquare: 38,
      enterHomeLane: 78,
      improveMobility: 18,
      advancePerStep: 2.8,
      lateTrackProgressMultiplier: 1.45,
      followUpOpportunity: 18,
      captureExposurePenalty: 92,
      vacateSafeIntoDangerPenalty: 42,
      homeLaneOverAdvancePenalty: 16,
      friendlyStackExposurePenalty: 14,
      wasteTacticalOpportunityPenalty: 24
    });
    MEDIUM_TACTICAL_WEIGHTS = Object.freeze({
      matchWinningMove: 2500,
      finishToken: 115,
      captureOpponentBase: 50,
      captureProgressMultiplier: 0.2,
      captureLeadingOpponentBonus: 0,
      escapeImmediateDanger: 10,
      releaseNewTokenBase: 14,
      releaseEarlyGameBonus: 8,
      reachProtectedSquare: 12,
      enterHomeLane: 16,
      improveMobility: 4,
      advancePerStep: 2.4,
      lateTrackProgressMultiplier: 0.45,
      followUpOpportunity: 4,
      captureExposurePenalty: 12,
      vacateSafeIntoDangerPenalty: 4,
      homeLaneOverAdvancePenalty: 0,
      friendlyStackExposurePenalty: 0,
      wasteTacticalOpportunityPenalty: 6
    });
    DEFAULT_SEARCH_BUDGETS = Object.freeze({
      easy: Object.freeze({
        maxTimeMs: 8,
        maxSimulatedNodes: 16,
        maxDepthPly: 0,
        maxRolloutsPerCandidate: 0,
        rolloutHorizonTurns: 0
      }),
      medium: Object.freeze({
        maxTimeMs: 15,
        maxSimulatedNodes: 32,
        maxDepthPly: 0,
        maxRolloutsPerCandidate: 0,
        rolloutHorizonTurns: 0
      }),
      hard: Object.freeze({
        maxTimeMs: 50,
        maxSimulatedNodes: 256,
        maxDepthPly: 1,
        maxRolloutsPerCandidate: 0,
        rolloutHorizonTurns: 1
      }),
      expert: Object.freeze({
        maxTimeMs: 180,
        maxSimulatedNodes: 512,
        maxDepthPly: 2,
        maxRolloutsPerCandidate: 1,
        rolloutHorizonTurns: 2
      })
    });
  }
});

// src/app/core/ai/models/ai.models.ts
function isValidAIDifficulty(value) {
  return value === "easy" || value === "medium" || value === "hard" || value === "expert";
}
var VALID_AI_DIFFICULTIES;
var init_ai_models = __esm({
  "src/app/core/ai/models/ai.models.ts"() {
    "use strict";
    VALID_AI_DIFFICULTIES = Object.freeze([
      "easy",
      "medium",
      "hard",
      "expert"
    ]);
  }
});

// src/app/core/ai/engine/ai-state-snapshot.ts
function createIsolatedSeededRng(seed) {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 2654435769) >>> 0;
  if (state === 0) {
    state = 1831565813;
  }
  return () => {
    state = state + 1831565813 >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function deriveDeterministicTurnSeed(snapshot, turnId = 0, sessionId = "local") {
  let hash = 2166136261;
  const mix = (val) => {
    hash ^= val & 255;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= val >>> 8 & 255;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  for (let i = 0; i < sessionId.length; i++) {
    mix(sessionId.charCodeAt(i));
  }
  mix(turnId);
  mix(snapshot.currentPlayerIndex);
  mix(snapshot.dice ?? 0);
  mix(snapshot.consecutiveSixes);
  for (const p of snapshot.players) {
    mix(p.id);
    for (let t = 0; t < 4; t++) {
      mix(p.tokens[t] + 2);
    }
  }
  return hash >>> 0 || 324508639;
}
function createAIStateSnapshot(source) {
  if (!source || typeof source !== "object") {
    throw new TypeError("Cannot create AIStateSnapshot from null or non-object source");
  }
  if (!Array.isArray(source.players) || source.players.length < 2 || source.players.length > 4) {
    throw new RangeError("AIStateSnapshot requires between 2 and 4 players");
  }
  if (typeof source.currentPlayerIndex !== "number" || !Number.isInteger(source.currentPlayerIndex) || source.currentPlayerIndex < 0 || source.currentPlayerIndex >= source.players.length) {
    throw new RangeError("AIStateSnapshot currentPlayerIndex is out of bounds");
  }
  if (!VALID_PHASES.has(source.phase)) {
    throw new RangeError(`Invalid engine phase in AIStateSnapshot: ${String(source.phase)}`);
  }
  if (source.dice !== null && !isValidDiceValue(source.dice)) {
    throw new RangeError(`Invalid dice value in AIStateSnapshot: ${String(source.dice)}`);
  }
  const frozenPlayers = source.players.map((p) => {
    if (!p || typeof p !== "object" || !VALID_COLOR_SET.has(p.color)) {
      throw new TypeError("Invalid player in AIStateSnapshot");
    }
    if (!Array.isArray(p.tokens) || p.tokens.length !== 4 || p.tokens.some((pos) => !isValidTokenPosition(pos))) {
      throw new RangeError(`Invalid token positions for player ${String(p.id)}`);
    }
    const tokensTuple = Object.freeze([
      p.tokens[0],
      p.tokens[1],
      p.tokens[2],
      p.tokens[3]
    ]);
    const finishedCount = tokensTuple.filter((pos) => pos === 57).length;
    return Object.freeze({
      id: p.id,
      name: p.name,
      color: p.color,
      type: p.type,
      tokens: tokensTuple,
      finished: finishedCount,
      captured: typeof p.captured === "number" && Number.isSafeInteger(p.captured) && p.captured >= 0 ? p.captured : 0
    });
  });
  const frozenRanking = Object.freeze(Array.isArray(source.ranking) ? [...source.ranking] : []);
  const maxConsecutiveSixes = typeof source.maxConsecutiveSixes === "number" && Number.isInteger(source.maxConsecutiveSixes) && source.maxConsecutiveSixes >= 0 ? source.maxConsecutiveSixes : 3;
  const extraTurnOnCapture = typeof source.extraTurnOnCapture === "boolean" ? source.extraTurnOnCapture : true;
  const consecutiveSixes = typeof source.consecutiveSixes === "number" && Number.isSafeInteger(source.consecutiveSixes) && source.consecutiveSixes >= 0 ? source.consecutiveSixes : 0;
  return Object.freeze({
    players: Object.freeze(frozenPlayers),
    currentPlayerIndex: source.currentPlayerIndex,
    phase: source.phase,
    dice: source.dice ?? null,
    consecutiveSixes,
    ranking: frozenRanking,
    maxConsecutiveSixes,
    extraTurnOnCapture
  });
}
function cloneAIStateSnapshot(snapshot, overrides) {
  return {
    players: overrides?.players ?? snapshot.players,
    currentPlayerIndex: overrides?.currentPlayerIndex ?? snapshot.currentPlayerIndex,
    phase: overrides?.phase ?? snapshot.phase,
    dice: overrides?.dice !== void 0 ? overrides.dice : snapshot.dice,
    consecutiveSixes: overrides?.consecutiveSixes ?? snapshot.consecutiveSixes,
    ranking: overrides?.ranking ?? snapshot.ranking,
    maxConsecutiveSixes: snapshot.maxConsecutiveSixes,
    extraTurnOnCapture: snapshot.extraTurnOnCapture
  };
}
var VALID_COLOR_SET, VALID_PHASES;
var init_ai_state_snapshot = __esm({
  "src/app/core/ai/engine/ai-state-snapshot.ts"() {
    "use strict";
    init_game_engine();
    init_game_models();
    VALID_COLOR_SET = new Set(VALID_PLAYER_COLORS);
    VALID_PHASES = /* @__PURE__ */ new Set([
      "WAITING_FOR_ROLL",
      "ROLLING",
      "SELECTING_TOKEN",
      "MOVING",
      "RESOLVING_TURN",
      "GAME_OVER"
    ]);
  }
});

// src/app/core/ai/strategies/easy.strategy.ts
var EasyStrategy;
var init_easy_strategy = __esm({
  "src/app/core/ai/strategies/easy.strategy.ts"() {
    "use strict";
    init_ai_state_snapshot();
    EasyStrategy = class {
      name = "easy-random-legal";
      decide(context, startTimeMs) {
        const legalMoves = context.legalMoves;
        if (legalMoves.length === 0) {
          return {
            tokenIndex: -1,
            strategy: this.name,
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false
          };
        }
        if (legalMoves.length === 1) {
          return {
            tokenIndex: legalMoves[0],
            strategy: this.name,
            score: 1,
            evaluatedMoves: 1,
            simulatedNodes: 1,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false
          };
        }
        const rng = createIsolatedSeededRng(context.simulationSeed);
        const chosenIdx = Math.min(
          legalMoves.length - 1,
          Math.max(0, Math.floor(rng() * legalMoves.length))
        );
        return {
          tokenIndex: legalMoves[chosenIdx],
          strategy: this.name,
          score: 1 / legalMoves.length,
          evaluatedMoves: legalMoves.length,
          simulatedNodes: legalMoves.length,
          computationTimeMs: Math.max(0, performance.now() - startTimeMs),
          fallbackUsed: false
        };
      }
    };
  }
});

// src/app/core/ai/engine/lookahead-registry.ts
function registerLookaheadProvider(next) {
  provider = next;
}
function getLookaheadProvider() {
  return provider;
}
var provider;
var init_lookahead_registry = __esm({
  "src/app/core/ai/engine/lookahead-registry.ts"() {
    "use strict";
    provider = null;
  }
});

// src/app/core/ai/engine/board-analyzer.ts
function getCanonicalCoordinate(color, position) {
  if (!COLOR_SET3.has(color) || !isValidTokenPosition(position) || position < 0) {
    return null;
  }
  return PRECOMPUTED_COORDS[color][position] ?? null;
}
function isProtectedSafeSquare(color, position) {
  if (!COLOR_SET3.has(color) || !isValidTokenPosition(position) || position < 0 || position >= 52) {
    return false;
  }
  return PRECOMPUTED_SAFE_FLAGS[color][position] === true;
}
var COLOR_SET3, HOME_PATHS2, PRECOMPUTED_COORDS, PRECOMPUTED_SAFE_FLAGS, BoardAnalyzer;
var init_board_analyzer = __esm({
  "src/app/core/ai/engine/board-analyzer.ts"() {
    "use strict";
    init_game_engine();
    init_game_models();
    COLOR_SET3 = new Set(VALID_PLAYER_COLORS);
    HOME_PATHS2 = {
      red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
      green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
      yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
      blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
    };
    PRECOMPUTED_COORDS = (() => {
      const table = {};
      for (const color of VALID_PLAYER_COLORS) {
        const coords = [];
        for (let pos = 0; pos <= 57; pos++) {
          if (pos >= 52) {
            const homeCoord = HOME_PATHS2[color][pos - 52];
            coords.push(Object.freeze([homeCoord[0], homeCoord[1]]));
          } else {
            const trackCoord = COMMON_PATH[(START_OFFSETS[color] + pos) % 52];
            coords.push(Object.freeze([trackCoord[0], trackCoord[1]]));
          }
        }
        table[color] = Object.freeze(coords);
      }
      return Object.freeze(table);
    })();
    PRECOMPUTED_SAFE_FLAGS = (() => {
      const table = {};
      for (const color of VALID_PLAYER_COLORS) {
        const flags = [];
        for (let pos = 0; pos <= 57; pos++) {
          if (pos >= 52) {
            flags.push(false);
          } else {
            const [r, c] = PRECOMPUTED_COORDS[color][pos];
            flags.push(SAFE_SQUARES.has(`${r},${c}`));
          }
        }
        table[color] = Object.freeze(flags);
      }
      return Object.freeze(table);
    })();
    BoardAnalyzer = class _BoardAnalyzer {
      /**
       * Enumerates authoritative legal token indices (`0..3`) for `player` with `dice`.
       * Matches `GameEngine.prototype.legalMoves` 1-for-1.
       */
      static getLegalMoves(snapshot, dice = snapshot.dice ?? Number.NaN, playerIndex = snapshot.currentPlayerIndex) {
        if (!isValidDiceValue(dice)) return [];
        const player = snapshot.players[playerIndex];
        if (!player || !Array.isArray(player.tokens) || player.tokens.length !== 4) {
          return [];
        }
        if (player.finished >= 4 || snapshot.ranking.includes(player.id)) {
          return [];
        }
        const legal = [];
        for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
          const pos = player.tokens[tokenIndex];
          if (!isValidTokenPosition(pos) || pos === 57) continue;
          if (pos < 0) {
            if (dice === 6) legal.push(tokenIndex);
          } else if (pos + dice <= 57) {
            legal.push(tokenIndex);
          }
        }
        return legal;
      }
      /**
       * Identifies all opponent tokens legally captured if `player` moves `tokenIndex` by `dice`.
       * Matches `GameEngine.prototype.previewCaptures` 1-for-1 while enriching with lead-opponent status.
       */
      static previewCaptures(snapshot, tokenIndex, dice = snapshot.dice ?? Number.NaN, playerIndex = snapshot.currentPlayerIndex) {
        if (!isValidTokenIndex(tokenIndex) || !isValidDiceValue(dice)) return [];
        const player = snapshot.players[playerIndex];
        if (!player) return [];
        const legal = _BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
        if (!legal.includes(tokenIndex)) return [];
        const oldPos = player.tokens[tokenIndex];
        const nextPos = oldPos < 0 ? 0 : oldPos + dice;
        if (nextPos >= 52) return [];
        if (isProtectedSafeSquare(player.color, nextPos)) return [];
        const coord = getCanonicalCoordinate(player.color, nextPos);
        if (!coord) return [];
        const [row, col] = coord;
        const leadingOpponentId = _BoardAnalyzer.findLeadingOpponentId(snapshot, player.id);
        const captured = [];
        for (const opponent of snapshot.players) {
          if (opponent.id === player.id) continue;
          for (let i = 0; i < 4; i++) {
            const oppPos = opponent.tokens[i];
            if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
            const oppCoord = getCanonicalCoordinate(opponent.color, oppPos);
            if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
              captured.push(
                Object.freeze({
                  playerId: opponent.id,
                  tokenIndex: i,
                  color: opponent.color,
                  position: oppPos,
                  coordinate: Object.freeze([row, col]),
                  isLeadingOpponent: opponent.id === leadingOpponentId,
                  opponentFinishedCount: opponent.finished
                })
              );
            }
          }
        }
        return captured;
      }
      /**
       * Computes total logical progress (`0..232`) for a player across all 4 tokens (`yard = 0`, `board pos p = p + 1`, `57 = 58`).
       */
      static calculatePlayerProgress(player) {
        let total = 0;
        for (let i = 0; i < 4; i++) {
          const pos = player.tokens[i];
          if (pos >= 0) {
            total += pos + 1;
          }
        }
        return total;
      }
      /**
       * Finds the active opponent with the highest overall match completion progress.
       */
      static findLeadingOpponentId(snapshot, activePlayerId) {
        let bestId = null;
        let bestScore = -1;
        for (const p of snapshot.players) {
          if (p.id === activePlayerId || p.finished >= 4 || snapshot.ranking.includes(p.id)) {
            continue;
          }
          const progressScore = p.finished * 60 + _BoardAnalyzer.calculatePlayerProgress(p);
          if (progressScore > bestScore) {
            bestScore = progressScore;
            bestId = p.id;
          }
        }
        return bestId;
      }
      /**
       * Summarizes token distribution and progress for a player (`P03.3`).
       */
      static summarizePlayer(snapshot, playerIndex) {
        const player = snapshot.players[playerIndex];
        const leadingOpponentId = _BoardAnalyzer.findLeadingOpponentId(
          snapshot,
          snapshot.players[snapshot.currentPlayerIndex]?.id ?? -1
        );
        let yardCount = 0;
        let activeCommonPathCount = 0;
        let homeLaneCount = 0;
        let finishedCount = 0;
        for (let i = 0; i < 4; i++) {
          const pos = player.tokens[i];
          if (pos < 0) {
            yardCount++;
          } else if (pos < 52) {
            activeCommonPathCount++;
          } else if (pos < 57) {
            homeLaneCount++;
          } else {
            finishedCount++;
          }
        }
        const totalProgressSteps = _BoardAnalyzer.calculatePlayerProgress(player);
        return Object.freeze({
          playerId: player.id,
          color: player.color,
          yardCount,
          activeCommonPathCount,
          homeLaneCount,
          finishedCount,
          releasedCount: activeCommonPathCount + homeLaneCount,
          totalProgressSteps,
          normalizedProgress: totalProgressSteps / (4 * 58),
          isLeadingOpponent: player.id === leadingOpponentId
        });
      }
      /**
       * Checks whether a safe square destination already holds at least one opponent token.
       */
      static isSafeSquareCoOccupiedByOpponent(snapshot, playerId, coord) {
        const [row, col] = coord;
        if (!SAFE_SQUARES.has(`${row},${col}`)) return false;
        for (const opponent of snapshot.players) {
          if (opponent.id === playerId) continue;
          for (let i = 0; i < 4; i++) {
            const oppPos = opponent.tokens[i];
            if (oppPos < 0 || oppPos >= 52) continue;
            const oppCoord = getCanonicalCoordinate(opponent.color, oppPos);
            if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
              return true;
            }
          }
        }
        return false;
      }
      /**
       * Counts friendly tokens already standing on `toPosition` (excluding the moving token itself).
       */
      static countFriendlyTokensAtPosition(player, movingTokenIndex, toPosition) {
        if (toPosition < 0 || toPosition >= 57) return 0;
        let count = 0;
        for (let i = 0; i < 4; i++) {
          if (i !== movingTokenIndex && player.tokens[i] === toPosition) {
            count++;
          }
        }
        return count;
      }
      /**
       * Builds a rich `TacticalMoveCandidate` for a legal token move (`P03.3`).
       */
      static analyzeCandidateMove(snapshot, tokenIndex, dice, threatAnalyzer, playerIndex = snapshot.currentPlayerIndex) {
        const player = snapshot.players[playerIndex];
        const fromPosition = player.tokens[tokenIndex];
        const toPosition = fromPosition < 0 ? 0 : fromPosition + dice;
        const fromCoordinate = fromPosition >= 0 ? getCanonicalCoordinate(player.color, fromPosition) : null;
        const toCoordinate = getCanonicalCoordinate(player.color, toPosition);
        const progressGained = fromPosition < 0 ? 1 : dice;
        const isReleaseMove = fromPosition < 0 && toPosition === 0;
        const fromSafeSquare = fromPosition >= 0 && isProtectedSafeSquare(player.color, fromPosition);
        const toSafeSquare = isProtectedSafeSquare(player.color, toPosition);
        const toOpponentOccupiedSafeSquare = toSafeSquare && _BoardAnalyzer.isSafeSquareCoOccupiedByOpponent(snapshot, player.id, toCoordinate);
        const entersHomeLane = fromPosition < 52 && toPosition >= 52 && toPosition < 57;
        const staysInHomeLane = fromPosition >= 52 && toPosition >= 52 && toPosition < 57;
        const finishesToken = toPosition === 57;
        const isMatchWinningMove = finishesToken && player.finished === 3;
        const capturedTargets = _BoardAnalyzer.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
        const captureCount = capturedTargets.length;
        const exceedsSixes = dice === 6 && snapshot.maxConsecutiveSixes > 0 && snapshot.consecutiveSixes + 1 >= snapshot.maxConsecutiveSixes;
        const grantsBonusTurn = !isMatchWinningMove && !exceedsSixes && (dice === 6 || snapshot.extraTurnOnCapture && captureCount > 0);
        const friendlyStackCountAtDestination = _BoardAnalyzer.countFriendlyTokensAtPosition(
          player,
          tokenIndex,
          toPosition
        );
        const threatBefore = threatAnalyzer.assessPositionThreat(
          snapshot,
          playerIndex,
          fromPosition
        );
        const threatAfter = threatAnalyzer.assessPostMoveThreat(
          snapshot,
          playerIndex,
          tokenIndex,
          toPosition,
          capturedTargets
        );
        return Object.freeze({
          tokenIndex,
          playerColor: player.color,
          dice,
          fromPosition,
          toPosition,
          fromCoordinate,
          toCoordinate,
          progressGained,
          isReleaseMove,
          fromSafeSquare,
          toSafeSquare,
          toOpponentOccupiedSafeSquare,
          entersHomeLane,
          staysInHomeLane,
          finishesToken,
          isMatchWinningMove,
          capturedTargets: Object.freeze(capturedTargets),
          captureCount,
          grantsBonusTurn,
          friendlyStackCountAtDestination,
          threatBefore,
          threatAfter
        });
      }
    };
  }
});

// src/app/core/ai/engine/move-evaluator.ts
var MoveEvaluator;
var init_move_evaluator = __esm({
  "src/app/core/ai/engine/move-evaluator.ts"() {
    "use strict";
    init_game_models();
    init_ai_configuration_models();
    init_board_analyzer();
    MoveEvaluator = class {
      constructor(weights = DEFAULT_STRATEGIC_WEIGHTS) {
        this.weights = weights;
      }
      weights;
      evaluateCandidates(snapshot, candidates, probabilityAnalyzer, playerIndex = snapshot.currentPlayerIndex) {
        if (candidates.length === 0) return [];
        const playerSummary = BoardAnalyzer.summarizePlayer(snapshot, playerIndex);
        let bestPeerCaptureCount = 0;
        let peerCanFinish = false;
        let maxPeerEscapeThreat = 0;
        let peerHasOuterTrackOrReleaseMove = false;
        for (const c of candidates) {
          if (c.captureCount > bestPeerCaptureCount) {
            bestPeerCaptureCount = c.captureCount;
          }
          if (c.finishesToken) {
            peerCanFinish = true;
          }
          const escapeDelta = Math.max(
            0,
            c.threatBefore.turnWeightedCaptureProbability - c.threatAfter.turnWeightedCaptureProbability
          );
          if (escapeDelta > maxPeerEscapeThreat) {
            maxPeerEscapeThreat = escapeDelta;
          }
          if (c.fromPosition < 52 && !c.toOpponentOccupiedSafeSquare) {
            peerHasOuterTrackOrReleaseMove = true;
          }
        }
        return candidates.map(
          (candidate) => this.evaluateSingleCandidate(
            snapshot,
            candidate,
            playerSummary,
            probabilityAnalyzer,
            playerIndex,
            {
              bestPeerCaptureCount,
              peerCanFinish,
              maxPeerEscapeThreat,
              peerHasOuterTrackOrReleaseMove
            }
          )
        );
      }
      evaluateSingleCandidate(snapshot, candidate, playerSummary, probabilityAnalyzer, playerIndex, peerContext) {
        const w = this.weights;
        const player = snapshot.players[playerIndex];
        const matchWinBonus = candidate.isMatchWinningMove ? w.matchWinningMove : 0;
        const finishBonus = candidate.finishesToken ? w.finishToken * (1 + playerSummary.finishedCount * 0.22) : 0;
        let captureBonus = 0;
        if (candidate.captureCount > 0) {
          for (const target of candidate.capturedTargets) {
            const deniedProgressBonus = (target.position + 1) * w.captureProgressMultiplier;
            const leadBonus = target.isLeadingOpponent ? w.captureLeadingOpponentBonus * (1 + target.opponentFinishedCount * 0.35) : 0;
            captureBonus += w.captureOpponentBase + deniedProgressBonus + leadBonus;
          }
        }
        let threatEscapeBonus = 0;
        const beforeRisk = candidate.threatBefore.turnWeightedCaptureProbability;
        const afterRisk = candidate.threatAfter.turnWeightedCaptureProbability;
        if (beforeRisk > 0 && beforeRisk > afterRisk) {
          const riskReduction = beforeRisk - afterRisk;
          const progressFactor = 0.5 + Math.max(0, candidate.fromPosition + 1) / 26;
          threatEscapeBonus = w.escapeImmediateDanger * riskReduction * progressFactor;
        }
        let releaseBonus = 0;
        if (candidate.isReleaseMove) {
          const activeOuter = playerSummary.activeCommonPathCount;
          if (activeOuter === 0) {
            releaseBonus = w.releaseNewTokenBase + w.releaseEarlyGameBonus;
          } else if (activeOuter === 1) {
            releaseBonus = w.releaseNewTokenBase + w.releaseEarlyGameBonus * 0.65;
          } else if (activeOuter === 2) {
            releaseBonus = w.releaseNewTokenBase * 0.72;
          } else {
            releaseBonus = w.releaseNewTokenBase * 0.42;
          }
        }
        let safeSquareBonus = 0;
        if (candidate.toSafeSquare && !candidate.isReleaseMove) {
          if (candidate.toOpponentOccupiedSafeSquare) {
            safeSquareBonus = beforeRisk > 0.15 ? w.reachProtectedSquare * 0.35 : 0;
          } else {
            const trackProgressScale = 0.65 + candidate.toPosition / 52 * 0.6;
            safeSquareBonus = w.reachProtectedSquare * trackProgressScale;
          }
        }
        let homeLaneEntryBonus = 0;
        if (candidate.entersHomeLane) {
          const savedProgressScale = 1 + beforeRisk * 0.55;
          homeLaneEntryBonus = w.enterHomeLane * savedProgressScale;
        }
        let mobilityBonus = 0;
        if (candidate.isReleaseMove && playerSummary.activeCommonPathCount < 3) {
          mobilityBonus += w.improveMobility;
        } else if (candidate.fromPosition >= 0 && candidate.toPosition <= 51) {
          mobilityBonus += w.improveMobility * 0.45;
        } else if (candidate.entersHomeLane) {
          const stepsToFinish = 57 - candidate.toPosition;
          const finishFaceProb = stepsToFinish >= 1 && stepsToFinish <= 6 ? probabilityAnalyzer.getFaceProbability(player.color, stepsToFinish) : 0;
          mobilityBonus += w.improveMobility * (0.4 + finishFaceProb * 1.5);
        } else if (candidate.staysInHomeLane && !candidate.finishesToken) {
          if (peerContext.peerHasOuterTrackOrReleaseMove) {
            mobilityBonus -= w.homeLaneOverAdvancePenalty;
          }
        }
        const baseStepScore = candidate.progressGained * w.advancePerStep;
        const destinationStageScore = candidate.toPosition > 0 ? candidate.toPosition / 52 * (w.advancePerStep * 5.2 * w.lateTrackProgressMultiplier) : 0;
        const progressBonus = baseStepScore + destinationStageScore;
        let tacticalFollowUpBonus = 0;
        if (candidate.grantsBonusTurn) {
          tacticalFollowUpBonus += w.followUpOpportunity * 0.75;
        }
        if (candidate.toPosition >= 51 && candidate.toPosition <= 56) {
          const neededFace = 57 - candidate.toPosition;
          const pFinishNext = probabilityAnalyzer.getFaceProbability(player.color, neededFace);
          tacticalFollowUpBonus += w.followUpOpportunity * (0.6 + pFinishNext * 2.2);
        } else if (candidate.toPosition >= 0 && candidate.toPosition < 51) {
          const offensiveHuntProb = this.computeOffensiveHuntProbability(
            snapshot,
            playerIndex,
            candidate.toPosition,
            probabilityAnalyzer
          );
          tacticalFollowUpBonus += w.followUpOpportunity * offensiveHuntProb * 1.1;
        }
        let threatExposurePenalty = 0;
        if (afterRisk > 0) {
          const progressAtStakeScale = 0.55 + (candidate.toPosition + 1) / 24;
          threatExposurePenalty += w.captureExposurePenalty * afterRisk * progressAtStakeScale;
          if (candidate.fromSafeSquare) {
            threatExposurePenalty += w.vacateSafeIntoDangerPenalty * afterRisk;
          }
        }
        if (candidate.friendlyStackCountAtDestination > 0 && !candidate.toSafeSquare && candidate.toPosition >= 0 && candidate.toPosition < 52) {
          threatExposurePenalty += w.friendlyStackExposurePenalty * candidate.friendlyStackCountAtDestination * (0.4 + afterRisk);
        }
        let opportunityCostPenalty = 0;
        const missedCapture = peerContext.bestPeerCaptureCount > 0 && candidate.captureCount === 0 && !candidate.isMatchWinningMove && !candidate.finishesToken;
        const missedFinish = peerContext.peerCanFinish && !candidate.finishesToken && candidate.captureCount === 0;
        const missedCriticalEscape = peerContext.maxPeerEscapeThreat >= 0.3 && threatEscapeBonus === 0 && !candidate.finishesToken && candidate.captureCount === 0;
        if (missedCapture) {
          opportunityCostPenalty += w.wasteTacticalOpportunityPenalty;
        } else if (missedFinish) {
          opportunityCostPenalty += w.wasteTacticalOpportunityPenalty * 0.85;
        } else if (missedCriticalEscape) {
          opportunityCostPenalty += w.wasteTacticalOpportunityPenalty * 0.65;
        }
        const immediateScore = matchWinBonus + finishBonus + captureBonus + threatEscapeBonus + releaseBonus + safeSquareBonus + homeLaneEntryBonus + mobilityBonus + progressBonus + tacticalFollowUpBonus - threatExposurePenalty - opportunityCostPenalty;
        return Object.freeze({
          tokenIndex: candidate.tokenIndex,
          fromPosition: candidate.fromPosition,
          toPosition: candidate.toPosition,
          totalScore: immediateScore,
          immediateScore,
          lookaheadScore: 0,
          components: Object.freeze({
            matchWinBonus,
            finishBonus,
            captureBonus,
            threatEscapeBonus,
            releaseBonus,
            safeSquareBonus,
            homeLaneEntryBonus,
            mobilityBonus,
            progressBonus,
            tacticalFollowUpBonus,
            threatExposurePenalty,
            opportunityCostPenalty
          })
        });
      }
      /**
       * Computes the probability that a token placed at `fromPos` (`0..50`) can legally capture
       * at least one unprotected opponent token on the player's next roll (`1..6`).
       */
      computeOffensiveHuntProbability(snapshot, playerIndex, fromPos, probabilityAnalyzer) {
        const player = snapshot.players[playerIndex];
        const huntFaces = [];
        for (const face of VALID_DICE_FACES) {
          const targetPos = fromPos + face;
          if (targetPos >= 52 || isProtectedSafeSquare(player.color, targetPos)) {
            continue;
          }
          const targetCoord = getCanonicalCoordinate(player.color, targetPos);
          if (!targetCoord) continue;
          const [tr, tc] = targetCoord;
          let hasPrey = false;
          for (const opp of snapshot.players) {
            if (opp.id === player.id) continue;
            for (let t = 0; t < 4; t++) {
              const oppPos = opp.tokens[t];
              if (oppPos < 0 || oppPos >= 52) continue;
              const oppCoord = getCanonicalCoordinate(opp.color, oppPos);
              if (oppCoord && oppCoord[0] === tr && oppCoord[1] === tc) {
                hasPrey = true;
                break;
              }
            }
            if (hasPrey) break;
          }
          if (hasPrey) {
            huntFaces.push(face);
          }
        }
        return probabilityAnalyzer.getUnionProbability(player.color, huntFaces);
      }
    };
  }
});

// src/app/core/ai/engine/move-generator.ts
var MoveGenerator;
var init_move_generator = __esm({
  "src/app/core/ai/engine/move-generator.ts"() {
    "use strict";
    init_game_engine();
    init_board_analyzer();
    MoveGenerator = class {
      static generateCandidates(snapshot, dice, threatAnalyzer, playerIndex = snapshot.currentPlayerIndex, precomputedLegalMoves) {
        if (!isValidDiceValue(dice)) return [];
        const legalMoves = precomputedLegalMoves ?? BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
        if (legalMoves.length === 0) return [];
        const candidates = [];
        for (const tokenIndex of legalMoves) {
          candidates.push(
            BoardAnalyzer.analyzeCandidateMove(
              snapshot,
              tokenIndex,
              dice,
              threatAnalyzer,
              playerIndex
            )
          );
        }
        return candidates;
      }
    };
  }
});

// src/app/core/ai/engine/probability-analyzer.ts
var FAIR_DISTRIBUTION, ProbabilityAnalyzer;
var init_probability_analyzer = __esm({
  "src/app/core/ai/engine/probability-analyzer.ts"() {
    "use strict";
    init_game_models();
    FAIR_DISTRIBUTION = Object.freeze({
      1: 1 / 6,
      2: 1 / 6,
      3: 1 / 6,
      4: 1 / 6,
      5: 1 / 6,
      6: 1 / 6
    });
    ProbabilityAnalyzer = class _ProbabilityAnalyzer {
      constructor(diceConfig) {
        this.diceConfig = diceConfig;
        if (!diceConfig || !diceConfig.advantage || diceConfig.name === "fair") {
          this.isAdvantageActive = false;
          this.blueGreenDist = FAIR_DISTRIBUTION;
          this.redYellowDist = FAIR_DISTRIBUTION;
          return;
        }
        this.isAdvantageActive = true;
        this.blueGreenDist = _ProbabilityAnalyzer.normalizeFaceMap(diceConfig.blueGreen);
        this.redYellowDist = _ProbabilityAnalyzer.normalizeFaceMap(diceConfig.redYellow);
      }
      diceConfig;
      blueGreenDist;
      redYellowDist;
      isAdvantageActive;
      /**
       * Normalizes a raw face weight record into a valid probability distribution over `{1..6}` summing to `1.0`.
       * Falls back safely to `FAIR_DISTRIBUTION` if the input map is malformed.
       */
      static normalizeFaceMap(raw) {
        if (!raw || typeof raw !== "object") {
          return FAIR_DISTRIBUTION;
        }
        let sum = 0;
        const weights = [];
        for (const face of VALID_DICE_FACES) {
          const w = raw[face];
          if (typeof w !== "number" || !Number.isFinite(w) || w <= 0) {
            return FAIR_DISTRIBUTION;
          }
          weights.push(w);
          sum += w;
        }
        if (!Number.isFinite(sum) || sum <= 0) {
          return FAIR_DISTRIBUTION;
        }
        return Object.freeze({
          1: weights[0] / sum,
          2: weights[1] / sum,
          3: weights[2] / sum,
          4: weights[3] / sum,
          5: weights[4] / sum,
          6: weights[5] / sum
        });
      }
      /**
       * Returns the active face probability distribution `{ 1..6 }` for `color`.
       */
      getDistributionForColor(color) {
        if (!this.isAdvantageActive) {
          return FAIR_DISTRIBUTION;
        }
        return color === "blue" || color === "green" ? this.blueGreenDist : this.redYellowDist;
      }
      /**
       * Returns $P(\text{dice} = d)$ for `color`.
       */
      getFaceProbability(color, face) {
        return this.getDistributionForColor(color)[face] ?? 0;
      }
      /**
       * Calculates the probability of rolling any face in a deduplicated set of unique faces $F \subseteq \{1..6\}$.
       * Guarantees zero double-counting when multiple tokens of the same player can act on the same face (`P03.5`).
       */
      getUnionProbability(color, uniqueFaces) {
        const dist = this.getDistributionForColor(color);
        let seenMask = 0;
        let totalProb = 0;
        for (const face of uniqueFaces) {
          if (face >= 1 && face <= 6) {
            const bit = 1 << face;
            if ((seenMask & bit) === 0) {
              seenMask |= bit;
              totalProb += dist[face];
            }
          }
        }
        return Math.min(1, Math.max(0, totalProb));
      }
      /**
       * Expected single-roll movement distance $\sum_{d=1}^6 d \cdot P(d)$ for `color`.
       */
      getExpectedRollValue(color) {
        const dist = this.getDistributionForColor(color);
        return 1 * dist[1] + 2 * dist[2] + 3 * dist[3] + 4 * dist[4] + 5 * dist[5] + 6 * dist[6];
      }
      /**
       * Samples a random dice face `1..6` for `color` using an isolated simulation PRNG (`() => number`).
       */
      sampleRoll(color, isolatedRng) {
        const dist = this.getDistributionForColor(color);
        const u = isolatedRng();
        let cumulative = 0;
        for (const face of VALID_DICE_FACES) {
          cumulative += dist[face];
          if (u < cumulative) {
            return face;
          }
        }
        return 6;
      }
    };
  }
});

// src/app/core/ai/engine/threat-analyzer.ts
var ThreatAnalyzer;
var init_threat_analyzer = __esm({
  "src/app/core/ai/engine/threat-analyzer.ts"() {
    "use strict";
    init_game_models();
    init_ai_configuration_models();
    init_board_analyzer();
    init_probability_analyzer();
    ThreatAnalyzer = class {
      probabilityAnalyzer;
      thresholds;
      constructor(diceConfig, thresholds = DEFAULT_THREAT_THRESHOLDS) {
        this.probabilityAnalyzer = new ProbabilityAnalyzer(diceConfig);
        this.thresholds = thresholds;
      }
      /**
       * Classifies a direct capture availability probability into `SAFE | LOW_RISK | MODERATE_RISK | HIGH_RISK`.
       */
      classifyThreatLevel(directProbability, compoundProbability = 0) {
        if (directProbability <= 0 && compoundProbability <= 0) {
          return "SAFE";
        }
        const effective = Math.max(directProbability, compoundProbability * 0.65);
        if (effective <= 0) {
          return "SAFE";
        }
        if (effective <= this.thresholds.lowRiskMax + 1e-9) {
          return "LOW_RISK";
        }
        if (effective <= this.thresholds.moderateRiskMax + 1e-9) {
          return "MODERATE_RISK";
        }
        return "HIGH_RISK";
      }
      /**
       * Evaluates capture risk for `playerIndex` at `position` (`-1..57`) on the given `snapshot`.
       */
      assessPositionThreat(snapshot, playerIndex, position) {
        const player = snapshot.players[playerIndex];
        const color = player.color;
        return this.computeCoordinateThreat(
          snapshot,
          playerIndex,
          color,
          position,
          snapshot.players
        );
      }
      /**
       * Evaluates capture risk at `toPosition` AFTER `tokenIndex` moves to `toPosition`
       * and any `capturedTargets` are returned to their yards (`-1`).
       */
      assessPostMoveThreat(snapshot, playerIndex, _tokenIndex, toPosition, capturedTargets) {
        const player = snapshot.players[playerIndex];
        if (capturedTargets.length === 0) {
          return this.computeCoordinateThreat(
            snapshot,
            playerIndex,
            player.color,
            toPosition,
            snapshot.players
          );
        }
        const adjustedPlayers = snapshot.players.map((p) => {
          const hitTokens = capturedTargets.filter((c) => c.playerId === p.id);
          if (hitTokens.length === 0) return p;
          const nextTokens = [
            p.tokens[0],
            p.tokens[1],
            p.tokens[2],
            p.tokens[3]
          ];
          for (const hit of hitTokens) {
            nextTokens[hit.tokenIndex] = -1;
          }
          return {
            ...p,
            tokens: Object.freeze(nextTokens)
          };
        });
        return this.computeCoordinateThreat(
          snapshot,
          playerIndex,
          player.color,
          toPosition,
          adjustedPlayers
        );
      }
      computeCoordinateThreat(snapshot, playerIndex, color, position, playersView) {
        const isYard = position < 0;
        const isFinished = position === 57;
        const isHomeLane = position >= 52 && position < 57;
        const coordinate = position >= 0 ? getCanonicalCoordinate(color, position) : null;
        const isProtectedSquare = position >= 0 && position < 52 && isProtectedSafeSquare(color, position);
        if (isYard || isFinished || isHomeLane || isProtectedSquare || !coordinate) {
          return Object.freeze({
            color,
            position,
            coordinate,
            isProtectedSquare,
            isHomeLane,
            isYard,
            isFinished,
            directAvailabilityProbability: 0,
            turnWeightedCaptureProbability: 0,
            compoundBonusCaptureProbability: 0,
            expectedProgressLoss: 0,
            threatLevel: "SAFE",
            threateningOpponents: Object.freeze([])
          });
        }
        const [targetRow, targetCol] = coordinate;
        const playerCount = playersView.length;
        const player = playersView[playerIndex];
        const threateningOpponents = [];
        let survivalDirect = 1;
        let survivalTurnWeighted = 1;
        let survivalCompound = 1;
        for (let offset = 1; offset < playerCount; offset++) {
          const oppIdx = (playerIndex + offset) % playerCount;
          const opponent = playersView[oppIdx];
          if (!opponent || opponent.id === player.id || opponent.finished >= 4 || snapshot.ranking.includes(opponent.id)) {
            continue;
          }
          const uniqueFaces = [];
          let faceBitmask = 0;
          for (const face of VALID_DICE_FACES) {
            for (let t = 0; t < 4; t++) {
              const oppPos = opponent.tokens[t];
              if (oppPos < 0 || oppPos >= 52) continue;
              const oppNext = oppPos + face;
              if (oppNext >= 52) continue;
              const oppDest = getCanonicalCoordinate(opponent.color, oppNext);
              if (oppDest && oppDest[0] === targetRow && oppDest[1] === targetCol) {
                const bit = 1 << face;
                if ((faceBitmask & bit) === 0) {
                  faceBitmask |= bit;
                  uniqueFaces.push(face);
                }
                break;
              }
            }
          }
          const directProb = this.probabilityAnalyzer.getUnionProbability(
            opponent.color,
            uniqueFaces
          );
          let bonusFacesBitmask = 0;
          const bonusSecondFaces = [];
          if (snapshot.maxConsecutiveSixes === 0 || snapshot.maxConsecutiveSixes >= 2) {
            for (let t = 0; t < 4; t++) {
              const oppPos = opponent.tokens[t];
              if (oppPos < 0 || oppPos + 6 >= 52) continue;
              const intermediatePos = oppPos + 6;
              for (const d2 of VALID_DICE_FACES) {
                if (d2 === 6 && snapshot.maxConsecutiveSixes === 2) continue;
                const oppNext2 = intermediatePos + d2;
                if (oppNext2 >= 52) continue;
                const oppDest2 = getCanonicalCoordinate(opponent.color, oppNext2);
                if (oppDest2 && oppDest2[0] === targetRow && oppDest2[1] === targetCol) {
                  const bit = 1 << d2;
                  if ((bonusFacesBitmask & bit) === 0) {
                    bonusFacesBitmask |= bit;
                    bonusSecondFaces.push(d2);
                  }
                }
              }
            }
          }
          const pSix = this.probabilityAnalyzer.getFaceProbability(opponent.color, 6);
          const pSecondUnion = this.probabilityAnalyzer.getUnionProbability(
            opponent.color,
            bonusSecondFaces
          );
          const bonusRollProb = pSix * pSecondUnion;
          if (directProb > 0 || bonusRollProb > 0) {
            const turnOrderWeight = offset === 1 ? 1 : offset === 2 ? 0.92 : 0.85;
            const activeOppTokens = opponent.tokens.filter((pos) => pos >= 0 && pos < 57).length;
            const selectionLikelihood = activeOppTokens <= 1 ? 1 : 0.94;
            const combinedOpponentCapture = Math.min(1, directProb + (1 - directProb) * bonusRollProb * 0.75);
            const effectiveThreatProbability = combinedOpponentCapture * turnOrderWeight * selectionLikelihood;
            threateningOpponents.push(
              Object.freeze({
                opponentId: opponent.id,
                opponentColor: opponent.color,
                turnDistance: offset,
                uniqueCapturingFaces: Object.freeze(uniqueFaces),
                directCaptureProbability: directProb,
                bonusRollCaptureProbability: bonusRollProb,
                selectionLikelihood,
                effectiveThreatProbability
              })
            );
            survivalDirect *= 1 - directProb;
            survivalTurnWeighted *= 1 - effectiveThreatProbability;
            survivalCompound *= 1 - combinedOpponentCapture;
          }
        }
        const directAvailabilityProbability = Math.min(1, Math.max(0, 1 - survivalDirect));
        const turnWeightedCaptureProbability = Math.min(1, Math.max(0, 1 - survivalTurnWeighted));
        const compoundBonusCaptureProbability = Math.min(1, Math.max(0, 1 - survivalCompound));
        const progressAtStake = position + 1;
        const expectedProgressLoss = progressAtStake * turnWeightedCaptureProbability;
        const threatLevel = this.classifyThreatLevel(
          directAvailabilityProbability,
          compoundBonusCaptureProbability
        );
        return Object.freeze({
          color,
          position,
          coordinate,
          isProtectedSquare,
          isHomeLane,
          isYard,
          isFinished,
          directAvailabilityProbability,
          turnWeightedCaptureProbability,
          compoundBonusCaptureProbability,
          expectedProgressLoss,
          threatLevel,
          threateningOpponents: Object.freeze(threateningOpponents)
        });
      }
    };
  }
});

// src/app/core/ai/strategies/medium.strategy.ts
var MediumStrategy;
var init_medium_strategy = __esm({
  "src/app/core/ai/strategies/medium.strategy.ts"() {
    "use strict";
    init_move_evaluator();
    init_move_generator();
    init_threat_analyzer();
    init_ai_configuration_models();
    MediumStrategy = class _MediumStrategy {
      name = "medium-tactical";
      evaluator = new MoveEvaluator(MEDIUM_TACTICAL_WEIGHTS);
      decide(context, startTimeMs) {
        const legalMoves = context.legalMoves;
        if (legalMoves.length === 0) {
          return {
            tokenIndex: -1,
            strategy: this.name,
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false
          };
        }
        const threatAnalyzer = new ThreatAnalyzer(context.diceConfig);
        const candidates = MoveGenerator.generateCandidates(
          context.snapshot,
          context.dice,
          threatAnalyzer,
          context.currentPlayerIndex,
          legalMoves
        );
        const breakdowns = this.evaluator.evaluateCandidates(
          context.snapshot,
          candidates,
          threatAnalyzer.probabilityAnalyzer,
          context.currentPlayerIndex
        );
        let best = breakdowns[0];
        for (let i = 1; i < breakdowns.length; i++) {
          if (_MediumStrategy.isBetterBreakdown(breakdowns[i], best)) {
            best = breakdowns[i];
          }
        }
        return {
          tokenIndex: best.tokenIndex,
          strategy: this.name,
          score: best.totalScore,
          evaluatedMoves: breakdowns.length,
          simulatedNodes: breakdowns.length,
          computationTimeMs: Math.max(0, performance.now() - startTimeMs),
          fallbackUsed: false,
          breakdown: best,
          allCandidates: Object.freeze(breakdowns)
        };
      }
      static isBetterBreakdown(a, b) {
        const diff = a.totalScore - b.totalScore;
        if (Math.abs(diff) > 1e-6) {
          return diff > 0;
        }
        if (a.toPosition !== b.toPosition) {
          return a.toPosition > b.toPosition;
        }
        return a.tokenIndex < b.tokenIndex;
      }
    };
  }
});

// src/app/core/ai/strategies/hard.strategy.ts
var HardStrategy;
var init_hard_strategy = __esm({
  "src/app/core/ai/strategies/hard.strategy.ts"() {
    "use strict";
    init_lookahead_registry();
    init_move_evaluator();
    init_move_generator();
    init_threat_analyzer();
    init_ai_configuration_models();
    init_medium_strategy();
    HardStrategy = class {
      name = "hard-strategic-expectimax";
      evaluator = new MoveEvaluator(HARD_STRATEGIC_WEIGHTS);
      decide(context, startTimeMs, shouldCancel) {
        const legalMoves = context.legalMoves;
        if (legalMoves.length === 0) {
          return {
            tokenIndex: -1,
            strategy: this.name,
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false
          };
        }
        const threatAnalyzer = new ThreatAnalyzer(context.diceConfig);
        const candidates = MoveGenerator.generateCandidates(
          context.snapshot,
          context.dice,
          threatAnalyzer,
          context.currentPlayerIndex,
          legalMoves
        );
        const immediateBreakdowns = this.evaluator.evaluateCandidates(
          context.snapshot,
          candidates,
          threatAnalyzer.probabilityAnalyzer,
          context.currentPlayerIndex
        );
        if (legalMoves.length === 1) {
          const single = immediateBreakdowns[0];
          return {
            tokenIndex: single.tokenIndex,
            strategy: this.name,
            score: single.totalScore,
            evaluatedMoves: 1,
            simulatedNodes: 1,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false,
            breakdown: single,
            allCandidates: Object.freeze(immediateBreakdowns)
          };
        }
        const sorted = [...immediateBreakdowns].sort(
          (a, b) => MediumStrategy.isBetterBreakdown(a, b) ? -1 : 1
        );
        const topImmediate = sorted[0].immediateScore;
        const isCloseContest = context.searchBudget.maxSimulatedNodes < 100 || topImmediate - sorted[1].immediateScore <= 55;
        let simulatedNodes = immediateBreakdowns.length;
        let fallbackUsed = false;
        let fallbackReason;
        const lookahead = getLookaheadProvider();
        if (!lookahead) {
          fallbackUsed = true;
          fallbackReason = "LOOKAHEAD_NOT_LOADED";
        }
        const enrichedBreakdowns = [];
        const lookaheadDepth = Math.min(1, Math.max(0, context.searchBudget.maxDepthPly));
        for (let idx = 0; idx < sorted.length; idx++) {
          const breakdown = sorted[idx];
          if (!lookahead || !isCloseContest && idx >= 1) {
            enrichedBreakdowns.push(breakdown);
            continue;
          }
          if (shouldCancel?.() || simulatedNodes >= context.searchBudget.maxSimulatedNodes || performance.now() - startTimeMs >= context.searchBudget.maxTimeMs) {
            fallbackUsed = true;
            fallbackReason = shouldCancel?.() ? "SEARCH_CANCELLED" : "SEARCH_BUDGET_EXCEEDED";
            enrichedBreakdowns.push(breakdown);
            continue;
          }
          const expRes = lookahead.evaluateCandidateMove({
            snapshot: context.snapshot,
            tokenIndex: breakdown.tokenIndex,
            dice: context.dice,
            rootPlayerId: context.currentPlayerId,
            rootPlayerIndex: context.currentPlayerIndex,
            depthPly: lookaheadDepth,
            budget: context.searchBudget,
            startTimeMs,
            initialNodes: simulatedNodes,
            threatAnalyzer,
            probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
            opponentPolicy: "tactical",
            shouldCancel
          });
          simulatedNodes += expRes.simulatedNodes;
          if (expRes.budgetExceeded) {
            fallbackUsed = true;
            fallbackReason = shouldCancel?.() ? "SEARCH_CANCELLED" : "SEARCH_BUDGET_EXCEEDED";
          }
          const lookaheadContribution = expRes.expectedValue * 0.16;
          enrichedBreakdowns.push({
            ...breakdown,
            lookaheadScore: lookaheadContribution,
            totalScore: breakdown.immediateScore + lookaheadContribution
          });
        }
        let best = enrichedBreakdowns[0];
        for (let i = 1; i < enrichedBreakdowns.length; i++) {
          if (MediumStrategy.isBetterBreakdown(enrichedBreakdowns[i], best)) {
            best = enrichedBreakdowns[i];
          }
        }
        return {
          tokenIndex: best.tokenIndex,
          strategy: this.name,
          score: best.totalScore,
          evaluatedMoves: enrichedBreakdowns.length,
          simulatedNodes,
          computationTimeMs: Math.max(0, performance.now() - startTimeMs),
          fallbackUsed,
          ...fallbackReason ? { fallbackReason } : {},
          breakdown: best,
          allCandidates: Object.freeze(enrichedBreakdowns)
        };
      }
    };
  }
});

// src/app/core/ai/engine/ai-decision-engine.ts
function registerExpertStrategy(strategy) {
  registeredExpertStrategy = strategy;
}
function isExpertStrategyRegistered() {
  return registeredExpertStrategy !== null;
}
var registeredExpertStrategy, AIDecisionEngine;
var init_ai_decision_engine = __esm({
  "src/app/core/ai/engine/ai-decision-engine.ts"() {
    "use strict";
    init_game_engine();
    init_game_save_validator();
    init_ai_configuration_models();
    init_ai_models();
    init_easy_strategy();
    init_hard_strategy();
    init_medium_strategy();
    init_board_analyzer();
    registeredExpertStrategy = null;
    AIDecisionEngine = class _AIDecisionEngine {
      easyStrategy = new EasyStrategy();
      mediumStrategy = new MediumStrategy();
      hardStrategy = new HardStrategy();
      decide(context, shouldCancel) {
        const startTimeMs = _AIDecisionEngine.nowMs();
        if (!context || typeof context !== "object" || hasDangerousPrototypeKeys(context)) {
          return {
            tokenIndex: -1,
            strategy: "invalid-context-rejected",
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, _AIDecisionEngine.nowMs() - startTimeMs),
            fallbackUsed: true,
            fallbackReason: "INVALID_DECISION_CONTEXT"
          };
        }
        const snapshot = context.snapshot;
        if (!snapshot || !Array.isArray(snapshot.players) || snapshot.players.length < 2 || snapshot.players.length > 4 || snapshot.currentPlayerIndex < 0 || snapshot.currentPlayerIndex >= snapshot.players.length || !isValidDiceValue(context.dice)) {
          return {
            tokenIndex: -1,
            strategy: "invalid-snapshot-rejected",
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, _AIDecisionEngine.nowMs() - startTimeMs),
            fallbackUsed: true,
            fallbackReason: "INVALID_SNAPSHOT_OR_DICE"
          };
        }
        const authoritativeLegal = BoardAnalyzer.getLegalMoves(
          snapshot,
          context.dice,
          context.currentPlayerIndex
        );
        if (authoritativeLegal.length === 0) {
          return {
            tokenIndex: -1,
            strategy: "no-legal-moves",
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, _AIDecisionEngine.nowMs() - startTimeMs),
            fallbackUsed: false
          };
        }
        if (shouldCancel?.()) {
          return {
            tokenIndex: authoritativeLegal[0],
            strategy: "cancelled-fallback",
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, _AIDecisionEngine.nowMs() - startTimeMs),
            fallbackUsed: true,
            fallbackReason: "SEARCH_CANCELLED"
          };
        }
        const validDifficulty = isValidAIDifficulty(context.difficulty) ? context.difficulty : "medium";
        const difficultyFallbacked = validDifficulty !== context.difficulty;
        const sanitizedBudget = _AIDecisionEngine.sanitizeBudget(
          context.searchBudget,
          validDifficulty
        );
        const validatedContext = {
          ...context,
          difficulty: validDifficulty,
          legalMoves: Object.freeze(authoritativeLegal),
          searchBudget: sanitizedBudget
        };
        try {
          let rawDecision;
          switch (validDifficulty) {
            case "easy":
              rawDecision = this.easyStrategy.decide(validatedContext, startTimeMs);
              break;
            case "medium":
              rawDecision = this.mediumStrategy.decide(validatedContext, startTimeMs);
              break;
            case "hard":
              rawDecision = this.hardStrategy.decide(validatedContext, startTimeMs, shouldCancel);
              break;
            case "expert": {
              const expert = registeredExpertStrategy;
              rawDecision = expert ? expert.decide(validatedContext, startTimeMs, shouldCancel) : {
                ...this.hardStrategy.decide(validatedContext, startTimeMs, shouldCancel),
                fallbackUsed: true,
                fallbackReason: "EXPERT_STRATEGY_NOT_LOADED"
              };
              break;
            }
          }
          if (!authoritativeLegal.includes(rawDecision.tokenIndex)) {
            return {
              ...rawDecision,
              tokenIndex: authoritativeLegal[0],
              fallbackUsed: true,
              fallbackReason: "ILLEGAL_CANDIDATE_GUARD_FALLBACK"
            };
          }
          if (difficultyFallbacked && !rawDecision.fallbackUsed) {
            return {
              ...rawDecision,
              fallbackUsed: true,
              fallbackReason: "INVALID_DIFFICULTY_DEFAULTED_TO_MEDIUM"
            };
          }
          return rawDecision;
        } catch {
          return {
            tokenIndex: authoritativeLegal[0],
            strategy: `${validDifficulty}-exception-fallback`,
            score: 0,
            evaluatedMoves: authoritativeLegal.length,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, _AIDecisionEngine.nowMs() - startTimeMs),
            fallbackUsed: true,
            fallbackReason: "STRATEGY_EXCEPTION_FALLBACK"
          };
        }
      }
      static sanitizeBudget(rawBudget, difficulty) {
        const def = DEFAULT_SEARCH_BUDGETS[difficulty] ?? DEFAULT_SEARCH_BUDGETS.medium;
        if (!rawBudget || typeof rawBudget !== "object") {
          return def;
        }
        const maxTimeMs = typeof rawBudget.maxTimeMs === "number" && Number.isFinite(rawBudget.maxTimeMs) ? Math.min(500, Math.max(0, rawBudget.maxTimeMs)) : def.maxTimeMs;
        const maxSimulatedNodes = typeof rawBudget.maxSimulatedNodes === "number" && Number.isFinite(rawBudget.maxSimulatedNodes) ? Math.min(16384, Math.max(1, Math.trunc(rawBudget.maxSimulatedNodes))) : def.maxSimulatedNodes;
        const maxDepthPly = typeof rawBudget.maxDepthPly === "number" && Number.isFinite(rawBudget.maxDepthPly) ? Math.min(4, Math.max(0, Math.trunc(rawBudget.maxDepthPly))) : def.maxDepthPly;
        const maxRolloutsPerCandidate = typeof rawBudget.maxRolloutsPerCandidate === "number" && Number.isFinite(rawBudget.maxRolloutsPerCandidate) ? Math.min(256, Math.max(0, Math.trunc(rawBudget.maxRolloutsPerCandidate))) : def.maxRolloutsPerCandidate;
        const rolloutHorizonTurns = typeof rawBudget.rolloutHorizonTurns === "number" && Number.isFinite(rawBudget.rolloutHorizonTurns) ? Math.min(16, Math.max(0, Math.trunc(rawBudget.rolloutHorizonTurns))) : def.rolloutHorizonTurns;
        return Object.freeze({
          maxTimeMs,
          maxSimulatedNodes,
          maxDepthPly,
          maxRolloutsPerCandidate,
          rolloutHorizonTurns
        });
      }
      static nowMs() {
        return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
      }
    };
  }
});

// src/app/core/ai/simulation/simulation-engine.ts
var SimulationEngine;
var init_simulation_engine = __esm({
  "src/app/core/ai/simulation/simulation-engine.ts"() {
    "use strict";
    init_game_engine();
    init_board_analyzer();
    init_ai_state_snapshot();
    SimulationEngine = class _SimulationEngine {
      static legalMoves(snapshot, dice = snapshot.dice ?? Number.NaN, playerIndex = snapshot.currentPlayerIndex) {
        return BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
      }
      static previewCaptures(snapshot, tokenIndex, dice = snapshot.dice ?? Number.NaN, playerIndex = snapshot.currentPlayerIndex) {
        return BoardAnalyzer.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
      }
      static wouldExceedConsecutiveSixes(snapshot, dice) {
        if (!isValidDiceValue(dice)) return false;
        return dice === 6 && snapshot.maxConsecutiveSixes > 0 && snapshot.consecutiveSixes >= snapshot.maxConsecutiveSixes - 1;
      }
      static evaluateRoll(snapshot, dice) {
        if (snapshot.phase !== "WAITING_FOR_ROLL" && snapshot.phase !== "ROLLING") {
          throw new Error(`Cannot evaluate roll in phase ${snapshot.phase}`);
        }
        if (!isValidDiceValue(dice)) {
          throw new RangeError("Dice roll must be an integer between 1 and 6");
        }
        const player = snapshot.players[snapshot.currentPlayerIndex];
        if (!player || player.finished >= 4 || snapshot.ranking.includes(player.id)) {
          return {
            state: _SimulationEngine.nextTurn(snapshot),
            outcome: "NO_LEGAL_MOVES"
          };
        }
        const withDice = cloneAIStateSnapshot(snapshot, { dice });
        if (_SimulationEngine.wouldExceedConsecutiveSixes(withDice, dice)) {
          const resolving = cloneAIStateSnapshot(withDice, { phase: "RESOLVING_TURN" });
          return {
            state: _SimulationEngine.resolveTurn(resolving, dice, 0, false),
            outcome: "CONSECUTIVE_SIXES_FORFEIT"
          };
        }
        const moves = _SimulationEngine.legalMoves(withDice, dice);
        if (moves.length === 0) {
          const resolving = cloneAIStateSnapshot(withDice, { phase: "RESOLVING_TURN" });
          return {
            state: _SimulationEngine.resolveTurn(resolving, dice, 0, false),
            outcome: "NO_LEGAL_MOVES"
          };
        }
        return {
          state: cloneAIStateSnapshot(withDice, { phase: "SELECTING_TOKEN" }),
          outcome: "SELECTING_TOKEN"
        };
      }
      static applyMoveOnly(snapshot, tokenIndex, dice = snapshot.dice) {
        if (snapshot.phase !== "SELECTING_TOKEN") {
          throw new Error("A token cannot be moved now");
        }
        if (!isValidDiceValue(snapshot.dice)) {
          throw new RangeError("No valid authoritative dice roll is active");
        }
        if (!isValidDiceValue(dice) || dice !== snapshot.dice) {
          throw new RangeError("Requested move dice does not match the authoritative dice roll");
        }
        if (!isValidTokenIndex(tokenIndex)) {
          throw new RangeError("Token index must be an integer between 0 and 3");
        }
        const playerIndex = snapshot.currentPlayerIndex;
        const player = snapshot.players[playerIndex];
        if (!player || player.finished >= 4 || snapshot.ranking.includes(player.id)) {
          throw new Error("Current player is not eligible to move");
        }
        if (!_SimulationEngine.legalMoves(snapshot, dice, playerIndex).includes(tokenIndex)) {
          throw new Error("Illegal move");
        }
        const oldPos = player.tokens[tokenIndex];
        const nextPos = oldPos < 0 ? 0 : oldPos + dice;
        const destCoord = getCanonicalCoordinate(player.color, nextPos);
        const [row, col] = destCoord;
        const canCaptureAtDest = nextPos < 52 && !SAFE_SQUARES.has(`${row},${col}`);
        let captures = 0;
        const nextPlayers = snapshot.players.map((p, idx) => {
          if (idx === playerIndex || !canCaptureAtDest) {
            return p;
          }
          let opponentHit = false;
          const oppTokens = [
            p.tokens[0],
            p.tokens[1],
            p.tokens[2],
            p.tokens[3]
          ];
          for (let i = 0; i < 4; i++) {
            const oppPos = oppTokens[i];
            if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
            const oppCoord = getCanonicalCoordinate(p.color, oppPos);
            if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
              oppTokens[i] = -1;
              captures++;
              opponentHit = true;
            }
          }
          return opponentHit ? { ...p, tokens: oppTokens } : p;
        });
        const movedTokens = [
          player.tokens[0],
          player.tokens[1],
          player.tokens[2],
          player.tokens[3]
        ];
        movedTokens[tokenIndex] = nextPos;
        const newFinished = movedTokens.filter((pos) => pos === 57).length;
        nextPlayers[playerIndex] = {
          ...player,
          tokens: movedTokens,
          finished: newFinished,
          captured: player.captured + captures
        };
        const nextRanking = newFinished === 4 && !snapshot.ranking.includes(player.id) ? [...snapshot.ranking, player.id] : snapshot.ranking;
        return {
          state: cloneAIStateSnapshot(snapshot, {
            players: nextPlayers,
            ranking: nextRanking,
            phase: "RESOLVING_TURN"
          }),
          captures,
          finished: nextPos === 57
        };
      }
      static resolveTurn(snapshot, dice, captures, _reachedHome = false) {
        if (snapshot.phase === "GAME_OVER") {
          return cloneAIStateSnapshot(snapshot, { dice: null });
        }
        if (!isValidDiceValue(dice)) {
          throw new RangeError("Cannot resolve turn with an invalid dice value");
        }
        if (!Number.isInteger(captures) || captures < 0) {
          throw new RangeError("Captures count must be a non-negative integer");
        }
        const activePlayer = snapshot.players[snapshot.currentPlayerIndex];
        if (_SimulationEngine.isMatchComplete(snapshot) || !activePlayer || activePlayer.finished >= 4 || snapshot.ranking.includes(activePlayer.id)) {
          return _SimulationEngine.nextTurn(cloneAIStateSnapshot(snapshot, { consecutiveSixes: 0 }));
        }
        const nextConsecutiveSixes = dice === 6 ? Math.min(Number.MAX_SAFE_INTEGER, snapshot.consecutiveSixes + 1) : 0;
        if (snapshot.maxConsecutiveSixes > 0 && nextConsecutiveSixes >= snapshot.maxConsecutiveSixes) {
          return _SimulationEngine.nextTurn(cloneAIStateSnapshot(snapshot, { consecutiveSixes: 0 }));
        }
        if (dice === 6 || snapshot.extraTurnOnCapture && captures > 0) {
          return cloneAIStateSnapshot(snapshot, {
            consecutiveSixes: nextConsecutiveSixes,
            phase: "WAITING_FOR_ROLL",
            dice: null
          });
        }
        return _SimulationEngine.nextTurn(
          cloneAIStateSnapshot(snapshot, { consecutiveSixes: nextConsecutiveSixes })
        );
      }
      static applyMoveAndResolveTurn(snapshot, tokenIndex, dice = snapshot.dice) {
        const moved = _SimulationEngine.applyMoveOnly(snapshot, tokenIndex, dice);
        return {
          state: _SimulationEngine.resolveTurn(moved.state, dice, moved.captures, moved.finished),
          captures: moved.captures,
          finished: moved.finished
        };
      }
      static nextTurn(snapshot) {
        const count = snapshot.players.length;
        if (_SimulationEngine.isMatchComplete(snapshot)) {
          return _SimulationEngine.finalizeGameOver(snapshot);
        }
        const baseIndex = snapshot.currentPlayerIndex;
        for (let offset = 1; offset <= count; offset++) {
          const candidateIdx = (baseIndex + offset) % count;
          const candidate = snapshot.players[candidateIdx];
          if (candidate && candidate.finished < 4 && !snapshot.ranking.includes(candidate.id)) {
            return cloneAIStateSnapshot(snapshot, {
              currentPlayerIndex: candidateIdx,
              consecutiveSixes: 0,
              phase: "WAITING_FOR_ROLL",
              dice: null
            });
          }
        }
        return _SimulationEngine.finalizeGameOver(snapshot);
      }
      static isMatchComplete(snapshot) {
        if (snapshot.ranking.length >= snapshot.players.length - 1) return true;
        const activeEligible = snapshot.players.filter(
          (p) => p.finished < 4 && !snapshot.ranking.includes(p.id)
        );
        return activeEligible.length <= 1;
      }
      static finalizeGameOver(snapshot) {
        const finalRanking = [...snapshot.ranking];
        for (const p of snapshot.players) {
          if (!finalRanking.includes(p.id)) {
            finalRanking.push(p.id);
          }
        }
        return cloneAIStateSnapshot(snapshot, {
          ranking: Object.freeze(finalRanking),
          consecutiveSixes: 0,
          dice: null,
          phase: "GAME_OVER"
        });
      }
    };
  }
});

// src/app/core/ai/simulation/rollout-policy.ts
var RolloutPolicy;
var init_rollout_policy = __esm({
  "src/app/core/ai/simulation/rollout-policy.ts"() {
    "use strict";
    init_game_engine();
    init_game_models();
    init_board_analyzer();
    init_simulation_engine();
    RolloutPolicy = class _RolloutPolicy {
      /**
       * High-speed static positional utility $V(s, \text{rootPlayerId})$ using O(1) global track
       * distance checks rather than per-leaf object allocation (`P03.7`, `P03.11`).
       */
      static evaluateBoardState(snapshot, rootPlayerId, _threatAnalyzer) {
        if (snapshot.phase === "GAME_OVER") {
          const winnerId = snapshot.ranking[0];
          if (winnerId === rootPlayerId) {
            return 6e3;
          }
          const rankIdx = snapshot.ranking.indexOf(rootPlayerId);
          return rankIdx >= 0 ? -1500 * rankIdx : -3500;
        }
        let rootValue = 0;
        let maxOpponentValue = -Infinity;
        let sumOpponentValue = 0;
        let opponentCount = 0;
        for (let idx = 0; idx < snapshot.players.length; idx++) {
          const p = snapshot.players[idx];
          const val = _RolloutPolicy.evaluateSinglePlayerFast(snapshot, idx, p);
          if (p.id === rootPlayerId) {
            rootValue = val;
          } else if (p.finished < 4 && !snapshot.ranking.includes(p.id)) {
            if (val > maxOpponentValue) {
              maxOpponentValue = val;
            }
            sumOpponentValue += val;
            opponentCount++;
          }
        }
        const oppReference = opponentCount > 0 ? 0.75 * maxOpponentValue + 0.25 * (sumOpponentValue / opponentCount) : 0;
        const activePlayer = snapshot.players[snapshot.currentPlayerIndex];
        const activeTurnBonus = activePlayer && activePlayer.id === rootPlayerId ? 55 : 0;
        return rootValue - oppReference * 0.88 + activeTurnBonus;
      }
      /**
       * Zero-allocation O(1) positional evaluator for a single player.
       */
      static evaluateSinglePlayerFast(snapshot, playerIndex, player) {
        if (player.finished === 4) {
          return 3500;
        }
        let score = player.finished * 265;
        if (player.finished === 3) {
          score += 115;
        }
        const playerOffset = START_OFFSETS[player.color];
        let activeCommonCount = 0;
        let homeLaneCount = 0;
        for (let t = 0; t < 4; t++) {
          const pos = player.tokens[t];
          if (pos < 0 || pos === 57) {
            continue;
          }
          if (pos >= 52) {
            homeLaneCount++;
            const distFromHome = 57 - pos;
            const stagingFlexibility = distFromHome >= 2 && distFromHome <= 5 ? 12 : 4;
            score += 178 + (pos - 52) * 4.5 + stagingFlexibility;
            continue;
          }
          activeCommonCount++;
          const progressRatio = pos / 52;
          const progressScore = pos * 2.25 + progressRatio * progressRatio * 42;
          const isSafe = isProtectedSafeSquare(player.color, pos);
          if (isSafe) {
            score += 68 + progressScore + 20;
            continue;
          }
          const globalSquare = (playerOffset + pos) % 52;
          let threateningFacesCount = 0;
          for (let oppIdx = 0; oppIdx < snapshot.players.length; oppIdx++) {
            if (oppIdx === playerIndex) continue;
            const opp = snapshot.players[oppIdx];
            if (opp.finished >= 4) continue;
            const oppOffset = START_OFFSETS[opp.color];
            for (let ot = 0; ot < 4; ot++) {
              const oppPos = opp.tokens[ot];
              if (oppPos < 0 || oppPos >= 52) continue;
              const oppGlobal = (oppOffset + oppPos) % 52;
              const dist = (globalSquare - oppGlobal + 52) % 52;
              if (dist >= 1 && dist <= 6 && oppPos + dist < 52) {
                threateningFacesCount++;
              }
            }
          }
          const riskProb = threateningFacesCount > 0 ? Math.min(0.85, threateningFacesCount * (1 / 6)) : 0;
          const riskPenalty = riskProb * (44 + (pos + 1) * 2.35);
          score += 68 + progressScore - riskPenalty;
        }
        const totalDeployedOrFinished = activeCommonCount + homeLaneCount + player.finished;
        score += totalDeployedOrFinished * 24;
        if (activeCommonCount >= 1 && homeLaneCount >= 1) {
          score += 22;
        }
        return score;
      }
      static selectPolicyMove(snapshot, dice, policy, threatAnalyzer, _probabilityAnalyzer, isolatedRng) {
        const playerIndex = snapshot.currentPlayerIndex;
        const legalMoves = SimulationEngine.legalMoves(snapshot, dice, playerIndex);
        if (legalMoves.length === 0) return -1;
        if (legalMoves.length === 1) return legalMoves[0];
        if (policy === "random") {
          const idx = Math.floor(isolatedRng() * legalMoves.length);
          return legalMoves[Math.min(legalMoves.length - 1, Math.max(0, idx))];
        }
        const player = snapshot.players[playerIndex];
        if (policy === "legacy_heuristic") {
          let bestMove2 = legalMoves[0];
          let bestScore2 = -Infinity;
          for (const tokenIndex of legalMoves) {
            const pos = player.tokens[tokenIndex];
            const next = pos < 0 ? 0 : pos + dice;
            let score = next + (next === 57 ? 100 : 0);
            const captures = SimulationEngine.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
            if (captures.length > 0) {
              score += captures.length * 60;
            }
            if (score > bestScore2) {
              bestScore2 = score;
              bestMove2 = tokenIndex;
            }
          }
          return bestMove2;
        }
        let bestMove = legalMoves[0];
        let bestScore = -Infinity;
        const activeBoardCount = player.tokens.filter((p) => p >= 0 && p < 57).length;
        for (const tokenIndex of legalMoves) {
          const pos = player.tokens[tokenIndex];
          const next = pos < 0 ? 0 : pos + dice;
          let score = 0;
          if (next === 57) {
            score += player.finished === 3 ? 3e3 : 165;
          }
          const captures = SimulationEngine.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
          if (captures.length > 0) {
            for (const c of captures) {
              score += 95 + (c.position + 1) * 1.6;
            }
          }
          if (pos < 0 && next === 0) {
            score += activeBoardCount === 0 ? 115 : activeBoardCount === 1 ? 88 : 55;
          } else if (pos < 52 && next >= 52 && next < 57) {
            score += 85 + pos * 1.2;
          } else if (pos >= 52 && next < 57) {
            score += 4;
          } else {
            score += dice * 2.8 + next / 52 * 32;
            if (isProtectedSafeSquare(player.color, next)) {
              const coord = getCanonicalCoordinate(player.color, next);
              const coOccupied = coord !== null && BoardAnalyzer.isSafeSquareCoOccupiedByOpponent(snapshot, player.id, coord);
              score += coOccupied ? 2 : 28;
            }
          }
          if (policy === "threat_aware") {
            if (pos >= 0 && pos < 52 && !isProtectedSafeSquare(player.color, pos)) {
              const beforeRisk = _RolloutPolicy.estimateFastTrackRisk(snapshot, playerIndex, player.color, pos);
              score += beforeRisk * (45 + pos * 1.8);
            }
            if (next >= 0 && next < 52 && !isProtectedSafeSquare(player.color, next)) {
              const afterRisk = _RolloutPolicy.estimateFastTrackRisk(snapshot, playerIndex, player.color, next);
              score -= afterRisk * (48 + next * 1.9);
            }
          }
          if (score > bestScore) {
            bestScore = score;
            bestMove = tokenIndex;
          }
        }
        return bestMove;
      }
      static estimateFastTrackRisk(snapshot, playerIndex, color, pos) {
        const globalSquare = (START_OFFSETS[color] + pos) % 52;
        let count = 0;
        for (let oppIdx = 0; oppIdx < snapshot.players.length; oppIdx++) {
          if (oppIdx === playerIndex) continue;
          const opp = snapshot.players[oppIdx];
          if (opp.finished >= 4) continue;
          const oppOffset = START_OFFSETS[opp.color];
          for (let ot = 0; ot < 4; ot++) {
            const oppPos = opp.tokens[ot];
            if (oppPos < 0 || oppPos >= 52) continue;
            const dist = (globalSquare - (oppOffset + oppPos) % 52 + 52) % 52;
            if (dist >= 1 && dist <= 6 && oppPos + dist < 52) {
              count++;
            }
          }
        }
        return count > 0 ? Math.min(0.85, count * (1 / 6)) : 0;
      }
      static computeNextTurnOpportunityValue(snapshot, rootPlayerIndex, probabilityAnalyzer) {
        const player = snapshot.players[rootPlayerIndex];
        if (!player || player.finished >= 4) return 0;
        let expectedOpportunity = 0;
        for (const face of VALID_DICE_FACES) {
          const pFace = probabilityAnalyzer.getFaceProbability(player.color, face);
          let bestFaceGain = 0;
          for (let t = 0; t < 4; t++) {
            const fromPos = player.tokens[t];
            if (fromPos === 57) continue;
            if (fromPos < 0 && face !== 6) continue;
            const toPos = fromPos < 0 ? 0 : fromPos + face;
            if (toPos > 57) continue;
            let gain = 0;
            if (toPos === 57) {
              gain = player.finished === 3 ? 240 : 65;
            } else if (fromPos < 52 && toPos >= 52) {
              gain = 42;
            } else if (fromPos < 0 && toPos === 0) {
              gain = 32;
            }
            if (gain > bestFaceGain) {
              bestFaceGain = gain;
            }
          }
          expectedOpportunity += pFace * bestFaceGain;
        }
        return expectedOpportunity;
      }
    };
  }
});

// src/app/core/ai/simulation/expectimax-engine.ts
var expectimax_engine_exports = {};
__export(expectimax_engine_exports, {
  ExpectimaxEngine: () => ExpectimaxEngine
});
var ExpectimaxEngine;
var init_expectimax_engine = __esm({
  "src/app/core/ai/simulation/expectimax-engine.ts"() {
    "use strict";
    init_game_models();
    init_rollout_policy();
    init_simulation_engine();
    ExpectimaxEngine = class _ExpectimaxEngine {
      static noopRng = () => 0.5;
      static evaluateCandidateMove(params) {
        const tracker = {
          nodes: params.initialNodes + 1,
          budgetExceeded: false
        };
        const moved = SimulationEngine.applyMoveAndResolveTurn(
          params.snapshot,
          params.tokenIndex,
          params.dice
        );
        const value = _ExpectimaxEngine.searchChanceNode(
          moved.state,
          params.rootPlayerId,
          params.rootPlayerIndex,
          params.depthPly - 1,
          params.budget,
          params.startTimeMs,
          tracker,
          params.threatAnalyzer,
          params.probabilityAnalyzer,
          params.opponentPolicy ?? "threat_aware",
          params.shouldCancel
        );
        return {
          expectedValue: value,
          simulatedNodes: tracker.nodes - params.initialNodes,
          budgetExceeded: tracker.budgetExceeded
        };
      }
      static searchChanceNode(snapshot, rootPlayerId, rootPlayerIndex, depthRemaining, budget, startTimeMs, tracker, threatAnalyzer, probabilityAnalyzer, opponentPolicy, shouldCancel) {
        if (snapshot.phase === "GAME_OVER" || depthRemaining <= 0) {
          return RolloutPolicy.evaluateBoardState(snapshot, rootPlayerId, threatAnalyzer) + RolloutPolicy.computeNextTurnOpportunityValue(
            snapshot,
            rootPlayerIndex,
            probabilityAnalyzer
          ) * 0.45;
        }
        if (shouldCancel?.() || tracker.nodes >= budget.maxSimulatedNodes || performance.now() - startTimeMs >= budget.maxTimeMs) {
          tracker.budgetExceeded = true;
          return RolloutPolicy.evaluateBoardState(snapshot, rootPlayerId, threatAnalyzer);
        }
        const activePlayerIndex = snapshot.currentPlayerIndex;
        const activePlayer = snapshot.players[activePlayerIndex];
        let expectedValue = 0;
        for (const face of VALID_DICE_FACES) {
          const pFace = probabilityAnalyzer.getFaceProbability(activePlayer.color, face);
          const rollEval = SimulationEngine.evaluateRoll(snapshot, face);
          tracker.nodes++;
          if (rollEval.outcome !== "SELECTING_TOKEN") {
            expectedValue += pFace * RolloutPolicy.evaluateBoardState(rollEval.state, rootPlayerId, threatAnalyzer);
            continue;
          }
          const legalMoves = SimulationEngine.legalMoves(rollEval.state, face, activePlayerIndex);
          if (activePlayer.id === rootPlayerId) {
            let maxBranchVal = -Infinity;
            for (const moveToken of legalMoves) {
              const afterMove = SimulationEngine.applyMoveAndResolveTurn(
                rollEval.state,
                moveToken,
                face
              );
              tracker.nodes++;
              const isTacticalExtension = depthRemaining > 1 && (afterMove.captures > 0 || afterMove.finished || afterMove.state.currentPlayerIndex === rootPlayerIndex);
              const childVal = isTacticalExtension ? _ExpectimaxEngine.searchChanceNode(
                afterMove.state,
                rootPlayerId,
                rootPlayerIndex,
                depthRemaining - 1,
                budget,
                startTimeMs,
                tracker,
                threatAnalyzer,
                probabilityAnalyzer,
                opponentPolicy,
                shouldCancel
              ) : RolloutPolicy.evaluateBoardState(afterMove.state, rootPlayerId, threatAnalyzer) + RolloutPolicy.computeNextTurnOpportunityValue(
                afterMove.state,
                rootPlayerIndex,
                probabilityAnalyzer
              ) * 0.45;
              if (childVal > maxBranchVal) {
                maxBranchVal = childVal;
              }
            }
            expectedValue += pFace * maxBranchVal;
          } else {
            const oppMove = RolloutPolicy.selectPolicyMove(
              rollEval.state,
              face,
              opponentPolicy,
              threatAnalyzer,
              probabilityAnalyzer,
              _ExpectimaxEngine.noopRng
            );
            const afterOppMove = SimulationEngine.applyMoveAndResolveTurn(
              rollEval.state,
              oppMove,
              face
            );
            tracker.nodes++;
            const isTacticalExtension = depthRemaining > 1 && (afterOppMove.captures > 0 || face === 6);
            const childVal = isTacticalExtension ? _ExpectimaxEngine.searchChanceNode(
              afterOppMove.state,
              rootPlayerId,
              rootPlayerIndex,
              depthRemaining - 1,
              budget,
              startTimeMs,
              tracker,
              threatAnalyzer,
              probabilityAnalyzer,
              opponentPolicy,
              shouldCancel
            ) : RolloutPolicy.evaluateBoardState(afterOppMove.state, rootPlayerId, threatAnalyzer) + RolloutPolicy.computeNextTurnOpportunityValue(
              afterOppMove.state,
              rootPlayerIndex,
              probabilityAnalyzer
            ) * 0.45;
            expectedValue += pFace * childVal;
          }
        }
        return expectedValue;
      }
    };
  }
});

// src/app/core/ai/simulation/monte-carlo-engine.ts
var MonteCarloEngine;
var init_monte_carlo_engine = __esm({
  "src/app/core/ai/simulation/monte-carlo-engine.ts"() {
    "use strict";
    init_ai_state_snapshot();
    init_rollout_policy();
    init_simulation_engine();
    MonteCarloEngine = class {
      static evaluateCandidateRollouts(params) {
        const maxRollouts = Math.max(0, params.budget.maxRolloutsPerCandidate);
        const horizon = Math.max(0, params.budget.rolloutHorizonTurns);
        const initialStep = SimulationEngine.applyMoveAndResolveTurn(
          params.snapshot,
          params.tokenIndex,
          params.dice
        );
        let nodes = 1;
        if (maxRollouts === 0 || horizon === 0 || initialStep.state.phase === "GAME_OVER") {
          return {
            averageValue: RolloutPolicy.evaluateBoardState(
              initialStep.state,
              params.rootPlayerId,
              params.threatAnalyzer
            ),
            completedRollouts: 1,
            simulatedNodes: nodes,
            budgetExceeded: false
          };
        }
        let totalValue = 0;
        let completedRollouts = 0;
        let budgetExceeded = false;
        const policy = params.opponentPolicy ?? "threat_aware";
        for (let r = 0; r < maxRollouts; r++) {
          if (params.shouldCancel?.() || params.initialNodes + nodes >= params.budget.maxSimulatedNodes || performance.now() - params.startTimeMs >= params.budget.maxTimeMs) {
            budgetExceeded = true;
            break;
          }
          const scenarioSeed = params.baseSeed + Math.imul(r + 1, 2654435769) >>> 0;
          const rng = createIsolatedSeededRng(scenarioSeed);
          let current = initialStep.state;
          for (let step = 0; step < horizon && current.phase !== "GAME_OVER"; step++) {
            const activePlayer = current.players[current.currentPlayerIndex];
            const sampledDice = params.probabilityAnalyzer.sampleRoll(activePlayer.color, rng);
            const evalRes = SimulationEngine.evaluateRoll(current, sampledDice);
            nodes++;
            if (evalRes.outcome !== "SELECTING_TOKEN") {
              current = evalRes.state;
              continue;
            }
            const chosenToken = RolloutPolicy.selectPolicyMove(
              evalRes.state,
              sampledDice,
              policy,
              params.threatAnalyzer,
              params.probabilityAnalyzer,
              rng
            );
            const moveRes = SimulationEngine.applyMoveAndResolveTurn(
              evalRes.state,
              chosenToken,
              sampledDice
            );
            nodes++;
            current = moveRes.state;
          }
          totalValue += RolloutPolicy.evaluateBoardState(
            current,
            params.rootPlayerId,
            params.threatAnalyzer
          );
          completedRollouts++;
        }
        const avgValue = completedRollouts > 0 ? totalValue / completedRollouts : RolloutPolicy.evaluateBoardState(
          initialStep.state,
          params.rootPlayerId,
          params.threatAnalyzer
        );
        return {
          averageValue: avgValue,
          completedRollouts,
          simulatedNodes: nodes,
          budgetExceeded
        };
      }
    };
  }
});

// src/app/core/ai/strategies/expert.strategy.ts
var expert_strategy_exports = {};
__export(expert_strategy_exports, {
  ExpertStrategy: () => ExpertStrategy
});
var ExpertStrategy;
var init_expert_strategy = __esm({
  "src/app/core/ai/strategies/expert.strategy.ts"() {
    "use strict";
    init_move_evaluator();
    init_move_generator();
    init_threat_analyzer();
    init_ai_configuration_models();
    init_expectimax_engine();
    init_monte_carlo_engine();
    init_medium_strategy();
    ExpertStrategy = class {
      name = "expert-hybrid-expectimax-mc";
      evaluator = new MoveEvaluator(HARD_STRATEGIC_WEIGHTS);
      decide(context, startTimeMs, shouldCancel) {
        const legalMoves = context.legalMoves;
        if (legalMoves.length === 0) {
          return {
            tokenIndex: -1,
            strategy: this.name,
            score: 0,
            evaluatedMoves: 0,
            simulatedNodes: 0,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false
          };
        }
        const threatAnalyzer = new ThreatAnalyzer(context.diceConfig);
        const candidates = MoveGenerator.generateCandidates(
          context.snapshot,
          context.dice,
          threatAnalyzer,
          context.currentPlayerIndex,
          legalMoves
        );
        const immediateBreakdowns = this.evaluator.evaluateCandidates(
          context.snapshot,
          candidates,
          threatAnalyzer.probabilityAnalyzer,
          context.currentPlayerIndex
        );
        if (legalMoves.length === 1) {
          const single = immediateBreakdowns[0];
          return {
            tokenIndex: single.tokenIndex,
            strategy: this.name,
            score: single.totalScore,
            evaluatedMoves: 1,
            simulatedNodes: 1,
            computationTimeMs: Math.max(0, performance.now() - startTimeMs),
            fallbackUsed: false,
            breakdown: single,
            allCandidates: Object.freeze(immediateBreakdowns)
          };
        }
        let simulatedNodes = immediateBreakdowns.length;
        let fallbackUsed = false;
        let fallbackReason;
        const sortedByImmediate = [...immediateBreakdowns].sort(
          (a, b) => MediumStrategy.isBetterBreakdown(a, b) ? -1 : 1
        );
        const topImmediate = sortedByImmediate[0].immediateScore;
        const isCloseContest = context.searchBudget.maxSimulatedNodes < 100 || topImmediate - sortedByImmediate[1].immediateScore <= 75;
        const expectimaxDepth = Math.min(2, Math.max(1, context.searchBudget.maxDepthPly));
        const finalBreakdowns = [];
        for (let idx = 0; idx < sortedByImmediate.length; idx++) {
          const breakdown = sortedByImmediate[idx];
          if (!isCloseContest && idx >= 1) {
            finalBreakdowns.push(breakdown);
            continue;
          }
          if (idx >= 2 && context.searchBudget.maxSimulatedNodes >= 100) {
            finalBreakdowns.push(breakdown);
            continue;
          }
          if (shouldCancel?.() || simulatedNodes >= context.searchBudget.maxSimulatedNodes || performance.now() - startTimeMs >= context.searchBudget.maxTimeMs) {
            fallbackUsed = true;
            fallbackReason = shouldCancel?.() ? "SEARCH_CANCELLED" : "SEARCH_BUDGET_EXCEEDED";
            finalBreakdowns.push(breakdown);
            continue;
          }
          const expRes = ExpectimaxEngine.evaluateCandidateMove({
            snapshot: context.snapshot,
            tokenIndex: breakdown.tokenIndex,
            dice: context.dice,
            rootPlayerId: context.currentPlayerId,
            rootPlayerIndex: context.currentPlayerIndex,
            depthPly: expectimaxDepth,
            budget: context.searchBudget,
            startTimeMs,
            initialNodes: simulatedNodes,
            threatAnalyzer,
            probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
            opponentPolicy: "threat_aware",
            shouldCancel
          });
          simulatedNodes += expRes.simulatedNodes;
          if (expRes.budgetExceeded) {
            fallbackUsed = true;
            fallbackReason = shouldCancel?.() ? "SEARCH_CANCELLED" : "SEARCH_BUDGET_EXCEEDED";
          }
          let mcValue = expRes.expectedValue;
          if (!fallbackUsed && context.searchBudget.maxRolloutsPerCandidate > 0 && context.searchBudget.rolloutHorizonTurns > 0) {
            const mcRes = MonteCarloEngine.evaluateCandidateRollouts({
              snapshot: context.snapshot,
              tokenIndex: breakdown.tokenIndex,
              dice: context.dice,
              rootPlayerId: context.currentPlayerId,
              baseSeed: context.simulationSeed,
              budget: context.searchBudget,
              startTimeMs,
              initialNodes: simulatedNodes,
              threatAnalyzer,
              probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
              opponentPolicy: "threat_aware",
              shouldCancel
            });
            simulatedNodes += mcRes.simulatedNodes;
            mcValue = mcRes.averageValue;
            if (mcRes.budgetExceeded) {
              fallbackUsed = true;
              fallbackReason = shouldCancel?.() ? "SEARCH_CANCELLED" : "SEARCH_BUDGET_EXCEEDED";
            }
          }
          const lookaheadContribution = expRes.expectedValue * 0.1 + mcValue * 0.03;
          finalBreakdowns.push({
            ...breakdown,
            lookaheadScore: lookaheadContribution,
            totalScore: breakdown.immediateScore + lookaheadContribution
          });
        }
        let best = finalBreakdowns[0];
        for (let i = 1; i < finalBreakdowns.length; i++) {
          if (MediumStrategy.isBetterBreakdown(finalBreakdowns[i], best)) {
            best = finalBreakdowns[i];
          }
        }
        return {
          tokenIndex: best.tokenIndex,
          strategy: this.name,
          score: best.totalScore,
          evaluatedMoves: finalBreakdowns.length,
          simulatedNodes,
          computationTimeMs: Math.max(0, performance.now() - startTimeMs),
          fallbackUsed,
          ...fallbackReason ? { fallbackReason } : {},
          breakdown: best,
          allCandidates: Object.freeze(finalBreakdowns)
        };
      }
    };
  }
});

// src/app/core/ai/workers/ai-search.worker.ts
var ai_search_worker_exports = {};
__export(ai_search_worker_exports, {
  bindAISearchWorkerScope: () => bindAISearchWorkerScope,
  handleAISearchWorkerMessage: () => handleAISearchWorkerMessage,
  resetWorkerCancellationState: () => resetWorkerCancellationState
});
function handleAISearchWorkerMessage(rawMessage) {
  if (!rawMessage || typeof rawMessage !== "object" || Array.isArray(rawMessage)) {
    return null;
  }
  if (hasDangerousPrototypeKeys(rawMessage)) {
    return {
      type: "DECISION_ERROR",
      requestId: -1,
      sessionId: "invalid",
      turnId: -1,
      expectedRevision: -1,
      sessionEpoch: -1,
      errorMessage: "DANGEROUS_WORKER_PAYLOAD_KEYS"
    };
  }
  const req = rawMessage;
  if (typeof req.requestId !== "number" || !Number.isSafeInteger(req.requestId)) {
    return null;
  }
  if (req.type === "CANCEL_SEARCH") {
    cancelledUpToRequestId = Math.max(cancelledUpToRequestId, req.requestId);
    return null;
  }
  if (req.type !== "COMPUTE_DECISION" || !req.context || typeof req.context !== "object") {
    return {
      type: "DECISION_ERROR",
      requestId: req.requestId,
      sessionId: "unknown",
      turnId: -1,
      expectedRevision: -1,
      sessionEpoch: -1,
      errorMessage: "INVALID_WORKER_REQUEST_FORMAT"
    };
  }
  const ctx = req.context;
  const decision = workerEngine.decide(ctx, () => req.requestId <= cancelledUpToRequestId);
  return {
    type: "DECISION_RESULT",
    requestId: req.requestId,
    sessionId: ctx.sessionId,
    turnId: ctx.turnId,
    expectedRevision: ctx.expectedRevision,
    sessionEpoch: ctx.sessionEpoch,
    decision
  };
}
function resetWorkerCancellationState() {
  cancelledUpToRequestId = 0;
}
function bindAISearchWorkerScope(scope) {
  scope.addEventListener("message", (event) => {
    const response = handleAISearchWorkerMessage(event?.data);
    if (response) {
      scope.postMessage(response);
    }
  });
}
var workerEngine, cancelledUpToRequestId;
var init_ai_search_worker = __esm({
  "src/app/core/ai/workers/ai-search.worker.ts"() {
    "use strict";
    init_game_save_validator();
    init_ai_decision_engine();
    workerEngine = new AIDecisionEngine();
    cancelledUpToRequestId = 0;
  }
});

// audit/scripts/.tmp-p06-shard-runner.ts
init_game_engine();
init_ring_buffer();
init_game_save_validator();
import * as fs from "node:fs";

// src/app/core/services/bot-player.service.ts
init_angular_core_stub();

// src/app/core/ai/services/ai-decision.service.ts
init_angular_core_stub();
init_game_engine();
init_ai_decision_engine();
init_ai_state_snapshot();
init_board_analyzer();
init_lookahead_registry();
init_ai_configuration_models();
init_ai_models();
var AIDecisionService = class {
  constructor(diceService, sessionStore, destroyRef) {
    this.diceService = diceService;
    this.sessionStore = sessionStore;
    this.destroyRef = destroyRef;
    this.destroyRef?.onDestroy(() => this.ngOnDestroy());
  }
  diceService;
  sessionStore;
  destroyRef;
  engine = new AIDecisionEngine();
  lastDecisionSignal = signal(null);
  activeSearchCountSignal = signal(0);
  lastDecision = this.lastDecisionSignal.asReadonly();
  activeSearchCount = this.activeSearchCountSignal.asReadonly();
  searchRequestSeq = 0;
  cancelledThroughSeq = 0;
  customSeedOverride = null;
  customRandomSource = null;
  workerFactory = null;
  activeWorker = null;
  ngOnDestroy() {
    this.cancelActiveSearch("SERVICE_DESTROYED");
    this.disposeWorker();
  }
  /**
   * Lazily loads the stochastic lookahead provider used by Hard (P03.11). Idempotent.
   * Until loaded, Hard deterministically falls back to tactical-only scoring (`LOOKAHEAD_NOT_LOADED`).
   */
  async loadAdvancedSearch() {
    if (getLookaheadProvider()) return;
    const mod = await Promise.resolve().then(() => (init_expectimax_engine(), expectimax_engine_exports));
    registerLookaheadProvider(mod.ExpectimaxEngine);
  }
  /**
   * Lazily loads the optional Expert strategy chunk (kept out of the initial bundle, P03.11).
   * Until loaded, `expert` requests deterministically fall back to Hard with an explicit reason.
   */
  async loadExpertStrategy() {
    await this.loadAdvancedSearch();
    if (isExpertStrategyRegistered()) return;
    const mod = await Promise.resolve().then(() => (init_expert_strategy(), expert_strategy_exports));
    registerExpertStrategy(new mod.ExpertStrategy());
  }
  setDeterministicSeed(seed) {
    this.customSeedOverride = typeof seed === "number" && Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : null;
  }
  setRandomSource(source) {
    this.customRandomSource = source;
  }
  setWorkerFactory(factory) {
    this.disposeWorker();
    this.workerFactory = factory;
  }
  cancelActiveSearch(_reason = "SESSION_CANCELLED") {
    this.cancelledThroughSeq = this.searchRequestSeq;
    this.activeSearchCountSignal.set(0);
    if (this.activeWorker) {
      try {
        this.activeWorker.postMessage({
          type: "CANCEL_SEARCH",
          requestId: this.cancelledThroughSeq
        });
      } catch {
        this.disposeWorker();
      }
    }
  }
  disposeWorker() {
    if (this.activeWorker) {
      try {
        this.activeWorker.terminate();
      } catch {
      }
      this.activeWorker = null;
    }
  }
  createDecisionContext(gameEngine, difficulty, options) {
    const dice = gameEngine?.dice;
    const currentPlayer = gameEngine?.currentPlayer;
    if (!gameEngine || !isValidDiceValue(dice) || !currentPlayer) {
      return null;
    }
    const snapshot = createAIStateSnapshot({
      players: gameEngine.players,
      currentPlayerIndex: gameEngine.currentPlayerIndex,
      phase: gameEngine.phase,
      dice,
      consecutiveSixes: gameEngine.consecutiveSixes,
      ranking: gameEngine.ranking,
      maxConsecutiveSixes: gameEngine.maxConsecutiveSixes,
      extraTurnOnCapture: gameEngine.extraTurnOnCapture
    });
    const legalMoves = BoardAnalyzer.getLegalMoves(
      snapshot,
      dice,
      snapshot.currentPlayerIndex
    );
    const activeDiceConfig = options?.diceConfig ?? (this.diceService?.config ? {
      ...this.diceService.config,
      blueGreen: { ...this.diceService.config.blueGreen },
      redYellow: { ...this.diceService.config.redYellow }
    } : {
      name: "fair",
      advantage: false,
      blueGreen: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
      redYellow: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
      smartBoost: 0
    });
    const validDiff = isValidAIDifficulty(difficulty) ? difficulty : "medium";
    const budget = AIDecisionEngine.sanitizeBudget(
      options?.searchBudget ?? DEFAULT_SEARCH_BUDGETS[validDiff],
      validDiff
    );
    const sessionId = options?.sessionId ?? this.sessionStore?.sessionId() ?? "local-session";
    const turnId = options?.turnId ?? 0;
    const expectedRevision = options?.expectedRevision ?? this.sessionStore?.revision() ?? 0;
    const sessionEpoch = options?.sessionEpoch ?? 0;
    let seed;
    if (typeof options?.simulationSeed === "number" && Number.isFinite(options.simulationSeed)) {
      seed = Math.trunc(options.simulationSeed) >>> 0;
    } else if (this.customRandomSource) {
      seed = Math.max(1, Math.floor(this.customRandomSource() * 4294967295) >>> 0);
    } else if (this.customSeedOverride !== null) {
      seed = this.customSeedOverride + deriveDeterministicTurnSeed(snapshot, turnId, sessionId) >>> 0;
    } else {
      seed = deriveDeterministicTurnSeed(snapshot, turnId, sessionId);
    }
    return Object.freeze({
      snapshot,
      currentPlayerId: currentPlayer.id,
      currentPlayerIndex: gameEngine.currentPlayerIndex,
      currentPlayerColor: currentPlayer.color,
      dice,
      legalMoves: Object.freeze(legalMoves),
      difficulty: validDiff,
      diceConfig: Object.freeze(activeDiceConfig),
      maxConsecutiveSixes: snapshot.maxConsecutiveSixes,
      extraTurnOnCapture: snapshot.extraTurnOnCapture,
      searchBudget: budget,
      simulationSeed: seed,
      sessionId,
      turnId,
      expectedRevision,
      sessionEpoch
    });
  }
  decideSync(context) {
    const requestId = ++this.searchRequestSeq;
    this.activeSearchCountSignal.update((c) => c + 1);
    try {
      const decision = this.engine.decide(
        context,
        () => requestId <= this.cancelledThroughSeq
      );
      this.lastDecisionSignal.set(decision);
      return decision;
    } finally {
      this.activeSearchCountSignal.update((c) => Math.max(0, c - 1));
    }
  }
  async decideAsync(context, options) {
    const requestId = ++this.searchRequestSeq;
    this.activeSearchCountSignal.update((c) => c + 1);
    try {
      if (options?.preferWorker && this.workerFactory) {
        const workerDecision = await this.executeViaWorkerPort(requestId, context);
        if (requestId <= this.cancelledThroughSeq) {
          return null;
        }
        if (workerDecision) {
          this.lastDecisionSignal.set(workerDecision);
          return workerDecision;
        }
      } else if (options?.preferWorker) {
        const { handleAISearchWorkerMessage: handleAISearchWorkerMessage2 } = await Promise.resolve().then(() => (init_ai_search_worker(), ai_search_worker_exports));
        const res = handleAISearchWorkerMessage2({
          type: "COMPUTE_DECISION",
          requestId,
          context
        });
        if (requestId <= this.cancelledThroughSeq) {
          return null;
        }
        if (res?.type === "DECISION_RESULT" && res.decision) {
          this.lastDecisionSignal.set(res.decision);
          return res.decision;
        }
      }
      if (requestId <= this.cancelledThroughSeq) {
        return null;
      }
      const fallbackDecision = this.engine.decide(
        context,
        () => requestId <= this.cancelledThroughSeq
      );
      if (requestId <= this.cancelledThroughSeq) {
        return null;
      }
      this.lastDecisionSignal.set(fallbackDecision);
      return fallbackDecision;
    } finally {
      this.activeSearchCountSignal.update((c) => Math.max(0, c - 1));
    }
  }
  validateDecisionForLiveSession(decision, context, live) {
    if (!decision || decision.tokenIndex < 0) return false;
    const liveSessionId = live.sessionId ?? "local-session";
    if (liveSessionId !== context.sessionId) return false;
    if (live.revision !== context.expectedRevision) return false;
    if (live.sessionEpoch !== context.sessionEpoch) return false;
    if (live.turnId !== context.turnId) return false;
    const engine = live.engine;
    if (!engine || engine.phase !== "SELECTING_TOKEN") return false;
    const activePlayer = engine.currentPlayer;
    if (!activePlayer || activePlayer.id !== context.currentPlayerId || activePlayer.type !== "computer" || activePlayer.finished >= 4 || engine.ranking.includes(activePlayer.id)) {
      return false;
    }
    if (engine.dice !== context.dice) return false;
    return engine.legalMoves(context.dice, activePlayer).includes(decision.tokenIndex);
  }
  executeViaWorkerPort(requestId, context) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (decision) => {
        if (settled) return;
        settled = true;
        resolve(decision);
      };
      try {
        if (!this.activeWorker && this.workerFactory) {
          this.activeWorker = this.workerFactory();
        }
        const worker = this.activeWorker;
        if (!worker) {
          finish(null);
          return;
        }
        const timeoutMs = Math.max(50, context.searchBudget.maxTimeMs + 100);
        const timer = setTimeout(() => {
          this.disposeWorker();
          finish(null);
        }, timeoutMs);
        worker.onmessage = (event) => {
          const msg = event?.data;
          if (!msg || msg.requestId !== requestId) return;
          clearTimeout(timer);
          finish(msg.type === "DECISION_RESULT" && msg.decision ? msg.decision : null);
        };
        worker.onerror = () => {
          clearTimeout(timer);
          this.disposeWorker();
          finish(null);
        };
        worker.postMessage({
          type: "COMPUTE_DECISION",
          requestId,
          context
        });
      } catch {
        this.disposeWorker();
        finish(null);
      }
    });
  }
};
AIDecisionService = __decorateClass([
  Injectable({ providedIn: "root" }),
  __decorateParam(0, Optional()),
  __decorateParam(1, Optional()),
  __decorateParam(2, Optional())
], AIDecisionService);

// src/app/core/services/bot-player.service.ts
init_game_engine();
var BotPlayerService = class {
  aiDecisionService;
  constructor(aiDecisionService) {
    this.aiDecisionService = aiDecisionService ?? new AIDecisionService();
  }
  chooseMove(engine, difficulty, options) {
    const decision = this.decideMove(engine, difficulty, options);
    return decision ? decision.tokenIndex : -1;
  }
  decideMove(engine, difficulty, options) {
    if (!engine) return null;
    const dice = engine.dice;
    if (!isValidDiceValue(dice) || !engine.currentPlayer) return null;
    if (!engine.legalMoves(dice, engine.currentPlayer).length) return null;
    const context = this.aiDecisionService.createDecisionContext(engine, difficulty, options);
    return context ? this.aiDecisionService.decideSync(context) : null;
  }
};
BotPlayerService = __decorateClass([
  Injectable({ providedIn: "root" }),
  __decorateParam(0, Optional())
], BotPlayerService);

// audit/scripts/.tmp-p06-shard-runner.ts
init_dice_service();
init_ai_decision_engine();
init_lookahead_registry();
init_expectimax_engine();
init_expert_strategy();
init_simulation_engine();
init_ai_state_snapshot();
registerExpertStrategy(new ExpertStrategy());
registerLookaheadProvider(ExpectimaxEngine);
var ALL_COLORS = ["red", "green", "yellow", "blue"];
function createMulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 1831565813 >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2 - res;
}
function chiSquarePValueDf5(chiSq) {
  if (chiSq <= 0) return 1;
  const half = chiSq / 2;
  const term1 = erfc(Math.sqrt(half));
  const term2 = Math.sqrt(2 * chiSq / Math.PI) * Math.exp(-half) * (1 + chiSq / 3);
  return Math.max(0, Math.min(1, term1 + term2));
}
var CONFIGS_70K = [
  { id: "cfg-1-2p-classic", seed: 1001, matches: 1e4, playerCount: 2, mode: "classic", preset: "fair", diffs: ["easy", "hard"] },
  { id: "cfg-2-3p-classic", seed: 1002, matches: 1e4, playerCount: 3, mode: "classic", preset: "fair", diffs: ["easy", "medium", "hard"] },
  { id: "cfg-3-4p-classic", seed: 1003, matches: 1e4, playerCount: 4, mode: "classic", preset: "fair", diffs: ["easy", "medium", "hard", "hard"] },
  { id: "cfg-4-4p-mild", seed: 1004, matches: 1e4, playerCount: 4, mode: "advantage", preset: "mild", diffs: ["easy", "medium", "hard", "medium"] },
  { id: "cfg-5-4p-strong", seed: 1005, matches: 1e4, playerCount: 4, mode: "advantage", preset: "strong", diffs: ["easy", "medium", "hard", "hard"] },
  { id: "cfg-6-4p-custom", seed: 1006, matches: 1e4, playerCount: 4, mode: "advantage", preset: "custom", diffs: ["medium", "hard", "easy", "hard"] },
  { id: "cfg-7-2p-hard-mirror", seed: 1007, matches: 1e4, playerCount: 2, mode: "classic", preset: "fair", diffs: ["hard", "hard"] }
];
var task = process.argv[2];
var outPath = process.argv[3];
if (task.startsWith("match70k:")) {
  const idx = Number(task.split(":")[1]);
  const cfg = CONFIGS_70K[idx];
  const rng = createMulberry32(cfg.seed);
  const diceService = new DiceProbabilityService();
  diceService.setRandomSource(rng);
  const bot = new BotPlayerService();
  let completed = 0, stalled = 0, invalidMoves = 0, phantomTurns = 0, falseSafeSquareChoices = 0, invariantViolations = 0, maxTurnHistory = 0;
  for (let m = 0; m < cfg.matches; m++) {
    if (cfg.mode === "classic") diceService.setPreset("fair");
    else if (cfg.preset === "mild") diceService.setPreset("mild");
    else if (cfg.preset === "strong") diceService.setPreset("strong");
    else diceService.setCustomSixPercentages(40, 5);
    diceService.resetHistory();
    const seatDiffs = cfg.diffs.map((_, s) => cfg.diffs[(s + m) % cfg.diffs.length]);
    const matchColors = cfg.playerCount === 2 ? [ALL_COLORS[m % 4], ALL_COLORS[(m + 2) % 4]] : Array.from({ length: cfg.playerCount }, (_, s) => ALL_COLORS[(m + s) % 4]);
    const players = matchColors.map((color, s) => ({
      id: s + 1,
      name: `${color}-${s + 1}`,
      color,
      type: "computer",
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }));
    const engine = new GameEngine(3, true);
    engine.start(players);
    let rolls = 0;
    while (engine.phase !== "GAME_OVER" && rolls < 3e3) {
      const activeSeat = engine.currentPlayerIndex;
      const activePlayer = engine.currentPlayer;
      if (activePlayer.finished >= 4 || engine.ranking.includes(activePlayer.id)) phantomTurns++;
      const rolled = diceService.roll(activePlayer.color);
      rolls++;
      if (engine.evaluateRoll(rolled) === "SELECTING_TOKEN") {
        const legal = engine.legalMoves(rolled);
        const diff = seatDiffs[activeSeat];
        const chosen = legal.length === 1 ? legal[0] : bot.chooseMove(engine, diff, {
          diceConfig: diceService.config,
          simulationSeed: cfg.seed * 1e5 + m * 31 + rolls >>> 0
        });
        if (!legal.includes(chosen)) invalidMoves++;
        if (diff === "hard" && legal.length > 1) {
          const pos = activePlayer.tokens[chosen];
          const next = pos < 0 ? 0 : pos + rolled;
          if (next < 52) {
            const coord = engine.getCoordinate(activePlayer.color, next);
            if (coord && SAFE_SQUARES.has(`${coord[0]},${coord[1]}`)) {
              if (engine.previewCaptures(chosen, rolled, activePlayer).length > 0) falseSafeSquareChoices++;
            }
          }
        }
        const out = engine.move(chosen, rolled);
        engine.resolveTurn(rolled, out.captures, out.finished);
      }
      if (engine.history.length > maxTurnHistory) maxTurnHistory = engine.history.length;
      if (engine.history.length > MAX_TURN_HISTORY || new Set(engine.ranking).size !== engine.ranking.length) invariantViolations++;
    }
    if (engine.phase === "GAME_OVER" && engine.ranking.length === cfg.playerCount) completed++;
    else stalled++;
  }
  fs.writeFileSync(outPath, JSON.stringify({ id: cfg.id, seed: cfg.seed, attempted: cfg.matches, completed, stalled, invalidMoves, phantomTurns, falseSafeSquareChoices, invariantViolations, maxTurnHistory }));
} else if (task === "diff-and-dice") {
  const rng = createMulberry32(20260303);
  const dice = new DiceProbabilityService();
  dice.setRandomSource(rng);
  const presets = [
    { name: "fair", expectedBg6: 1 / 6, expectedRy6: 1 / 6 },
    { name: "mild", expectedBg6: 0.25, expectedRy6: 0.1 },
    { name: "strong", expectedBg6: 0.35, expectedRy6: 0.08 },
    { name: "custom-40-5", expectedBg6: 0.4, expectedRy6: 0.05 }
  ];
  const distributions = [];
  let totalRolls = 0;
  for (const p of presets) {
    for (const color of ALL_COLORS) {
      if (p.name === "custom-40-5") dice.setCustomSixPercentages(40, 5);
      else dice.setPreset(p.name);
      dice.resetHistory();
      const counts = [0, 0, 0, 0, 0, 0, 0];
      const N = 1e5;
      for (let i = 0; i < N; i++) {
        counts[dice.roll(color)]++;
        totalRolls++;
      }
      const p6 = color === "blue" || color === "green" ? p.expectedBg6 : p.expectedRy6;
      const pOther = (1 - p6) / 5;
      let chiSq = 0;
      for (let f = 1; f <= 6; f++) {
        const exp = N * (f === 6 ? p6 : pOther);
        chiSq += (counts[f] - exp) ** 2 / exp;
      }
      const pVal = chiSquarePValueDf5(chiSq);
      distributions.push({ preset: p.name, color, samples: N, chiSq: Number(chiSq.toFixed(4)), pValue: Number(pVal.toFixed(6)), pass: pVal >= 625e-6, maxHistoryLen: dice.history.length });
    }
  }
  dice.setPreset("strong");
  dice.config.advantage = false;
  for (let i = 0; i < 2e5; i++) {
    dice.roll("blue", [6]);
    totalRolls++;
  }
  const dRng = createMulberry32(990011);
  let statesChecked = 0, diceChecks = 0, mismatches = 0;
  let mIdx = 0;
  while (statesChecked < 52079) {
    const pCount = [2, 3, 4][mIdx % 3];
    mIdx++;
    const eng = new GameEngine(mIdx % 4 === 0 ? 0 : 3, true);
    eng.start(Array.from({ length: pCount }, (_, s) => ({
      id: s + 1,
      name: `P${s + 1}`,
      color: ALL_COLORS[(mIdx + s) % 4],
      type: "computer",
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    })));
    let steps = 0;
    while (eng.phase !== "GAME_OVER" && steps < 400 && statesChecked < 52079) {
      steps++;
      const snap = createAIStateSnapshot(eng);
      statesChecked++;
      for (let face = 1; face <= 6; face++) {
        diceChecks++;
        const d = face;
        const clone = new GameEngine(eng.maxConsecutiveSixes, eng.extraTurnOnCapture);
        clone.players = eng.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
        clone.currentPlayerIndex = eng.currentPlayerIndex;
        clone.phase = eng.phase;
        clone.dice = eng.dice;
        clone.consecutiveSixes = eng.consecutiveSixes;
        clone.ranking = [...eng.ranking];
        const authOutcome = clone.evaluateRoll(d);
        const simEval = SimulationEngine.evaluateRoll(snap, d);
        if (authOutcome !== simEval.outcome) mismatches++;
        if (authOutcome === "SELECTING_TOKEN") {
          const authLegal = clone.legalMoves(d);
          const simLegal = SimulationEngine.legalMoves(simEval.state, d);
          if (JSON.stringify(authLegal) !== JSON.stringify(simLegal)) mismatches++;
        }
      }
      const r = 1 + Math.floor(dRng() * 6);
      if (eng.evaluateRoll(r) === "SELECTING_TOKEN") {
        const lm = eng.legalMoves(r);
        const mv = lm[Math.floor(dRng() * lm.length)];
        const o = eng.move(mv, r);
        eng.resolveTurn(r, o.captures, o.finished);
      }
    }
  }
  fs.writeFileSync(outPath, JSON.stringify({
    dice1_8M: { totalRolls, all16Pass: distributions.every((d) => d.pass), maxHistoryObserved: Math.max(...distributions.map((d) => d.maxHistoryLen)) },
    differential: { statesChecked, diceChecks, mismatches }
  }));
} else if (task === "persistence10k") {
  const SEED = 20260202;
  const rng = createMulberry32(SEED);
  const diceService = new DiceProbabilityService();
  diceService.setRandomSource(rng);
  const bot = new BotPlayerService();
  const modes = [
    { gameMode: "classic", preset: "strong" },
    { gameMode: "advantage", preset: "mild" },
    { gameMode: "advantage", preset: "strong" },
    { gameMode: "advantage", preset: "custom" }
  ];
  const diffs = ["easy", "medium", "hard"];
  let matchesCompleted = 0, roundTripsPassed = 0, roundTripsFailed = 0;
  for (let m = 0; m < 1e4; m++) {
    const pCount = [2, 3, 4][m % 3];
    const modeSpec = modes[m % 4];
    const diff = diffs[m % 3];
    if (modeSpec.gameMode === "classic") diceService.setPreset("fair");
    else if (modeSpec.preset === "mild") diceService.setPreset("mild");
    else if (modeSpec.preset === "strong") diceService.setPreset("strong");
    else diceService.setCustomSixPercentages(42, 11);
    diceService.resetHistory();
    const players = Array.from({ length: pCount }, (_, idx) => ({
      id: idx + 1,
      name: `P${idx + 1}`,
      color: ALL_COLORS[(m + idx) % 4],
      type: idx === 0 ? "human" : "computer",
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }));
    const config = {
      players: players.map((p) => ({ id: p.id, name: p.name, color: p.color, type: p.type })),
      gameMode: modeSpec.gameMode,
      advantagePreset: modeSpec.preset,
      difficulty: diff,
      maxConsecutiveSixes: m % 5 === 0 ? 0 : 3,
      extraTurnOnCapture: true,
      ...modeSpec.preset === "custom" ? { customProbabilities: { blueGreenSixPercent: 42, redYellowSixPercent: 11 } } : {}
    };
    let engine = new GameEngine(config.maxConsecutiveSixes, true);
    engine.start(players);
    let rev = 1, turn = 0, nextCp = 1 + Math.floor(rng() * 14);
    const checkpoint = (phase, pendingRoll) => {
      const snap = {
        version: 2,
        sessionId: `sim-p06-${m + 1}`,
        revision: rev++,
        metadata: { createdAt: 171e10, updatedAt: 171e10 + turn * 100, ...phase === "GAME_OVER" ? { completedAt: 171e10 + turn * 100 } : {} },
        configuration: config,
        engine: {
          players: engine.players.map((p) => ({ ...p, tokens: [...p.tokens] })),
          currentPlayerIndex: engine.currentPlayerIndex,
          phase,
          dice: phase === "SELECTING_TOKEN" ? engine.dice : null,
          consecutiveSixes: engine.consecutiveSixes,
          ranking: [...engine.ranking],
          history: engine.history,
          ...pendingRoll ? { pendingRoll } : {},
          stats: { ...engine.stats }
        },
        presentation: { diceDisplayByPlayer: [[engine.currentPlayer.id, engine.dice ?? pendingRoll?.dice ?? 1]] }
      };
      const val = validatePersistedGameV2(JSON.parse(JSON.stringify(snap)));
      if (!val.valid) {
        roundTripsFailed++;
        return;
      }
      const v2 = val.state;
      const hyd = new GameEngine(v2.configuration.maxConsecutiveSixes, v2.configuration.extraTurnOnCapture);
      hyd.players = v2.engine.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
      hyd.currentPlayerIndex = v2.engine.currentPlayerIndex;
      hyd.phase = v2.engine.phase;
      hyd.dice = v2.engine.dice;
      hyd.consecutiveSixes = v2.engine.consecutiveSixes;
      hyd.ranking = [...v2.engine.ranking];
      hyd.history = v2.engine.history;
      hyd.stats = { ...v2.engine.stats };
      roundTripsPassed++;
      engine = hyd;
    };
    while (engine.phase !== "GAME_OVER" && turn < 3e3) {
      turn++;
      const doCp = turn >= nextCp;
      const ap = engine.currentPlayer;
      const rolled = diceService.roll(ap.color);
      if (doCp) {
        if (turn % 3 === 0) checkpoint("WAITING_FOR_ROLL");
        else if (turn % 3 === 1) checkpoint("WAITING_FOR_ROLL", { playerId: ap.id, dice: rolled });
        nextCp = turn + 10 + Math.floor(rng() * 14);
      }
      if (engine.evaluateRoll(rolled) === "SELECTING_TOKEN") {
        if (doCp && turn % 3 === 2) checkpoint("SELECTING_TOKEN");
        const lm = engine.legalMoves(rolled);
        const ch = lm.length === 1 ? lm[0] : bot.chooseMove(engine, diff, { diceConfig: diceService.config, simulationSeed: SEED + m * 97 + turn >>> 0 });
        const o = engine.move(ch, rolled);
        engine.resolveTurn(rolled, o.captures, o.finished);
      }
    }
    if (engine.phase === "GAME_OVER") {
      checkpoint("GAME_OVER");
      matchesCompleted++;
    }
  }
  fs.writeFileSync(outPath, JSON.stringify({ matchesAttempted: 1e4, matchesCompleted, roundTripsPassed, roundTripsFailed }));
}
