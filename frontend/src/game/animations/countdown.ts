import * as Phaser from "phaser";
import type { ClockMessage } from "../protocol";

const TEXTURE_COUNTDOWN_KEY = "countdownDigit";
const TEXTURE_GO_KEY = "go";
const TICK_RATE = 30;
const NOTHING = -1;
const GO = 0;

export function preloadCountdown(scene: Phaser.Scene) {
  scene.load.spritesheet(TEXTURE_COUNTDOWN_KEY, "/assets/countdown/digits.png", {
    frameWidth: 24,
    frameHeight: 32,
  });
  scene.load.image(TEXTURE_GO_KEY, "/assets/countdown/go.png");
}

/** What the server's clock says to show: 3, 2, 1, GO during the first second of the round, or NOTHING. */
function stepOf({ phase, countdownLeft, tick }: ClockMessage): number {
  if (phase === "countdown") return Math.ceil(countdownLeft / TICK_RATE);
  if (phase === "playing" && tick < TICK_RATE) return GO;
  return NOTHING;
}

/** 3, 2, 1, GO: follows the server's clock, so it is never late, even after a hidden tab. */
export class Countdown {
  private scene: Phaser.Scene;
  private label: Phaser.GameObjects.Image | null = null;
  private step = NOTHING;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Called at every "match:clock": draws only when the step changes. */
  update(clock: ClockMessage) {
    const step = stepOf(clock);
    if (step === this.step) return;
    this.clear();
    this.step = step;
    if (step !== NOTHING) this.show(step);
  }

  clear() {
    this.step = NOTHING;
    if (!this.label) return;
    this.label.scene?.tweens.killTweensOf(this.label);
    this.label.destroy();
    this.label = null;
  }

  private show(step: number) {
    const { centerX, centerY } = this.scene.cameras.main;
    this.label = step === GO
      ? this.scene.add.image(centerX, centerY, TEXTURE_GO_KEY)
      : this.scene.add.image(centerX, centerY, TEXTURE_COUNTDOWN_KEY, step);
    this.label.setDepth(20).setScale(4).setTint(step === GO ? 0x4ade80 : 0xfacc15);
    this.scene.tweens.add({ targets: this.label, scale: 6, alpha: 0, duration: 900 });
  }
}
