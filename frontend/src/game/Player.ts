import * as Phaser from "phaser";
import { LifeBar } from "./LifeBar";

const TEXTURE_PLAYER = "stickman"
const FRAME_SIZE = 42;

export class Player {
    private sprite: Phaser.GameObjects.Sprite;
    private lifeBar: LifeBar;

    static preload(scene: Phaser.Scene) {
        scene.load.spritesheet(TEXTURE_PLAYER, "/assets/stickman/stickman-white.png", {
            frameWidth: FRAME_SIZE,
            frameHeight: FRAME_SIZE,
        });
    }

    constructor(scene: Phaser.Scene, x: number, y: number, color: number) {
        this.lifeBar = new LifeBar(scene);
        this.sprite = scene.add.sprite(x, y, TEXTURE_PLAYER, 0).setTint(color).play("idle");
    }

    update(x: number, y: number, hp: number) {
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
    }
}
