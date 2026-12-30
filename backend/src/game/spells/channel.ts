import type { Fighter, MatchState } from "../types.js";
import { getSpell } from "./catalog.js";
import { aimPoint, runEffects } from "./effects.js";
import type { CastEvent, ChannelState, ChargeDef, EffectContext, TickOutput } from "./types.js";

export function channelRange(charge: ChargeDef, ticks: number): number {
    let t = ticks;
    if (t >= charge.fullTicks)
        t = charge.fullTicks;
    return charge.minRange + (charge.maxRange - charge.minRange) * (1 - (1 - t / charge.fullTicks) ** 2);
}

export function castContext(f: Fighter, channel: ChannelState): EffectContext {
    const spell = getSpell(channel.spellId);
    return {
        ownerId: f.id,
        spellId: spell.id,
        x: f.x,
        y: f.y,
        dirX: f.facing.x,
        dirY: f.facing.y,
        range: channelRange(spell.charge, channel.ticks),
        targetId: null,
    };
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

export function tickSpellTimers(match: MatchState, out: TickOutput): void {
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
                out.cancels.push({ playerId: f.id, spellId: spell.id, slot: f.channel.slot, reason: "overcharge" });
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
            out.cancels.push({ playerId: f.id, spellId: spell.id, slot: f.channel.slot, reason: "cancel" });
            f.channel = null;
        }
        if (f.channel && f.spellRequest.release){
            const spell = getSpell(f.channel.spellId);
            const effect = castContext(f, f.channel);
            const aim = aimPoint(effect);
            f.cooldownLeft[f.channel.slot] = spell.cooldownTicks;
            out.casts.push({
                playerId: f.id,
                spellId: spell.id,
                slot: f.channel.slot,
                x: f.x,
                y: f.y,
                aimX: aim.x,
                aimY: aim.y,
                range: effect.range,
            });
            runEffects(spell.onRelease, effect, out);
            f.channel = null;
        }
        f.spellRequest.startSlot = null;
        f.spellRequest.release = false;
        f.spellRequest.cancel = false;
    }
}
