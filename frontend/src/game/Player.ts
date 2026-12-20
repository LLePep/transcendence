import * as Phaser from "phaser";
import { LifeBar } from "./LifeBar";

const TEXTURE_PLAYER = "stickman"
const TEXTURE_WEAPON = "sword"
const WEAPON_DISTANCE = 24;
const FRAME_SIZE = 42;

export class Player {
    private sprite: Phaser.GameObjects.Sprite;
    private lifeBar: LifeBar;
    private weapon: Phaser.GameObjects.Image;

    static preload(scene: Phaser.Scene) {
        scene.load.image(TEXTURE_WEAPON, "/assets/weapon/sword.png");
        scene.load.spritesheet(TEXTURE_PLAYER, "/assets/stickman/stickman-white.png", {
            frameWidth: FRAME_SIZE,
            frameHeight: FRAME_SIZE,
        });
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
        if (facingX !== 0)
            this.sprite.setFlipX(facingX < 0);
        this.sprite.setPosition(x, y);
        this.lifeBar.draw(x, y, hp);
        this.weapon.setPosition(x + facingX * WEAPON_DISTANCE, y + facingY * WEAPON_DISTANCE);
        this.weapon.setRotation(Math.atan2(facingY, facingX));
        this.weapon.setFlipY(facingX < 0);
    }

    playAttack() {
        this.sprite.play("attack");
    }

    playHit() {
        this.sprite.play("hit");
    }

    destroy() {
        this.lifeBar.destroy();
        this.sprite.destroy();
        this.weapon.destroy();
    }
}
