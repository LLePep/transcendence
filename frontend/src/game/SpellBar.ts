import * as Phaser from "phaser";
import type { SpellInfo } from "./protocol";

const TICK_RATE = 30;
const SIZE = 48;
const Y = 565;

type Slot = { cooldownTicks: number; shade: Phaser.GameObjects.Rectangle; seconds: Phaser.GameObjects.Text };

export class SpellBar {
    private scene: Phaser.Scene;
    private container: Phaser.GameObjects.Container;
    private slotList: Slot[] = [];

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        this.container = scene.add.container(0, 0).setDepth(15);
    }

    setSpells(spellList: SpellInfo[]) {
        this.container.removeAll(true);
        this.slotList = spellList.map(({ id, cooldownTicks }, slot) => {
            const x = this.scene.cameras.main.centerX * 1.5 + (slot - 1) * 60;
            const frame = this.scene.add.rectangle(x, Y, SIZE, SIZE, 0x1e293b).setStrokeStyle(2, 0x22d3ee);
            const icon = this.scene.add.image(x, Y, `spell-${id}`).setScale(2);
            const shade = this.scene.add.rectangle(x, Y + SIZE / 2, SIZE, SIZE, 0x000000, 0.7).setOrigin(0.5, 1);
            const seconds = this.scene.add.text(x, Y, "", { color: "#ffffff", fontSize: "18px" }).setOrigin(0.5);
            this.container.add([frame, icon, shade, seconds]);
            return { cooldownTicks, shade, seconds };
        });
        this.update([0, 0, 0]);
    }

    /** cooldowns: ticks left for each slot, 0 = ready. */
    update(cooldowns: number[]) {
        this.slotList.forEach(({ cooldownTicks, shade, seconds }, slot) => {
            const ticksLeft = cooldowns[slot] ?? 0;
            shade.setScale(1, ticksLeft / cooldownTicks);
            seconds.setText(ticksLeft > 0 ? `${Math.ceil(ticksLeft / TICK_RATE)}` : "");
        });
    }
}