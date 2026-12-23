import * as Phaser from "phaser";

const TEXTURE_COUNTDOWN_KEY = "countdownDigit";
const TEXTURE_GO_KEY = "go";

export function preloadCountdown(scene: Phaser.Scene) {
  scene.load.spritesheet(TEXTURE_COUNTDOWN_KEY, "/assets/countdown/digits.png", {
    frameWidth: 24,
    frameHeight: 32,
  });
  scene.load.image(TEXTURE_GO_KEY, "/assets/countdown/go.png");
}

export function showCountdown(scene: Phaser.Scene, seconds: number): () => void {
  const { centerX, centerY } = scene.cameras.main;
  const timers: Phaser.Time.TimerEvent[] = [];
  const tweens: Phaser.Tweens.Tween[] = [];
  const labels = new Set<Phaser.GameObjects.Image>();
  let cancelled = false;

  for (let i = 0; i <= seconds; i++) {
    const timer = scene.time.delayedCall(i * 1000, () => {
      if (cancelled || !scene.scene.isActive()) return;
      const isGo = i === seconds;
      const label = isGo
        ? scene.add.image(centerX, centerY, TEXTURE_GO_KEY)
        : scene.add.image(centerX, centerY, TEXTURE_COUNTDOWN_KEY, seconds - i);
      label.setDepth(20).setScale(4).setTint(isGo ? 0x4ade80 : 0xfacc15);
      labels.add(label);

      const tween = scene.tweens.add({
        targets: label,
        scale: 6,
        alpha: 0,
        duration: 900,
        onComplete: () => {
          labels.delete(label);
          label.destroy();
        },
      });
      tweens.push(tween);
    });
    timers.push(timer);
  }

  return () => {
    if (cancelled) return;
    cancelled = true;
    for (const timer of timers) {
      timer.remove(false);
    }
    for (const tween of tweens) {
      tween.stop();
    }
    for (const label of labels) {
      label.destroy();
    }
    labels.clear();
  };
}
