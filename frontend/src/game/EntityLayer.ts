import * as Phaser from "phaser";
import type {Entity} from "./protocol";

const COLOR_ENTITY: Record<string, number> = {
    arrow: 0xfacc15,
    fireball: 0xf97316,
    fire_zone: 0xef4444,
    poison_flask: 0x22c55e,
    poison_zone: 0x22c55e,
    slow_field: 0x38bdf8,
    wall: 0x94a3b8,
};

export class EntityLayer {
    private graphics: Phaser.GameObjects.Graphics;

    constructor(scene: Phaser.Scene) {
        this.graphics = scene.add.graphics();
    }

    draw(entityList: Entity[]) {
        this.graphics.clear();
        for (const {visual, x, y, shape, dirX, dirY} of entityList) {
            this.graphics.fillStyle(COLOR_ENTITY[visual] ?? 0xffffff, 0.6);
            if (shape.kind === "circle") {
                this.graphics.fillCircle(x, y, shape.radius);
                continue;
            }
            this.graphics.save();
            this.graphics.translateCanvas(x, y);
            this.graphics.rotateCanvas(Math.atan2(dirY, dirX));
            this.graphics.fillRect(-shape.halfWidth, -shape.halfLength, shape.halfWidth * 2, shape.halfLength * 2);
            this.graphics.restore();
        }
    }
}