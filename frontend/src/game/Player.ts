import * as Phaser from "phaser";
import { LifeBar } from "./LifeBar";

const TEXTURE_PLAYER = "stickman";
const TEXTURE_WEAPON = "sword";
const TEXTURE_SLASH = "slash";
const FRAME_SIZE = 42;
const WEAPON_DISTANCE = 24;
const SWING_ANGLE = 1;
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
  private weapon: Phaser.GameObjects.Image;
  private aimAngle = 0;
  private swingAngle = 0;

  static preload(scene: Phaser.Scene) {
    scene.load.image(TEXTURE_WEAPON, "/assets/weapon/sword.png");
    scene.load.spritesheet(TEXTURE_SLASH, "/assets/weapon/slash.png", { frameWidth: 32, frameHeight: 32 });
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
    this.weapon = scene.add.image(x, y, TEXTURE_WEAPON).setDepth(2);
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

  update(x: number, y: number, hp: number, facingX: number, facingY: number) {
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
    this.weapon.setPosition(x + facingX * WEAPON_DISTANCE, y + facingY * WEAPON_DISTANCE);
    this.aimAngle = Math.atan2(facingY, facingX);
    this.weapon.setRotation(this.aimAngle + this.swingAngle);
    this.weapon.setFlipY(facingX < 0);
  }

  playAttack() {
    this.sprite.play("attack");
    const scene = this.weapon.scene;

    scene.tweens.add({
      targets: this,
      swingAngle: { from: -SWING_ANGLE, to: SWING_ANGLE },
      duration: 150,
      ease: "Sine.easeOut",
      onUpdate: () => this.weapon.setRotation(this.aimAngle + this.swingAngle),
      onComplete: () => {
        this.swingAngle = 0;
        this.weapon.setRotation(this.aimAngle);
      },
    });

    const slash = scene.add
      .sprite(this.weapon.x, this.weapon.y, TEXTURE_SLASH)
      .setDepth(2)
      .setRotation(this.aimAngle)
      .play("slash");
    slash.once("animationcomplete", () => slash.destroy());
  }

  playHit() {
    this.sprite.play("hit");
  }

  destroy() {
    // The scene is already gone when Phaser destroyed the objects first.
    this.weapon.scene?.tweens.killTweensOf(this);
    this.weapon.destroy();
    this.lifeBar.destroy();
    this.nameTag.destroy();
    this.sprite.destroy();
  }
}
