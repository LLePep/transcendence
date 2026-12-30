import type * as Phaser from "phaser";
import { EFFECT_LOOKS, effectOf, type StatusEffect } from "./effectLooks";
import type { CastMessage, PlayerState, State } from "./protocol";

const textureOf = (effect: string) => `effect-${effect}`;

/** Draws what the spells do to the players: poison, slow, haste, and the teleport flash. */
export class EffectLayer {
  private scene: Phaser.Scene;
  /** One sprite per player and per effect. The key looks like "playerId:poisoned". */
  private spritesByKey = new Map<string, Phaser.GameObjects.Sprite>();

  /** Loads one image per effect, before the scene starts. */
  static preload(scene: Phaser.Scene) {
    for (const [effect, { frameSize }] of Object.entries(EFFECT_LOOKS))
      scene.load.spritesheet(textureOf(effect), `/assets/effects/${effect}.png`, {
        frameWidth: frameSize,
        frameHeight: frameSize,
      });
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (const [effect, look] of Object.entries(EFFECT_LOOKS)) {
      const key = textureOf(effect);
      if (scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(key, { start: 0, end: look.frames - 1 }),
        frameRate: look.frameRate,
        repeat: effect === "teleport" ? 0 : -1,
      });
    }
  }

  /** Creates the sprite of an effect, and remembers it by key. */
  private spawn(key: string, effect: StatusEffect): Phaser.GameObjects.Sprite {
    const sprite = this.scene.add
      .sprite(0, 0, textureOf(effect))
      .setDepth(EFFECT_LOOKS[effect].depth)
      .play(textureOf(effect));
    this.spritesByKey.set(key, sprite);
    return sprite;
  }

  /** Puts the sprite on the player, with the haste trail behind them. */
  private place(sprite: Phaser.GameObjects.Sprite, { x, y, vx }: PlayerState) {
    sprite.setPosition(x, y);
    if (vx !== 0) sprite.setFlipX(vx < 0);
  }

  /** Plays the teleport flash once. It removes itself at the end. */
  private flash(x: number, y: number) {
    const sprite = this.scene.add
      .sprite(x, y, textureOf("teleport"))
      .setDepth(EFFECT_LOOKS.teleport.depth)
      .play(textureOf("teleport"));
    sprite.once("animationcomplete", () => sprite.destroy());
  }

  /** Makes the effects match the last "state": removes, creates, and follows the players. */
  sync(state: State) {
    const activeKeys = new Set<string>();
    for (const [playerId, player] of Object.entries(state)) {
      for (const status of player.statuses) {
        const effect = effectOf(status);
        if (effect === null) continue;
        const key = `${playerId}:${effect}`;
        activeKeys.add(key);
        const sprite = this.spritesByKey.get(key) ?? this.spawn(key, effect);
        this.place(sprite, player);
      }
    }
    for (const [key, sprite] of this.spritesByKey) {
      if (activeKeys.has(key)) continue;
      sprite.destroy();
      this.spritesByKey.delete(key);
    }
  }

  /** A spell was cast: only the teleport has a flash, where it starts and where it lands. */
  onCast(cast: CastMessage) {
    if (cast.spellId !== "teleport") return;
    this.flash(cast.x, cast.y);
    this.flash(cast.aimX, cast.aimY);
  }

  /** Removes every lasting effect from the screen. */
  clear() {
    for (const sprite of this.spritesByKey.values()) sprite.destroy();
    this.spritesByKey.clear();
  }
}
