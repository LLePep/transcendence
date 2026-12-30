import type { Shape } from "../game/spells/types.js";
import type { SpellInfo, StateEntity } from "../game/types.js";
import type { BotWorldState, ObservedPlayer } from "./WorldState.js";

export type BotDifficulty = "beginner" | "intermediate" | "expert";

export interface BotMoveDecision {
  moveX: -1 | 0 | 1;
  moveY: -1 | 0 | 1;
}

export type BotSpellAction =
  | { type: "start"; slot: number }
  | { type: "release" }
  | { type: "cancel" };

export interface BotDecision extends BotMoveDecision {
  aim?: { x: number; y: number } | null;
  attack?: boolean;
  spell?: BotSpellAction | null;
}

export interface BotBrain {
  decide(world: BotWorldState, nowMs: number): BotDecision;
}

export function sanitizeBotDifficulty(value: unknown): BotDifficulty {
  if (value === "intermediate" || value === "expert") {
    return value;
  }
  return "beginner";
}

interface BotConfig {
  loadout: string[];
  reactionMs: number;
  attackDelayMs: number;
  spellPauseMs: number;
  aimJitterPx: number;
  leadFactor: number;
  dodgeWeight: number;
  strafeWeight: number;
  preferredRange: number;
  arrowChance: number;
  useFireball: boolean;
  useTeleport: boolean;
  usePoisonFlask: boolean;
  useSlowField: boolean;
  useHaste: boolean;
  useWall: boolean;
}

