import * as Phaser from "phaser";
import { LifeBar } from "./LifeBar";

const TEXTURE_PLAYER = "stickman";
const FRAME_SIZE = 42;
const NAME_OFFSET_ABOVE_HEAD = 44;
const LIFEBAR_OFFSET_ABOVE = -36;
const LIFEBAR_OFFSET_BELOW = 24;
const NAME_OFFSET_BELOW = 40;
const TOP_FLIP_THRESHOLD = 64;
const MAX_DISPLAY_NAME = 14;

function truncateName(name: string): string {
  return name.length > MAX_DISPLAY_NAME ? `${name.slice(0, MAX_DISPLAY_NAME - 1)}…` : name;
}

export class Player {
  private sprite: Phaser.GameObjects.Sprite;
  private lifeBar: LifeBar;
  private nameTag: Phaser.GameObjects.Text;
  private arenaWidth: number;

  static preload(scene: Phaser.Scene) {
    scene.load.spritesheet(TEXTURE_PLAYER, "/assets/stickman/stickman-white.png", {
      frameWidth: FRAME_SIZE,
      frameHeight: FRAME_SIZE,
    });
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    color: number,
    name: string,
    isSelf = false
  ) {
    this.arenaWidth = scene.scale.width;
    this.lifeBar = new LifeBar(scene);
    this.sprite = scene.add.sprite(x, y, TEXTURE_PLAYER, 0).setDepth(1).setTint(color).play("idle");
    this.nameTag = scene.add
      .text(x, y - NAME_OFFSET_ABOVE_HEAD, truncateName(name), {
        fontSize: "12px",
        fontFamily: "sans-serif",
        fontStyle: "bold",
        color: isSelf ? "#4ade80" : "#ffffff",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setDepth(11)
      .setOrigin(0.5, 1);
    this.positionOverlays(x, y, 100);
  }

  private positionOverlays(x: number, y: number, hp: number) {
    const placeBelow = y < TOP_FLIP_THRESHOLD;
    this.lifeBar.draw(x, y, hp, placeBelow ? LIFEBAR_OFFSET_BELOW : LIFEBAR_OFFSET_ABOVE);

    const halfTagW = this.nameTag.width / 2;
    const clampedX = Phaser.Math.Clamp(x, halfTagW + 4, this.arenaWidth - halfTagW - 4);
    if (placeBelow) {
      this.nameTag.setOrigin(0.5, 0);
      this.nameTag.setPosition(clampedX, y + NAME_OFFSET_BELOW);
    } else {
      this.nameTag.setOrigin(0.5, 1);
      this.nameTag.setPosition(clampedX, y - NAME_OFFSET_ABOVE_HEAD);
    }
  }

  update(x: number, y: number, hp: number) {
    const dx = x - this.sprite.x;
    const dy = y - this.sprite.y;
    const isMoving = dx !== 0 || dy !== 0;
    const currentAnimation = this.sprite.anims.getName();
    const isBusy =
      this.sprite.anims.isPlaying && (currentAnimation === "attack" || currentAnimation === "hit");
    if (!isBusy)
      this.sprite.play(isMoving ? "walk" : "idle", true);
    if (dx !== 0)
      this.sprite.setFlipX(dx < 0);
    this.sprite.setPosition(x, y);
    this.positionOverlays(x, y, hp);
  }

  playAttack() {
    this.sprite.play("attack");
  }

  playHit() {
    this.sprite.play("hit");
  }

  destroy() {
    this.lifeBar.destroy();
    this.nameTag.destroy();
    this.sprite.destroy();
  }
}
