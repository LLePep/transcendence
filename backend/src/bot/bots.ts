import type { BotWorldState } from "./WorldState.js";

export type BotDifficulty = "beginner" | "intermediate" | "expert";

export interface BotMoveDecision {
  moveX: -1 | 0 | 1;
  moveY: -1 | 0 | 1;
}

export interface BotBrain {
  decide(world: BotWorldState, nowMs: number): BotMoveDecision;
}

export function sanitizeBotDifficulty(value: unknown): BotDifficulty {
  if (value === "intermediate" || value === "expert") {
    return value;
  }
  return "beginner";
}

interface PatrolState {
  direction: -1 | 1 | null;
  lastSwitchMs: number;
  pausedUntilMs: number;
}

function createPatrolState(): PatrolState {
  return { direction: null, lastSwitchMs: 0, pausedUntilMs: 0 };
}

function resetPatrolState(state: PatrolState): void {
  state.direction = null;
  state.lastSwitchMs = 0;
  state.pausedUntilMs = 0;
}

function patrolHorizontal(
  world: BotWorldState,
  nowMs: number,
  state: PatrolState,
  switchIntervalMs: number,
  wallMargin: number,
  pauseMs: number
): -1 | 0 | 1 {
  const self = world.getSelf();
  if (!self || !self.alive || world.phase !== "playing") {
    resetPatrolState(state);
    return 0;
  }

  // Initialize lazily on the first playing tick, heading away from the nearest side wall.
  if (state.direction === null) {
    state.direction = self.x > world.arena.width / 2 ? -1 : 1;
    state.lastSwitchMs = nowMs;
    return state.direction;
  }

  if (state.pausedUntilMs > 0) {
    if (nowMs < state.pausedUntilMs) {
      return 0;
    }
    // Count the next patrol leg from when movement resumes after the turn pause.
    state.pausedUntilMs = 0;
    state.lastSwitchMs = nowMs;
  }

  let switched = false;
  if (self.x <= wallMargin && state.direction === -1) {
    state.direction = 1;
    switched = true;
  } else if (self.x >= world.arena.width - wallMargin && state.direction === 1) {
    state.direction = -1;
    switched = true;
  } else if (nowMs - state.lastSwitchMs >= switchIntervalMs) {
    state.direction = state.direction === 1 ? -1 : 1;
    switched = true;
  }

  if (switched) {
    state.lastSwitchMs = nowMs;
    if (pauseMs > 0) {
      state.pausedUntilMs = nowMs + pauseMs;
      return 0;
    }
  }

  return state.direction;
}

/**
 * Beginner bot (NOVA): slow left/right patrol with short pauses at turns.
 */
export class BeginnerBot implements BotBrain {
  private patrol = createPatrolState();

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 1300, 55, 250);
    return { moveX, moveY: 0 };
  }
}

/**
 * Intermediate bot (ORION): continuous left/right patrol without pauses.
 */
export class IntermediateBot implements BotBrain {
  private patrol = createPatrolState();

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 950, 50, 0);
    return { moveX, moveY: 0 };
  }
}

/**
 * Expert bot (ATLAS): fast left/right strafing adapted to wall proximity.
 */
export class ExpertBot implements BotBrain {
  private patrol = createPatrolState();

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 650, 45, 0);
    return { moveX, moveY: 0 };
  }
}

const BOT_LABELS: Record<BotDifficulty, string> = {
  beginner: "Nova",
  intermediate: "Orion",
  expert: "Atlas",
};

export function createBotBrain(difficulty: BotDifficulty): { brain: BotBrain; botName: string } {
  switch (difficulty) {
    case "intermediate":
      return { brain: new IntermediateBot(), botName: BOT_LABELS.intermediate };
    case "expert":
      return { brain: new ExpertBot(), botName: BOT_LABELS.expert };
    case "beginner":
    default:
      return { brain: new BeginnerBot(), botName: BOT_LABELS.beginner };
  }
}
