import { ARENA_HEIGHT, ARENA_WIDTH, PLAYER_HALF, PLAYER_SPEED, TICK_RATE } from "../shared/constants.js";
import { stepEntity } from "../shared/movement.js";
import type { MoveInputLike } from "../shared/movement.js";
import { collectEliminations, meleeDamages, resolveAttacks } from "./combat.js";
import {
    ATTACK_COOLDOWN_TICKS,
    ATTACK_DAMAGE,
    CHANNEL_MOVE_SCALE,
    COUNTDOWN_TICKS,
    HIT_OFFSET,
    HIT_RADIUS,
    MAX_HP,
    MAX_ROUNDS,
    MATCH_MIN_PLAYERS,
    ROUND_DURATION_TICKS,
    ROUNDS_TO_WIN,
    SPAWN_POINTS,
} from "./constants.js";
import { facingFromAim, facingFromInput, facingTowards } from "./facing.js";
import { buildMatchResult, checkMatchEnd, rankSurvivors } from "./outcome.js";
import { endRound, isSeriesOver, rankSeries, startNextRound } from "./rounds.js";
import type {
    ClockSnapshot,
    EliminationEvent,
    EntitiesSnapshot,
    Fighter,
    MatchInfo,
    MatchState,
    PlayerSeat,
    StateChannel,
    StateEntity,
    StatePlayer,
    TickEvents,
    Vec2
} from "./types.js";
import { DEFAULT_LOADOUT, getSpell } from "./spells/catalog.js";
import { aimPoint, applyOutput, emptyOutput } from "./spells/effects.js";
import { castContext, processSpellRequests, tickSpellTimers } from "./spells/channel.js";
import { effectiveInput, tickStatuses } from "./spells/status.js";
import { blockFighters } from "./spells/walls.js";
import { stepEntities } from "./spells/entities.js";

