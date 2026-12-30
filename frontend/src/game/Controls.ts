import * as Phaser from "phaser";

type Direction = "up" | "down" | "left" | "right"

const ATTACK_KEY = "SPACE"

const KEY_BINDINGS: Record<Direction, string[]> = {
    up: ["W", "Z", "UP"],
    down: ["S", "DOWN"],
    left: ["A", "Q", "LEFT"],
    right: ["D", "RIGHT"],
  };

export class Controls {
    private movementKeys: Record<Direction, Phaser.Input.Keyboard.Key[]>;
    private attackKey: Phaser.Input.Keyboard.Key;
    private pointer: Phaser.Input.Pointer;

    constructor(scene: Phaser.Scene) {
        const keyboard = scene.input.keyboard!;
        const bind = (keyNames: string[]) => keyNames.map((name) => keyboard.addKey(name));
        this.movementKeys = {
            up: bind(KEY_BINDINGS.up),
            down: bind(KEY_BINDINGS.down),
            left: bind(KEY_BINDINGS.left),
            right: bind(KEY_BINDINGS.right)
        };
        this.attackKey = keyboard.addKey(ATTACK_KEY);
        this.pointer = scene.input.activePointer;
        scene.input.mouse?.disableContextMenu();
    }

    readAim() {
        return { x: Math.round(this.pointer.worldX), y: Math.round(this.pointer.worldY) };
    }

    isSpellButtonDown(slot: number): boolean {
        if (slot === 0) return this.pointer.leftButtonDown();
        if (slot === 1) return this.pointer.middleButtonDown();
        return this.pointer.rightButtonDown();
    }

    readMovement() {
        return {
            moveX: axis(anyDown(this.movementKeys.left), anyDown(this.movementKeys.right)),
            moveY: axis(anyDown(this.movementKeys.up), anyDown(this.movementKeys.down)),
        };
    }

    heldSpellSlot(): number {
        return [0, 1, 2].findIndex((slot) => this.isSpellButtonDown(slot));
    }

    attackPressed(): boolean {
        return Phaser.Input.Keyboard.JustDown(this.attackKey);
    }
}

function axis(negative: boolean, positive: boolean): number {
    return negative === positive ? 0 : negative ? -1 : 1;
}

function anyDown(keyList: Phaser.Input.Keyboard.Key[]): boolean {
    return keyList.some((key) => key.isDown);
}