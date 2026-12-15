import type { MatchState } from "../types.js";
import { getSpell } from "./catalog.js";
import type { CastEvent, ChargeDef, EffectContext, TickOutput } from "./types.js";

export function channelRange(charge: ChargeDef, ticks: number): number {
    let t = ticks;
    if (t >= charge.fullTicks)
        t = charge.fullTicks;
    return charge.minRange + (charge.maxRange - charge.minRange) * (1 - (1 - t / charge.fullTicks) ** 2);
}

export function requestSpellStart(match: MatchState, playerId: string, slot: number): void {
    if (match.phase != "playing")
        return;
    let player = null;
    for (const p of match.fighters.values()) {
        if (p.id == playerId)
            player = p;
    }
    if (player === null) {
        return;
    }
    if (!player.alive) {
        return;
    }
    player.spellRequest.startSlot = slot;
}

export function requestSpellRelease(match: MatchState, playerId: string): void {
    if (match.phase != "playing")
        return;
    let player = null;
    for (const p of match.fighters.values()) {
        if (p.id == playerId)
            player = p;
    }
    if (player === null) {
        return;
    }
    if (!player.alive) {
        return;
    }
    player.spellRequest.release = true;
}

export function requestSpellCancel(match: MatchState, playerId: string): void {
    if (match.phase != "playing")
        return;
    let player = null;
    for (const p of match.fighters.values()) {
        if (p.id == playerId)
            player = p;
    }
    if (player === null) {
        return;
    }
    if (!player.alive) {
        return;
    }
    player.spellRequest.cancel = true;
}

export function tickSpellTimers(match: MatchState): void {
    for (const f of match.fighters.values()) {
        for (let s = 0; s < f.cooldownLeft.length; s++) {
            if (f.cooldownLeft[s] > 0)
                f.cooldownLeft[s]--;
        }
        if (f.channel != null) {
            f.channel.ticks++;
            const spell = getSpell(f.channel.spellId);
            if (f.channel.ticks > spell.charge.maxTicks) {
                f.cooldownLeft[f.channel.slot] = spell.cancelCooldownTicks;
                f.channel = null;
            }
        }
    }
}

export function processSpellRequests(match: MatchState, out: TickOutput): void {
    for (const f of match.fighters.values()) {
        if (!f.alive)
            continue;
        const stslot = f.spellRequest.startSlot;
        if (stslot != null
            && stslot < f.loadout.length
            && f.cooldownLeft[stslot] === 0
            && !f.channel) {
            f.channel = {slot: stslot, spellId: f.loadout[stslot], ticks: 0};
            f.attackRequested = false;
        }
        if (f.channel && f.spellRequest.cancel){
            const spell = getSpell(f.channel.spellId);
            f.cooldownLeft[f.channel.slot] = spell.cancelCooldownTicks;
            f.channel = null;
        }
        if (f.channel && f.spellRequest.release){
            const spell = getSpell(f.channel.spellId);
            const range = channelRange(spell.charge, f.channel.ticks);
            const effect : EffectContext = {
                ownerId : f.id,
                spellId : spell.id,
                x: f.x,
                y: f.y,
                dirX: f.facing.x,
                dirY: f.facing.y,
                range: range,
                targetId: null
            }
            f.cooldownLeft[f.channel.slot] = spell.cooldownTicks;
            out.casts.push({
                playerId:f.id,
                spellId: spell.id,
                slot: f.channel.slot,
                x: f.x,
                y: f.y,
                aimX: effect.x + effect.dirX * range,
                aimY: effect.y + effect.dirY * range,
                range: range,
            })
            f.channel = null;
        }
        f.spellRequest.startSlot = null;
        f.spellRequest.release = false;
        f.spellRequest.cancel = false;
    }
}
