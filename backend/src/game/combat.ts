import { ATTACK_COOLDOWN_TICKS, ATTACK_DAMAGE } from "./constants.js";
import { findTargets } from "./hit.js";
import type { DamageEvent, EliminationEvent, Fighter, HitEvent } from "./types.js";
import type { PendingDamage } from "./spells/types.js";

export function canAttack(fighter: Fighter, tick: number): boolean {
    if (!fighter.alive)
        return false;
    if (fighter.channel)
        return false;
    if (fighter.lastAttackTick === null)
        return true;
    return tick - fighter.lastAttackTick >= ATTACK_COOLDOWN_TICKS;
}

export function resolveAttacks(fighters: Map<string, Fighter>, tick: number): HitEvent[] {
    const hits: HitEvent[] = [];
    for (const f of fighters.values()) {
        if (!f.attackRequested) {
            continue;
        }
        if (!canAttack(f, tick))
        {
            f.attackRequested = false;
            continue;
        }
        f.lastAttackTick = tick;
        f.attackRequested = false;
        for (const targetId of findTargets(f, fighters.values())) {
            hits.push({ attackerId: f.id, targetId: targetId });
        }
    }
    return hits;
}

// Turns the sword hits of the tick into pending damages.
export function meleeDamages(hits: HitEvent[]): PendingDamage[] {
    const damages: PendingDamage[] = [];
    for (const hit of hits) {
        damages.push({ attackerId: hit.attackerId, targetId: hit.targetId, amount: ATTACK_DAMAGE, source: "melee" });
    }
    return damages;
}

// The only place where hp goes down: sword, spells and (later) poison all come through here.
export function applyDamages(fighters: Map<string, Fighter>, damages: PendingDamage[]): DamageEvent[] {
    const events: DamageEvent[] = [];
    for (const d of damages) {
        const target = fighters.get(d.targetId);
        // Unknown, already eliminated, or already at 0 hp earlier in this tick: nothing to hit.
        if (!target || !target.alive || target.hp <= 0)
            continue;
        const damage = Math.min(d.amount, target.hp);
        target.hp -= damage;
        // Hurting yourself never scores. A dead or departed attacker keeps the credit.
        const attacker = fighters.get(d.attackerId);
        if (attacker && d.attackerId !== d.targetId)
            attacker.score += damage;
        const event: DamageEvent = { attackerId: d.attackerId, targetId: target.id, damage: damage, hp: target.hp, source: d.source };
        if (d.spellId !== undefined)
            event.spellId = d.spellId;
        events.push(event);
    }
    return events;
}

export function collectEliminations(fighters: Map<string, Fighter>, damages: DamageEvent[], tick: number): EliminationEvent[] {
    const elim: EliminationEvent[] = [];
    const victims: Fighter[] = [];
    let aliveBefore = 0;
    for (const f of fighters.values()) {
        if (f.alive) {
            aliveBefore++;
            if (f.hp <= 0) {
                victims.push(f);
            }
        }
    }
    const place = aliveBefore - victims.length + 1;
    for (const v of victims) {
        const by: string[] = [];
        for (const d of damages) {
            // Nobody is ever their own killer: dying in your own fire gives by = [].
            if (d.targetId === v.id && d.attackerId !== v.id && !by.includes(d.attackerId))
                by.push(d.attackerId);
        }
        for (const b of by) {
            const killer = fighters.get(b);
            if (!killer)
                continue;
            killer.kills++;
        }
        v.alive = false;
        v.channel = null;
        v.placement = place;
        v.eliminatedAtTick = tick;
        elim.push({ playerId: v.id, by: by, placement: v.placement });
    }
    return elim;
}