export function createMatch(id: string, seats: PlayerSeat[]): MatchState {
    if (seats.length > SPAWN_POINTS.length)
        throw new Error("Too many players");
    const center: Vec2 = { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
    const fighters = new Map<string, Fighter>();
    const roundWins: Record<string, number> = {};
    for (let i = 0; i < seats.length; i++) {
        const seat = seats[i];
        const point = SPAWN_POINTS[i];
        roundWins[seat.id] = 0;
        fighters.set(seat.id, {
            id: seat.id,
            userId: seat.userId,
            username: seat.username,
            x: point.x,
            y: point.y,
            vx: 0,
            vy: 0,
            input: { moveX: 0, moveY: 0 },
            facing: facingTowards(point, center),
            hp: MAX_HP,
            alive: true,
            lastAttackTick: null,
            attackRequested: false,
            kills: 0,
            score: 0,
            eliminatedAtTick: null,
            placement: null,
            forfeited: false,
            isBot: Boolean(seat.isBot),
            aim: null,
            loadout: seat.loadout ? [...seat.loadout] : [...DEFAULT_LOADOUT],
            cooldownLeft: seat.loadout ? seat.loadout.map(() => 0) : DEFAULT_LOADOUT.map(() => 0),
            channel: null,
            spellRequest: { startSlot: null, release: false, cancel: false },
            statuses: [],
        });
    }
    return {
        id: id,
        gameMode: seats.some((s) => s.isBot) ? "AI" : "ARENA",
        phase: "waiting",
        tick: 0,
        countdownLeft: COUNTDOWN_TICKS,
        fighters: fighters,
        round: 1,
        roundWins: roundWins,
        elapsedTicks: 0,
        roundsToWin: seats.length > 2 ? 1 : ROUNDS_TO_WIN,
        maxRounds: seats.length > 2 ? 1 : MAX_ROUNDS,
        entities: [],
        nextEntityId: 1,
    };
}

export function canStart(match: MatchState): boolean {
    return match.fighters.size >= MATCH_MIN_PLAYERS;
}

export function setInput(match: MatchState, playerId: string, input: MoveInputLike): void {
    const f = match.fighters.get(playerId);
    if (!f || !f.alive)
        return;
    f.input = input;
}

export function setAim(match: MatchState, playerId: string, point: Vec2): void {
    const f = match.fighters.get(playerId);
    if (match.phase === "ended")
        return;
    if (!f || !f.alive)
        return;
    f.aim = point;
}

export function requestAttack(match: MatchState, playerId: string): void {
    const f = match.fighters.get(playerId);
    if (match.phase !== "playing")
        return;
    if (!f || !f.alive)
        return;
    f.attackRequested = true;
}

export function forfeit(match: MatchState, playerId: string): EliminationEvent | null {
    const leaver = match.fighters.get(playerId);
    if (!leaver)
        return null;
    if (match.phase === "ended")
        return null;
    leaver.forfeited = true;
    if (!leaver.alive)
        return null;
    let aliveBefore = 0;
    for (const f of match.fighters.values()) {
        if (f.alive) {
            aliveBefore++;
        }
    }
    leaver.alive = false;
    leaver.channel = null;
    leaver.placement = aliveBefore;
    leaver.eliminatedAtTick = match.tick;
    return {
        playerId: leaver.id,
        by: [],
        placement: leaver.placement,
    };
}

export function snapshotState(match: MatchState): Record<string, StatePlayer> {
    const out: Record<string, StatePlayer> = {};
    for (const f of match.fighters.values()) {
        if (!f.alive)
            continue;
        let channel: StateChannel | null = null;
        if (f.channel !== null) {
            const ctx = castContext(f, f.channel);
            const p = aimPoint(ctx);
            channel = {
                spellId: f.channel.spellId,
                slot: f.channel.slot,
                range: ctx.range,
                aimX: p.x,
                aimY: p.y,
                ticks: f.channel.ticks,
                maxTicks: getSpell(f.channel.spellId).charge.maxTicks,
            };
        }
        out[f.id] = {
            x: f.x,
            y: f.y,
            hp: f.hp,
            facingX: f.facing.x,
            facingY: f.facing.y,
            channel: channel,
            cooldowns: [...f.cooldownLeft],
            vx: f.vx,
            vy: f.vy,
            attackCooldown: attackCooldownLeft(f, match.tick),
            statuses: f.statuses.map((st) => st.def.kind === "speed" ? { kind: st.def.kind, left: st.left, factor: st.def.factor } : { kind: st.def.kind, left: st.left }),
        };
    }
    return out;
}

// What the screen needs to draw the entities: the living ones, in order, with a copy of their shape.
export function snapshotEntities(match: MatchState): EntitiesSnapshot {
    const tab: StateEntity[] = [];
    for (const e of match.entities) {
        if (e.dead)
            continue;
        tab.push({
            id: e.id,
            visual: e.def.visual,
            x: e.x,
            y: e.y,
            shape: { ...e.def.shape },
            dirX: e.dirX,
            dirY: e.dirY,
            ownerId: e.ownerId,
        });
    }
    return { tick: match.tick, list: tab };
}

// Ticks left before the fighter's sword can strike again (0 = ready), counted like canAttack.
export function attackCooldownLeft(f: Fighter, tick: number): number {
    if (f.lastAttackTick === null)
        return 0;
    return Math.max(0, ATTACK_COOLDOWN_TICKS - (tick - f.lastAttackTick));
}

// Where the match stands: sent first at every tick, as "match:clock".
export function snapshotClock(match: MatchState): ClockSnapshot {
    return { phase: match.phase, round: match.round, countdownLeft: match.countdownLeft, tick: match.tick };
}

// What does not change during the match, for match:start and match:resume: the arena, the rules, and the spells of this player.
export function matchInfo(match: MatchState, playerId: string): MatchInfo {
    const f = match.fighters.get(playerId);
    const loadout = f ? f.loadout : [];
    return {
        arena: { width: ARENA_WIDTH, height: ARENA_HEIGHT },
        rules: {
            tickRate: TICK_RATE,
            playerHalf: PLAYER_HALF,
            playerSpeed: PLAYER_SPEED,
            maxHp: MAX_HP,
            hitOffset: HIT_OFFSET,
            hitRadius: HIT_RADIUS,
            attackDamage: ATTACK_DAMAGE,
            attackCooldownTicks: ATTACK_COOLDOWN_TICKS,
            roundDurationTicks: ROUND_DURATION_TICKS,
            channelMoveScale: CHANNEL_MOVE_SCALE,
        },
        spells: loadout.map((id, slot) => {
            const spell = getSpell(id);
            return {
                slot: slot,
                id: spell.id,
                cooldownTicks: spell.cooldownTicks,
                cancelCooldownTicks: spell.cancelCooldownTicks,
                minRange: spell.charge.minRange,
                maxRange: spell.charge.maxRange,
                fullTicks: spell.charge.fullTicks,
                maxTicks: spell.charge.maxTicks,
            };
        }),
    };
}

export function stepMatch(match: MatchState): TickEvents {
    const events: TickEvents = { hits: [], eliminations: [], roundEnd: null, result: null, casts: [], roundStart: null, attacks: [], cancels: [] };

    if (match.phase === "ended")
        return events;
    match.elapsedTicks++;
    if (match.phase === "waiting") {
        if (canStart(match)) {
            match.phase = "countdown";
        }
    } else if (match.phase === "countdown") {
        match.countdownLeft--;
        if (match.countdownLeft <= 0) {
            match.phase = "playing";
            match.tick = 0;
        }
    } else if (match.phase === "round_end") {
        startNextRound(match);
        events.roundStart = { round: match.round, countdownTicks: match.countdownLeft };
    } else {
        const out = emptyOutput();
        tickSpellTimers(match, out);
        for (const f of match.fighters.values()) {
            if (!f.alive)
                continue;
            stepEntity(f, effectiveInput(f), 1 / TICK_RATE);
            if (f.aim)
                f.facing = facingFromAim(f, f.aim, f.facing);
            else
                f.facing = facingFromInput(f.input, f.facing);
        }
        blockFighters(match);
        processSpellRequests(match, out);
        for (const d of meleeDamages(resolveAttacks(match.fighters, match.tick)))
            out.damages.push(d);
        // Every swing of this tick, hit or miss: resolveAttacks wrote this tick in lastAttackTick.
        for (const f of match.fighters.values()) {
            if (f.lastAttackTick === match.tick)
                events.attacks.push({ attackerId: f.id });
        }
        stepEntities(match, out);
        tickStatuses(match, out);
        events.hits = applyOutput(match, out);
        events.casts = out.casts;
        events.cancels = out.cancels;
        events.eliminations = collectEliminations(match.fighters, events.hits, match.tick);
        match.tick++;
    }
    const reason = checkMatchEnd(match);
    if (reason !== null) {
        rankSurvivors(match, reason);
        events.roundEnd = endRound(match);
        if (isSeriesOver(match)) {
            rankSeries(match);
            events.result = buildMatchResult(match, reason);
            match.phase = "ended";
        } else {
            match.phase = "round_end";
        }
    }
    return events;
}
