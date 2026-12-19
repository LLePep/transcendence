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

function patrolHorizontal(
  world: BotWorldState,
  nowMs: number,
  state: { direction: -1 | 1; lastSwitchMs: number; pausedUntilMs: number },
  switchIntervalMs: number,
  wallMargin: number,
  pauseMs: number
): -1 | 0 | 1 {
  const self = world.getSelf();
  if (!self) return 0;

  if (pauseMs > 0 && nowMs < state.pausedUntilMs) {
    return 0;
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
 * Beginner bot: slow left/right patrol with short pauses at turns.
 */
export class BeginnerBot implements BotBrain {
  private patrol = { direction: -1 as -1 | 1, lastSwitchMs: 0, pausedUntilMs: 0 };

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const self = world.getSelf();
    if (!self || !self.alive || world.phase !== "playing") {
      return { moveX: 0, moveY: 0 };
    }
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 1300, 100, 250);
    return { moveX, moveY: 0 };
  }
}

/**
 * Intermediate bot: continuous left/right patrol without pauses.
 */
export class IntermediateBot implements BotBrain {
  private patrol = { direction: -1 as -1 | 1, lastSwitchMs: 0, pausedUntilMs: 0 };

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const self = world.getSelf();
    if (!self || !self.alive || world.phase !== "playing") {
      return { moveX: 0, moveY: 0 };
    }
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 950, 80, 0);
    return { moveX, moveY: 0 };
  }
}

/**
 * Expert bot: fast left/right strafing adapted to wall proximity.
 */
export class ExpertBot implements BotBrain {
  private patrol = { direction: -1 as -1 | 1, lastSwitchMs: 0, pausedUntilMs: 0 };

  decide(world: BotWorldState, nowMs: number): BotMoveDecision {
    const self = world.getSelf();
    if (!self || !self.alive || world.phase !== "playing") {
      return { moveX: 0, moveY: 0 };
    }
    const moveX = patrolHorizontal(world, nowMs, this.patrol, 650, 60, 0);
    return { moveX, moveY: 0 };
  }
}

const BOT_LABELS: Record<BotDifficulty, string> = {
  beginner: "NOVA",
  intermediate: "ORION",
  expert: "ATLAS",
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
