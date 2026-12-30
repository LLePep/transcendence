import type * as Phaser from "phaser";
import { ENTITY_LOOKS, nextRotation, type EntityLook } from "./entityLooks";
import type { Entity } from "./protocol";

const textureOf = (visual: string) => `entity-${visual}`;

/** Draws the arrows, zones and walls. The server decides everything: this only follows its list. */
export class EntityLayer {
  private scene: Phaser.Scene;
  private spritesById = new Map<number, Phaser.GameObjects.Sprite>();

  /** Loads one image per look, before the scene starts. */
  static preload(scene: Phaser.Scene) {
    for (const [visual, { frameWidth, frameHeight }] of Object.entries(ENTITY_LOOKS))
      scene.load.spritesheet(textureOf(visual), `/assets/entities/${visual}.png`, { frameWidth, frameHeight });
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (const [visual, look] of Object.entries(ENTITY_LOOKS)) {
      const key = textureOf(visual);
      if (look.frames === 1 || scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(key, { start: 0, end: look.frames - 1 }),
        frameRate: look.frameRate,
        repeat: -1,
      });
    }
  }

  /** Creates the sprite of a new entity, and remembers it by id. */
  private spawn(entity: Entity, look: EntityLook): Phaser.GameObjects.Sprite {
    const key = textureOf(entity.visual);
    const sprite = this.scene.add.sprite(entity.x, entity.y, key).setDepth(look.depth);
    if (look.frames > 1) sprite.play(key);
    this.spritesById.set(entity.id, sprite);
    return sprite;
  }

  /** Makes the screen match the server's list: removes, creates, moves and turns. */
  sync(list: Entity[]) {

    const set = new Set(list.map((entity) => entity.id));
    for (const [id, sprite] of this.spritesById) {
      if (!set.has(id)) {
        sprite.destroy();
        this.spritesById.delete(id);
      }
    }
    for (const entity of list) {
      const look = ENTITY_LOOKS[entity.visual];
      if (look === undefined) {
        continue;
      }
      let sprite = this.spritesById.get(entity.id);
      if (sprite === undefined) {
        sprite = this.spawn(entity, look);
      }
      sprite.setPosition(entity.x, entity.y);
      sprite.setRotation(nextRotation(look, entity, sprite.rotation));
    }
  }

  /** Removes everything from the screen. */
  clear() {
    for (const entity of this.spritesById.values()) {
      entity.destroy();
    }
    this.spritesById.clear();
  }
}
