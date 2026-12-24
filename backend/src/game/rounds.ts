import { ARENA_HEIGHT, ARENA_WIDTH } from "../shared/constants.js";
import { COUNTDOWN_TICKS, MAX_HP, SPAWN_POINTS } from "./constants.js";
import { facingTowards } from "./facing.js";
import type { Fighter, MatchState, RoundEndEvent, Vec2 } from "./types.js";

export function startNextRound(match: MatchState): void {
    match.round++;
    match.phase = "countdown";
    match.tick = 0;
    match.countdownLeft = COUNTDOWN_TICKS;
    const center: Vec2 = { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
    let i = 0;
    for (const f of match.fighters.values()) {
        const point = SPAWN_POINTS[i];
        f.alive = !f.forfeited;
        f.input = { moveX: 0, moveY: 0 };
        f.hp = MAX_HP;
        f.lastAttackTick = null;
        f.attackRequested = false;
        f.eliminatedAtTick = null;
        f.placement = null;
        f.x = point.x;
        f.y = point.y;
        f.vx = 0;
        f.vy = 0;
        f.facing = facingTowards(point, center);
        f.cooldownLeft = f.loadout.map(() => 0);
        f.channel = null;
        f.statuses = [];
        f.spellRequest = { startSlot: null, release: false, cancel: false };
        i++;
    }
    match.entities = [];
}

export function endRound(match: MatchState): RoundEndEvent {
    const winners: Fighter[] = [];
    let winnerId: string | null = null;
    for (const f of match.fighters.values()) {
        if (f.placement === 1)
            winners.push(f);
    }
    if (winners.length === 1) {
        match.roundWins[winners[0].id]++;
        winnerId = winners[0].id;
    }
    return { round: match.round, winnerId: winnerId, roundWins: { ...match.roundWins } };
}

export function isSeriesOver(match: MatchState): boolean {
    for (const f of match.fighters.values()) {
        if (f.forfeited)
            return true;
        if (match.roundWins[f.id] >= match.roundsToWin)
            return true;
    }
    return match.round >= match.maxRounds;
}

export function rankSeries(match: MatchState): void {
    if (match.maxRounds === 1)
        return;
    const points = (f: Fighter) => (f.forfeited ? -1 : match.roundWins[f.id]);
    for (const f of match.fighters.values()) {
        let count = 0;
        for (const other of match.fighters.values()) {
            if (points(other) > points(f))
                count++;
        }
        f.placement = 1 + count;
    }
}