const DIFFICULTY_CONFIG: Record<BotDifficulty, BotConfig> = {
  beginner: {
    loadout: ["haste_potion", "arrow", "slow_field"],
    reactionMs: 380,
    attackDelayMs: 1450,
    spellPauseMs: 1400,
    aimJitterPx: 26,
    leadFactor: 0,
    dodgeWeight: 0.15,
    strafeWeight: 0.15,
    preferredRange: 54,
    arrowChance: 0,
    useFireball: false,
    useTeleport: false,
    usePoisonFlask: false,
    useSlowField: false,
    useHaste: true,
    useWall: false,
  },
  intermediate: {
    loadout: ["arrow", "poison_flask", "slow_field"],
    reactionMs: 170,
    attackDelayMs: 750,
    spellPauseMs: 900,
    aimJitterPx: 18,
    leadFactor: 0.4,
    dodgeWeight: 0.7,
    strafeWeight: 0.55,
    preferredRange: 175,
    arrowChance: 0.75,
    useFireball: true,
    useTeleport: false,
    usePoisonFlask: true,
    useSlowField: true,
    useHaste: false,
    useWall: false,
  },
  expert: {
    loadout: ["fireball", "wall", "teleport"],
    reactionMs: 95,
    attackDelayMs: 220,
    spellPauseMs: 650,
    aimJitterPx: 12,
    leadFactor: 0.8,
    dodgeWeight: 0.9,
    strafeWeight: 0.8,
    preferredRange: 195,
    arrowChance: 1.0,
    useFireball: true,
    useTeleport: true,
    usePoisonFlask: true,
    useSlowField: true,
    useHaste: true,
    useWall: true,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toAxis(value: number, threshold = 0.32): -1 | 0 | 1 {
  if (value > threshold) return 1;
  if (value < -threshold) return -1;
  return 0;
}

function findSpell(world: BotWorldState, spellId: string): SpellInfo | undefined {
  return world.spells.find((s) => s.id === spellId);
}

function isSpellReady(self: ObservedPlayer, spell: SpellInfo | undefined): spell is SpellInfo {
  return Boolean(spell && (self.cooldowns[spell.slot] ?? 1) === 0);
}

function getCircleRadius(shape: Shape, fallback: number): number {
  return shape.kind === "circle" ? shape.radius : fallback;
}

function isHazardEntity(e: StateEntity, selfId: string): boolean {
  return (
    e.visual === "fire_zone" ||
    e.visual === "poison_zone" ||
    (e.visual === "slow_field" && e.ownerId !== selfId)
  );
}

function isNearHazardZone(x: number, y: number, selfId: string, entities: StateEntity[]): boolean {
  for (const e of entities) {
    if (!isHazardEntity(e, selfId)) continue;
    const dangerRadius = getCircleRadius(e.shape, 45) + 26;
    if (Math.hypot(x - e.x, y - e.y) < dangerRadius) return true;
  }
  return false;
}

/**
 * Computes a steering vector pushing the bot away from hazard zones (fire, poison, slow),
 * incoming enemy projectiles, and arena walls.
 */
function computeDodgeVector(
  self: ObservedPlayer,
  world: BotWorldState
): { x: number; y: number; inImmediateDanger: boolean } {
  let dx = 0;
  let dy = 0;
  let inImmediateDanger = false;

  for (const e of world.entities) {
    const relX = self.x - e.x;
    const relY = self.y - e.y;
    const dist = Math.hypot(relX, relY);

    if (isHazardEntity(e, self.id)) {
      const safeRadius = getCircleRadius(e.shape, 45) + world.rules.playerHalf + 24;
      if (dist < safeRadius) {
        inImmediateDanger = true;
        const nx = dist > 0.01 ? relX / dist : 1;
        const ny = dist > 0.01 ? relY / dist : 0;
        const strength = (safeRadius - dist) / safeRadius;
        dx += nx * (1.8 + strength);
        dy += ny * (1.8 + strength);
      }
      continue;
    }

    if (
      (e.visual !== "arrow" && e.visual !== "fireball") ||
      e.ownerId === self.id ||
      (e.dirX === 0 && e.dirY === 0)
    ) {
      continue;
    }

    // Project bot position onto projectile forward ray
    const along = relX * e.dirX + relY * e.dirY;
    if (along < -12 || along > 260) continue;

    const perp = relX * -e.dirY + relY * e.dirX;
    const dangerWidth = getCircleRadius(e.shape, 8) + world.rules.playerHalf + 28;
    if (Math.abs(perp) < dangerWidth) {
      inImmediateDanger = true;
      const side = perp >= 0 ? 1 : -1;
      dx += -e.dirY * side * 2.0;
      dy += e.dirX * side * 2.0;
    }
  }

  // Soft wall repulsion to avoid corner traps
  const margin = 44;
  if (self.x < margin) dx += (margin - self.x) / margin;
  if (self.x > world.arena.width - margin) dx -= (self.x - (world.arena.width - margin)) / margin;
  if (self.y < margin) dy += (margin - self.y) / margin;
  if (self.y > world.arena.height - margin) dy -= (self.y - (world.arena.height - margin)) / margin;

  return { x: dx, y: dy, inImmediateDanger };
}

function computePredictedAim(
  self: ObservedPlayer,
  enemy: ObservedPlayer,
  projectileSpeed: number,
  leadFactor: number,
  world: BotWorldState
): { x: number; y: number } {
  if (leadFactor <= 0 || projectileSpeed <= 0) {
    return { x: enemy.x, y: enemy.y };
  }
  const dist = Math.hypot(enemy.x - self.x, enemy.y - self.y);
  const travelSec = clamp((dist / projectileSpeed) * leadFactor, 0, 0.45);
  return {
    x: clamp(enemy.x + enemy.vx * travelSec, 24, world.arena.width - 24),
    y: clamp(enemy.y + enemy.vy * travelSec, 24, world.arena.height - 24),
  };
}

/**
 * Shared configurable AI brain driven exclusively by BotWorldState events.
 */
class ArenaBot implements BotBrain {
  private lastDecisionMs = 0;
  private lastAttackMs = 0;
  private nextSpellAllowedMs = 0;
  private cachedDecision: BotDecision = { moveX: 0, moveY: 0, aim: null };
  private strafeSign: 1 | -1 = 1;
  private lastStrafeFlipMs = 0;
  private aimOffset = { x: 0, y: 0 };
  private lastAimOffsetMs = 0;
  private pendingCastUntilMs = 0;
  private teleportTarget: { x: number; y: number } | null = null;

  constructor(private readonly config: BotConfig) {}

  private withAimJitter(point: { x: number; y: number }, world: BotWorldState): { x: number; y: number } {
    if (this.config.aimJitterPx <= 0) return point;
    return {
      x: clamp(point.x + this.aimOffset.x, 24, world.arena.width - 24),
      y: clamp(point.y + this.aimOffset.y, 24, world.arena.height - 24),
    };
  }

  decide(world: BotWorldState, nowMs: number): BotDecision {
    const self = world.getSelf();
    const nearest = world.getNearestEnemy();

    if (!self || !self.alive || world.phase !== "playing") {
      this.lastDecisionMs = 0;
      this.lastAttackMs = 0;
      this.nextSpellAllowedMs = 0;
      this.pendingCastUntilMs = 0;
      this.teleportTarget = null;
      this.cachedDecision = {
        moveX: 0,
        moveY: 0,
        aim: nearest ? { x: nearest.enemy.x, y: nearest.enemy.y } : null,
      };
      return this.cachedDecision;
    }

    // Periodically refresh subtle human-like aim inaccuracy instead of pixel-perfect tracking
    if (this.config.aimJitterPx > 0 && nowMs - this.lastAimOffsetMs >= 480) {
      this.lastAimOffsetMs = nowMs;
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * this.config.aimJitterPx;
      this.aimOffset = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }

    // While actively channeling a spell, always evaluate release/cancel at full tick precision
    if (!self.channel && this.config.reactionMs > 0 && nowMs - this.lastDecisionMs < this.config.reactionMs) {
      return {
        moveX: this.cachedDecision.moveX,
        moveY: this.cachedDecision.moveY,
        aim: this.cachedDecision.aim,
      };
    }
    this.lastDecisionMs = nowMs;

    if (nowMs - this.lastStrafeFlipMs > 1400) {
      this.lastStrafeFlipMs = nowMs;
      this.strafeSign = this.strafeSign === 1 ? -1 : 1;
    }

    if (!nearest) {
      this.cachedDecision = { moveX: 0, moveY: 0 };
      return this.cachedDecision;
    }

    const { enemy, distance, dx, dy } = nearest;
    const meleeReach =
      world.rules.hitOffset + world.rules.hitRadius + world.rules.playerHalf - 4;
    const dodge = computeDodgeVector(self, world);

    // 1. Handle active spell channel (aim + release/cancel before overcharge)
    if (self.channel) {
      this.pendingCastUntilMs = 0;
      const spellId = self.channel.spellId;
      const spell = findSpell(world, spellId);
      const isTeleport = spellId === "teleport";
      const isInstant = spellId === "haste_potion";
      const isWall = spellId === "wall";
      const speed =
        spellId === "fireball" ? 500 : spellId === "poison_flask" ? 600 : 900;
      const aim = isTeleport
        ? (this.teleportTarget ?? { x: enemy.x, y: enemy.y })
        : isWall || isInstant
          ? { x: enemy.x, y: enemy.y }
          : this.withAimJitter(
              computePredictedAim(self, enemy, speed, this.config.leadFactor, world),
              world
            );

      const desiredRange = isInstant
        ? 0
        : isTeleport
          ? Math.hypot(aim.x - self.x, aim.y - self.y)
          : isWall
            ? clamp(distance * 0.45, spell?.minRange ?? 80, 140)
            : clamp(distance + 12, spell?.minRange ?? 100, spell?.maxRange ?? 450);

      let spellAction: BotSpellAction | null = null;
      const maxSafeTicks = (spell?.maxTicks ?? self.channel.maxTicks) - 4;
      const fullTicks = spell?.fullTicks ?? 30;

      if (!isTeleport && !isInstant && !isWall && distance <= meleeReach && self.channel.ticks < 8) {
        spellAction = { type: "cancel" };
        this.nextSpellAllowedMs = nowMs + this.config.spellPauseMs;
      } else if (
        isInstant ||
        self.channel.ticks >= maxSafeTicks ||
        self.channel.ticks >= fullTicks ||
        (self.channel.ticks >= 2 && self.channel.range >= desiredRange)
      ) {
        spellAction = { type: "release" };
        this.nextSpellAllowedMs = nowMs + this.config.spellPauseMs;
        if (isTeleport) this.teleportTarget = null;
      }

      const moveX = toAxis(dodge.x * this.config.dodgeWeight);
      const moveY = toAxis(dodge.y * this.config.dodgeWeight);
      this.cachedDecision = { moveX, moveY, aim, spell: spellAction };
      return this.cachedDecision;
    }

    // 2. Movement: combine combat spacing, strafe, and danger avoidance
    const dirX = distance > 0.01 ? dx / distance : 1;
    const dirY = distance > 0.01 ? dy / distance : 0;

    const arrowSpell = findSpell(world, "arrow");
    const fireballSpell = findSpell(world, "fireball");
    const teleportSpell = findSpell(world, "teleport");
    const poisonSpell = findSpell(world, "poison_flask");
    const slowSpell = findSpell(world, "slow_field");
    const hasteSpell = findSpell(world, "haste_potion");
    const wallSpell = findSpell(world, "wall");

    const hasRangedReady =
      (this.config.arrowChance > 0 && isSpellReady(self, arrowSpell)) ||
      (this.config.useFireball && isSpellReady(self, fireballSpell)) ||
      (this.config.usePoisonFlask && isSpellReady(self, poisonSpell));
    const targetDist =
      !hasRangedReady || enemy.hp <= world.rules.attackDamage
        ? meleeReach - 10
        : this.config.preferredRange;

    let moveGoalX = 0;
    let moveGoalY = 0;
    if (distance > targetDist + 24) {
      moveGoalX += dirX;
      moveGoalY += dirY;
    } else if (distance < targetDist - 28 && targetDist > meleeReach) {
      moveGoalX -= dirX * 0.85;
      moveGoalY -= dirY * 0.85;
    }

    // Perpendicular strafe to stay harder to hit
    moveGoalX += -dirY * this.strafeSign * this.config.strafeWeight;
    moveGoalY += dirX * this.strafeSign * this.config.strafeWeight;

    const totalX = moveGoalX + dodge.x * this.config.dodgeWeight;
    const totalY = moveGoalY + dodge.y * this.config.dodgeWeight;
    const moveX = toAxis(totalX);
    const moveY = toAxis(totalY);

    // 3. Decide melee attack or spell cast
    const aim = this.withAimJitter(
      computePredictedAim(self, enemy, 900, this.config.leadFactor, world),
      world
    );

    if (
      distance <= meleeReach &&
      self.attackCooldown === 0 &&
      nowMs - this.lastAttackMs >= this.config.attackDelayMs
    ) {
      this.lastAttackMs = nowMs;
      this.cachedDecision = { moveX, moveY, aim: { x: enemy.x, y: enemy.y }, attack: true };
      return this.cachedDecision;
    }

    // Avoid spamming spell:start while waiting for server state or human spell pause
    if (nowMs >= this.pendingCastUntilMs && nowMs >= this.nextSpellAllowedMs) {
      let chosenSpell: SpellInfo | null = null;
      let chosenAim = aim;

      // Expert defensive/aggressive teleport
      if (this.config.useTeleport && isSpellReady(self, teleportSpell)) {
        if (dodge.inImmediateDanger || (self.hp <= 35 && distance < 95)) {
          const escapeX = clamp(
            self.x + (dodge.x !== 0 ? Math.sign(dodge.x) : -dirX) * 200,
            48,
            world.arena.width - 48
          );
          const escapeY = clamp(
            self.y + (dodge.y !== 0 ? Math.sign(dodge.y) : -dirY) * 200,
            48,
            world.arena.height - 48
          );
          if (
            Math.hypot(escapeX - self.x, escapeY - self.y) >= teleportSpell.minRange &&
            !isNearHazardZone(escapeX, escapeY, self.id, world.entities)
          ) {
            chosenSpell = teleportSpell;
            chosenAim = { x: escapeX, y: escapeY };
            this.teleportTarget = chosenAim;
          }
        } else if (distance > 230 && enemy.hp <= 30 && self.hp >= 60) {
          const gapX = clamp(enemy.x - dirX * 36, 48, world.arena.width - 48);
          const gapY = clamp(enemy.y - dirY * 36, 48, world.arena.height - 48);
          if (!isNearHazardZone(gapX, gapY, self.id, world.entities)) {
            chosenSpell = teleportSpell;
            chosenAim = { x: gapX, y: gapY };
            this.teleportTarget = chosenAim;
          }
        }
      }

      if (
        !chosenSpell &&
        this.config.useWall &&
        isSpellReady(self, wallSpell) &&
        (dodge.inImmediateDanger || (self.hp <= 50 && distance < 170))
      ) {
        chosenSpell = wallSpell;
        chosenAim = { x: enemy.x, y: enemy.y };
      }

      if (
        !chosenSpell &&
        this.config.useHaste &&
        isSpellReady(self, hasteSpell) &&
        (distance > 180 || dodge.inImmediateDanger)
      ) {
        chosenSpell = hasteSpell;
      }

      if (
        !chosenSpell &&
        this.config.useSlowField &&
        isSpellReady(self, slowSpell) &&
        distance >= 90 &&
        distance <= slowSpell.maxRange - 20
      ) {
        chosenSpell = slowSpell;
        chosenAim = computePredictedAim(self, enemy, 700, this.config.leadFactor, world);
      }

      if (
        !chosenSpell &&
        this.config.usePoisonFlask &&
        isSpellReady(self, poisonSpell) &&
        distance >= 105 &&
        distance <= poisonSpell.maxRange - 20
      ) {
        chosenSpell = poisonSpell;
        chosenAim = computePredictedAim(self, enemy, 600, this.config.leadFactor, world);
      }

      if (
        !chosenSpell &&
        this.config.useFireball &&
        isSpellReady(self, fireballSpell) &&
        distance >= 95 &&
        distance <= fireballSpell.maxRange - 20
      ) {
        chosenSpell = fireballSpell;
        chosenAim = computePredictedAim(self, enemy, 500, this.config.leadFactor, world);
      }

      if (
        !chosenSpell &&
        this.config.arrowChance > 0 &&
        isSpellReady(self, arrowSpell) &&
        distance >= 115 &&
        distance <= arrowSpell.maxRange - 20 &&
        Math.random() <= this.config.arrowChance
      ) {
        chosenSpell = arrowSpell;
        chosenAim = computePredictedAim(self, enemy, 900, this.config.leadFactor, world);
      }

      if (chosenSpell) {
        this.pendingCastUntilMs = nowMs + 250;
        this.cachedDecision = {
          moveX,
          moveY,
          aim: chosenAim,
          spell: { type: "start", slot: chosenSpell.slot },
        };
        return this.cachedDecision;
      }
    }

    this.cachedDecision = { moveX, moveY, aim };
    return this.cachedDecision;
  }
}

/** Beginner bot (NOVA): slow reactions, melee + occasional arrow, minimal dodging. */
export class BeginnerBot extends ArenaBot {
  constructor() {
    super(DIFFICULTY_CONFIG.beginner);
  }
}

/** Intermediate bot (ORION): active spacing, arrow + fireball, dodges fire and projectiles. */
export class IntermediateBot extends ArenaBot {
  constructor() {
    super(DIFFICULTY_CONFIG.intermediate);
  }
}

/** Expert bot (ATLAS): predictive aim, full loadout including teleport, strong dodging. */
export class ExpertBot extends ArenaBot {
  constructor() {
    super(DIFFICULTY_CONFIG.expert);
  }
}

const BOT_LABELS: Record<BotDifficulty, string> = {
  beginner: "Nova",
  intermediate: "Orion",
  expert: "Atlas",
};

export function createBotBrain(difficulty: BotDifficulty): {
  brain: BotBrain;
  botName: string;
  loadout: string[];
} {
  switch (difficulty) {
    case "intermediate":
      return {
        brain: new IntermediateBot(),
        botName: BOT_LABELS.intermediate,
        loadout: DIFFICULTY_CONFIG.intermediate.loadout,
      };
    case "expert":
      return {
        brain: new ExpertBot(),
        botName: BOT_LABELS.expert,
        loadout: DIFFICULTY_CONFIG.expert.loadout,
      };
    case "beginner":
    default:
      return {
        brain: new BeginnerBot(),
        botName: BOT_LABELS.beginner,
        loadout: DIFFICULTY_CONFIG.beginner.loadout,
      };
  }
}
