import * as Phaser from "phaser";

const MAX_HP = 100;//TODO: shared file

const FRAME_HALF_WIDTH = 19;
const FRAME_HALF_HEIGHT = 6;
const INNER_LEFT = 11;
const INNER_TOP = 2;
const INNER_WIDTH = 26;
const INNER_HEIGHT = 6;
const OFFSET_ABOVE_HEAD = 36;
const TEXTURE_KEY = "lifeBar"

export class LifeBar {
    private fill: Phaser.GameObjects.Graphics;
    private frame: Phaser.GameObjects.Image;

    static preload(scene: Phaser.Scene) {
        scene.load.image(TEXTURE_KEY, "/assets/lifebar.png");
    }

    constructor(scene: Phaser.Scene) {
        this.fill = scene.add.graphics();
        this.frame = scene.add.image(0, 0, "lifeBar");
    }

    draw(x: number, y: number, hp: number) {
        const left = x - FRAME_HALF_WIDTH;
        const top = y - OFFSET_ABOVE_HEAD;
        const ratio = Math.max(hp, 0) / MAX_HP;

        this.frame.setPosition(x, top + FRAME_HALF_HEIGHT);
        this.fill.clear();
        this.fill.fillStyle(ratio > 0.5 ? 0x4ade80 : ratio > 0.25 ? 0xfacc15 : 0xef4444);
        this.fill.fillRect(left + INNER_LEFT, top + INNER_TOP, INNER_WIDTH * ratio, INNER_HEIGHT);
    }

    destroy() {
        this.fill.destroy();
        this.frame.destroy();
    }
}