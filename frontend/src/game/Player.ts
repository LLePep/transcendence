import * as Phaser from "phaser";
import { LifeBar } from "./LifeBar";

const TEXTURE_PLAYER = "stickman"
const TEXTURE_WEAPON = "sword"
const TEXTURE_SLASH = "slash"
const WEAPON_DISTANCE = 24;
const FRAME_SIZE = 42;
const SWING_ANGLE = 1;

export class Player {
    private sprite: Phaser.GameObjects.Sprite;
    private lifeBar: LifeBar;
    private weapon: Phaser.GameObjects.Image;
    private aimAngle = 0;
    private swingAngle = 0;

    static preload(scene: Phaser.Scene) {
        scene.load.image(TEXTURE_WEAPON, "/assets/weapon/sword.png");
        scene.load.spritesheet(TEXTURE_PLAYER, "/assets/stickman/stickman-white.png", {
            frameWidth: FRAME_SIZE,
            frameHeight: FRAME_SIZE,
        });
        scene.load.spritesheet(TEXTURE_SLASH, "/assets/weapon/slash.png", {frameWidth: 32, frameHeight: 32});
    }

    constructor(scene: Phaser.Scene, x: number, y: number, color: number) {
        this.lifeBar = new LifeBar(scene);
        this.sprite = scene.add.sprite(x, y, TEXTURE_PLAYER, 0).setTint(color).play("idle");
        this.weapon = scene.add.image(x, y, TEXTURE_WEAPON);
    }

    update(x: number, y: number, hp: number, facingX: number, facingY: number) {
        const dx = x - this.sprite.x;
        const dy = y - this.sprite.y;
        const isMoving = dx !== 0 || dy !== 0;
        const currentAnimation = this.sprite.anims.getName();
        const isBusy = this.sprite.anims.isPlaying && (currentAnimation === "attack" || currentAnimation === "hit");
        if (!isBusy)
            this.sprite.play(isMoving ? "walk": "idle", true);
        if (dx !== 0)
            this.sprite.setFlipX(dx < 0);
        this.sprite.setPosition(x, y);
        this.lifeBar.draw(x, y, hp);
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
            swingAngle: {from: -SWING_ANGLE, to:SWING_ANGLE},
            duration: 150,
            ease: "Sine.easeOut",
            onUpdate: () => this.weapon.setRotation(this.aimAngle + this.swingAngle),
            onComplete: () => {
                this.swingAngle = 0;
                this.weapon.setRotation(this.aimAngle);
            },
        });

        const slash = scene.add.sprite(this.weapon.x, this.weapon.y, TEXTURE_SLASH).setRotation(this.aimAngle).play("slash");
        slash.once("animationcomplete", () => slash.destroy());
    }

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

    destroy() {
        this.weapon.scene.tweens.killTweensOf(this);
        this.lifeBar.destroy();
        this.sprite.destroy();
        this.weapon.destroy();
    }
}
